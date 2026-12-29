// livepeer-helper starts one program and stays beside it (docs/server-logs.md). What the program writes goes on to where it
// always went, and the last of it is kept in memory for the console, which asks for it when an owner does. It starts the
// program again when an owner asks for that.
//
//	livepeer-helper lpb serve
//
// It holds no secret, and can do nothing to the program it started but ask it to stop and start it again as it was. To be
// told or given anything, a caller hands over a ticket for that one thing, and the helper asks the console, at the address
// it was started with, whether it wrote it. So only the console is answered, and there is no key to share out.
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
	"strconv"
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
	// How often the program can be started again. Longer than a ticket lasts, so each is good for one restart.
	betweenRestarts = 3 * time.Minute
	// How long it is given to stop before it is made to. The engine's own patience with what it is doing is shorter.
	toStop = 45 * time.Second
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

func (a *asker) knows(ctx context.Context, action, ticket string) bool {
	if ticket == "" || len(ticket) > maxTicket {
		return false
	}
	select {
	case a.turn <- struct{}{}:
		defer func() { <-a.turn }()
	case <-ctx.Done():
		return false
	}
	body, _ := json.Marshal(map[string]string{"program": a.program, "action": action, "ticket": ticket})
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

// runner is the program as it runs now, and what has been asked of it.
type runner struct {
	mu      sync.Mutex
	child   *exec.Cmd
	started time.Time
	// The last time it was asked for again, and who waits for it to be back.
	asked time.Time
	back  chan struct{}
	// The host has asked it to stop, so it isn't started again.
	stopping bool
}

func (r *runner) since() time.Time {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.started
}

// begin starts the program, and tells whoever asked for it again.
func (r *runner) begin(child *exec.Cmd) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if err := child.Start(); err != nil {
		return err
	}
	r.child, r.started = child, time.Now().UTC()
	if r.back != nil {
		close(r.back)
		r.back = nil
	}
	if r.stopping {
		_ = child.Process.Signal(syscall.SIGTERM)
	}
	return nil
}

// ended says whether the program is to be started again: it was asked for, and the host hasn't said to stop.
func (r *runner) ended() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.back != nil && !r.stopping
}

func (r *runner) pass(sent os.Signal) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sent != syscall.SIGHUP {
		r.stopping = true
	}
	if r.child != nil {
		_ = r.child.Process.Signal(sent)
	}
}

// again asks the program to stop, so that it is started again, and makes it when it won't. It answers with what closes once
// it is back, or with how long until it can be asked for.
func (r *runner) again(now time.Time) (<-chan struct{}, time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if left := betweenRestarts - now.Sub(r.asked); r.back != nil || r.stopping || r.child == nil || left > 0 {
		return nil, max(left, time.Second)
	}
	r.asked, r.back = now, make(chan struct{})
	child, back := r.child, r.back
	_ = child.Process.Signal(syscall.SIGTERM)
	go func() {
		select {
		case <-back:
		case <-time.After(toStop):
			_ = child.Process.Kill()
		}
	}()
	return back, 0
}

func handler(k *kept, r *runner, knows func(ctx context.Context, action, ticket string) bool) http.Handler {
	mux := http.NewServeMux()
	// Each address takes a ticket written for it: one that reads the log restarts nothing.
	only := func(action string, answer http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, request *http.Request) {
			ticket, ok := strings.CutPrefix(request.Header.Get("Authorization"), "Bearer ")
			if !ok || !knows(request.Context(), action, ticket) {
				http.Error(w, "Only the console is answered", http.StatusForbidden)
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			answer(w, request)
		}
	}
	mux.HandleFunc("GET /log", only("log", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"started_at": r.since(), "lines": k.all()})
	}))
	mux.HandleFunc("POST /restart", only("restart", func(w http.ResponseWriter, request *http.Request) {
		back, wait := r.again(time.Now())
		if back == nil {
			w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds()+1)))
			http.Error(w, "It was restarted a moment ago", http.StatusTooManyRequests)
			return
		}
		say("the console asked for a restart")
		select {
		case <-back:
			w.WriteHeader(http.StatusNoContent)
		case <-request.Context().Done():
		}
	}))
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

// run starts the program, answers the console until it ends, and gives back the code it ended with. One that ends because the
// console asked for a restart is started again.
func run(path string, args []string, app, program string) int {
	var k kept
	var r runner

	signals := make(chan os.Signal, 8)
	signal.Notify(signals, syscall.SIGTERM, syscall.SIGINT, syscall.SIGHUP, syscall.SIGQUIT)
	go func() {
		for sent := range signals {
			r.pass(sent)
		}
	}()

	port := os.Getenv("HELPER_PORT")
	if port == "" {
		port = "8079"
	}
	// The program matters more than its log: when this can't listen, it says so and leaves it running.
	if listener, err := net.Listen("tcp", ":"+port); err != nil {
		say("the console can't read this log or restart this: %v", err)
	} else {
		server := &http.Server{Handler: handler(&k, &r, newAsker(app, program).knows), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 5 * time.Second, WriteTimeout: toStop + 20*time.Second, IdleTimeout: 10 * time.Second, MaxHeaderBytes: 8 << 10}
		go func() { _ = server.Serve(listener) }()
		defer server.Close()
	}

	for {
		child := exec.Command(path, args[1:]...)
		child.Args[0] = args[0]
		child.Stdin, child.Stdout, child.Stderr = os.Stdin, &splitter{on: os.Stdout, keep: k.add}, &splitter{on: os.Stderr, keep: k.add}
		// Something the program started may hold its output open after it has ended.
		child.WaitDelay = 5 * time.Second
		if err := r.begin(child); err != nil {
			say("%v", err)
			return 126
		}
		err := child.Wait()
		if r.ended() {
			continue
		}
		return code(err)
	}
}

func code(err error) int {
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
