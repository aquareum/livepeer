package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestKeepsTheEnd(t *testing.T) {
	var k kept
	for range maxLines + 10 {
		k.add("a line")
	}
	k.add("the last\r\n")
	all := k.all()
	if len(all) != maxLines || all[len(all)-1].Text != "the last" {
		t.Fatalf("kept %d lines, ending %q", len(all), all[len(all)-1].Text)
	}
	for range 400 {
		k.add(strings.Repeat("x", maxLine))
	}
	if k.size > maxBytes {
		t.Fatalf("kept %d bytes", k.size)
	}
}

func TestSplitsLinesAndPassesAllOn(t *testing.T) {
	var on bytes.Buffer
	var lines []string
	s := &splitter{on: &on, keep: func(text string) { lines = append(lines, text) }}
	long := strings.Repeat("y", maxLine+50)
	wrote := "one\ntw" + "o\n" + long + "\nlast\n"
	for _, piece := range []string{"one\ntw", "o\n" + long[:100], long[100:] + "\nlast\n"} {
		if n, err := s.Write([]byte(piece)); n != len(piece) || err != nil {
			t.Fatal(n, err)
		}
	}
	if on.String() != wrote {
		t.Fatal("what was passed on was changed")
	}
	if len(lines) != 4 || lines[1] != "two" || len(lines[2]) != maxLine || lines[3] != "last" {
		t.Fatalf("lines: %d", len(lines))
	}
}

func TestAnswersOnlyTheConsole(t *testing.T) {
	asked := 0
	console := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked++
		var body map[string]string
		_ = json.NewDecoder(r.Body).Decode(&body)
		if r.URL.Path != "/api/server-logs/ticket" || body["program"] != "engine" {
			t.Errorf("asked %s for %q", r.URL.Path, body["program"])
		}
		switch body["ticket"] {
		case "good":
			w.WriteHeader(http.StatusNoContent)
		case "elsewhere":
			http.Redirect(w, r, "/ok", http.StatusFound)
		default:
			w.WriteHeader(http.StatusForbidden)
		}
	}))
	defer console.Close()
	var k kept
	k.add("hello")
	server := httptest.NewServer(handler(&k, time.Now(), newAsker(console.URL+"/", "engine").knows))
	defer server.Close()
	for ticket, want := range map[string]int{"": 403, "bad": 403, "elsewhere": 403, strings.Repeat("z", maxTicket+1): 403, "good": 200} {
		request, _ := http.NewRequest("GET", server.URL+"/log", nil)
		if ticket != "" {
			request.Header.Set("Authorization", "Bearer "+ticket)
		}
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != want {
			t.Errorf("%.10q: %d", ticket, response.StatusCode)
		}
		if want == 200 {
			var log struct{ Lines []line }
			if err := json.NewDecoder(response.Body).Decode(&log); err != nil || len(log.Lines) != 1 || log.Lines[0].Text != "hello" {
				t.Errorf("answered %v %v", log, err)
			}
		}
		response.Body.Close()
	}
	if asked != 3 {
		t.Errorf("the console was asked %d times", asked)
	}
	console.Close()
	if newAsker(console.URL, "engine").knows(context.Background(), "good") {
		t.Error("answered with no console to ask")
	}
}

// The program is this test itself, started again as the helper.
func TestMain(m *testing.M) {
	if os.Getenv("HELPER_UNDER_TEST") == "1" {
		os.Args = append(os.Args[:1], os.Args[2:]...)
		main()
		return
	}
	os.Exit(m.Run())
}

func helper(app string, args ...string) *exec.Cmd {
	command := exec.Command(os.Args[0], append([]string{"--"}, args...)...)
	command.Env = append(os.Environ(), "HELPER_UNDER_TEST=1", "HELPER_APP_URL="+app, "HELPER_PROGRAM=engine", "HELPER_PORT=0")
	return command
}

func TestEndsAsTheProgramDid(t *testing.T) {
	for _, app := range []string{"", "http://127.0.0.1:1"} {
		command := helper(app, "sh", "-c", "echo out; echo err >&2; exit 7")
		var out, errs bytes.Buffer
		command.Stdout, command.Stderr = &out, &errs
		_ = command.Run()
		if command.ProcessState.ExitCode() != 7 || out.String() != "out\n" || errs.String() != "err\n" {
			t.Errorf("app %q: %d %q %q", app, command.ProcessState.ExitCode(), out.String(), errs.String())
		}
	}
	if command := helper("http://127.0.0.1:1", "no-such-program"); command.Run() == nil || command.ProcessState.ExitCode() != 127 {
		t.Error("a program that isn't there")
	}
}

func TestPassesOnARequestToStop(t *testing.T) {
	command := helper("http://127.0.0.1:1", "sh", "-c", `trap 'echo stopping; exit 0' TERM; echo ready; while :; do sleep 0.05; done`)
	pipe, _ := command.StdoutPipe()
	if err := command.Start(); err != nil {
		t.Fatal(err)
	}
	first := make([]byte, 6)
	if _, err := pipe.Read(first); err != nil {
		t.Fatal(err)
	}
	_ = command.Process.Signal(syscall.SIGTERM)
	rest := make([]byte, 32)
	n, _ := pipe.Read(rest)
	if err := command.Wait(); err != nil || string(rest[:n]) != "stopping\n" {
		t.Errorf("%v %q", err, rest[:n])
	}
}
