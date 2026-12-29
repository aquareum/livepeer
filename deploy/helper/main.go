// livepeer-helper starts one program and stays beside it (docs/server-logs.md). What the program writes goes on to where it
// always went, and the last of it is kept in memory for the console, which asks for it when an owner does.
//
//	livepeer-helper lpb serve
//
// It holds no secret and can do nothing to the program it started but pass on a request to stop. To be told anything, a
// caller hands over a ticket, and the helper asks the console, at the address it was started with, whether it wrote it. So
// only the console is answered, and there is no key to share out.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	// The most that is kept. A line longer than this is cut, and the oldest go first.
	maxLines = 2000
	maxLine  = 4 << 10
	maxBytes = 1 << 20
	// Longer than any ticket the console writes.
	maxTicket = 512
)

type line struct {
	At   time.Time `json:"at"`
	Text string    `json:"text"`
}

// kept is the end of what a program wrote.
type kept struct {
	mu    sync.Mutex
	lines []line
	size  int
}

func (k *kept) add(text string) {
	text = strings.ToValidUTF8(strings.TrimRight(text, "\r\n"), "?")
	if text == "" {
		return
	}
	k.mu.Lock()
	defer k.mu.Unlock()
	k.lines = append(k.lines, line{time.Now().UTC(), text})
	k.size += len(text)
	for len(k.lines) > maxLines || k.size > maxBytes {
		k.size -= len(k.lines[0].Text)
		k.lines = k.lines[1:]
	}
}

func (k *kept) all() []line {
	k.mu.Lock()
	defer k.mu.Unlock()
	return append([]line{}, k.lines...)
}

// splitter passes everything on to `on` unchanged, and hands each finished line to `keep`.
type splitter struct {
	on   io.Writer
	keep func(string)
	part []byte
	over bool
}

func (s *splitter) Write(data []byte) (int, error) {
	// The log the host keeps comes first. What becomes of it is not this program's to decide, so an error is not passed back:
	// that would close the pipe, and a program stops when it can't write.
	_, _ = s.on.Write(data)
	for rest := data; len(rest) > 0; {
		end := bytes.IndexByte(rest, '\n')
		piece := rest
		if end >= 0 {
			piece = rest[:end]
		}
		if room := maxLine - len(s.part); !s.over {
			if len(piece) > room {
				piece, s.over = piece[:room], true
			}
			s.part = append(s.part, piece...)
		}
		if end < 0 {
			break
		}
		s.flush()
		rest = rest[end+1:]
	}
	return len(data), nil
}

func (s *splitter) flush() {
	s.keep(string(s.part))
	s.part, s.over = s.part[:0], false
}

// asker asks the console whether a ticket is one of its own, for this program.
type asker struct {
	url     string
	program string
	client  *http.Client
	// One at a time, so nobody can have the console asked faster than it answers.
	turn chan struct{}
}

func newAsker(url, program string) *asker {
	return &asker{
		url: strings.TrimRight(url, "/") + "/api/server-logs/ticket", program: program,
		client: &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
		turn:   make(chan struct{}, 1),
	}
}

func (a *asker) knows(ctx context.Context, ticket string) bool {
	if ticket == "" || len(ticket) > maxTicket {
		return false
	}
	select {
	case a.turn <- struct{}{}:
		defer func() { <-a.turn }()
	case <-ctx.Done():
		return false
	}
	body, _ := json.Marshal(map[string]string{"program": a.program, "ticket": ticket})
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, a.url, bytes.NewReader(body))
	if err != nil {
		return false
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := a.client.Do(request)
	if err != nil {
		return false
	}
	defer response.Body.Close()
	return response.StatusCode == http.StatusNoContent
}

func handler(k *kept, started time.Time, knows func(context.Context, string) bool) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /log", func(w http.ResponseWriter, r *http.Request) {
		ticket, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || !knows(r.Context(), ticket) {
			http.Error(w, "Only the console is answered", http.StatusForbidden)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(map[string]any{"started_at": started, "lines": k.all()})
	})
	return mux
}

func say(format string, values ...any) {
	fmt.Fprintf(os.Stderr, "livepeer-helper: "+format+"\n", values...)
}

func main() {
	if len(os.Args) < 2 {
		say("name the program to start")
		os.Exit(2)
	}
	app, program := os.Getenv("HELPER_APP_URL"), os.Getenv("HELPER_PROGRAM")
	path, err := exec.LookPath(os.Args[1])
	if err != nil {
		say("%v", err)
		os.Exit(127)
	}
	if app == "" || program == "" {
		// With no console to answer there is nothing to stay for.
		say("%v", syscall.Exec(path, os.Args[1:], os.Environ()))
		os.Exit(126)
	}
	os.Exit(run(path, os.Args[1:], app, program))
}

// run starts the program, answers the console until it ends, and gives back the code it ended with.
func run(path string, args []string, app, program string) int {
	var k kept
	out, errs := &splitter{on: os.Stdout, keep: k.add}, &splitter{on: os.Stderr, keep: k.add}
	child := exec.Command(path, args[1:]...)
	child.Args[0] = args[0]
	child.Stdin, child.Stdout, child.Stderr = os.Stdin, out, errs
	// Something the program started may hold its output open after it has ended.
	child.WaitDelay = 5 * time.Second

	signals := make(chan os.Signal, 8)
	signal.Notify(signals, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP, syscall.SIGQUIT)
	started := time.Now().UTC()
	if err := child.Start(); err != nil {
		say("%v", err)
		return 126
	}
	go func() {
		for sent := range signals {
			_ = child.Process.Signal(sent)
		}
	}()

	port := os.Getenv("HELPER_PORT")
	if port == "" {
		port = "8079"
	}
	// The program matters more than its log: when this can't listen, it says so and leaves it running.
	if listener, err := net.Listen("tcp", ":"+port); err != nil {
		say("the console can't read this log: %v", err)
	} else {
		server := &http.Server{Handler: handler(&k, started, newAsker(app, program).knows), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 10 * time.Second, MaxHeaderBytes: 8 << 10}
		go func() { _ = server.Serve(listener) }()
		defer server.Close()
	}

	err := child.Wait()
	var ended *exec.ExitError
	switch {
	case err == nil || errors.Is(err, exec.ErrWaitDelay):
		return 0
	case errors.As(err, &ended):
		if status, ok := ended.Sys().(syscall.WaitStatus); ok && status.Signaled() {
			return 128 + int(status.Signal())
		}
		return ended.ExitCode()
	default:
		say("%v", err)
		return 1
	}
}
