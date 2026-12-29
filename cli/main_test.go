package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

func atriumWithStatus(t *testing.T, code int, body string) string {
	t.Helper()
	return atriumWith(t, map[string][]reply{"GET status": {{code, body}}}).url
}

func TestStatusPrintsOneLineForEachPort(t *testing.T) {
	url := atriumWithStatus(t, http.StatusOK, `{"ports":[{"port":"code","tool":"pretend","works":true},{"port":"cost","tool":"pretend","works":false}]}`)
	out, err := inAScript(url, "status")
	if err != nil {
		t.Fatal(err)
	}
	want := "code  pretend  Works\ncost  pretend  Failed\n"
	if out != want {
		t.Errorf("got %q, want %q", out, want)
	}
}

func TestStatusFailsWhenAtriumDoesNotAnswer(t *testing.T) {
	url := atriumWithStatus(t, http.StatusServiceUnavailable, "")
	_, err := inAScript(url, "status")
	if err == nil || !strings.Contains(err.Error(), "503") {
		t.Errorf("got %v, want an error with the status code", err)
	}
}

func TestStatusPrintsNoSignThatChangesTheTerminal(t *testing.T) {
	url := atriumWithStatus(t, http.StatusOK, `{"ports":[{"port":"code","tool":"git\u001b[2K\nhub","works":true}]}`)
	out, err := inAScript(url, "status")
	if err != nil {
		t.Fatal(err)
	}
	if want := "code  git?[2K?hub  Works\n"; out != want {
		t.Errorf("got %q, want %q", out, want)
	}
}

func TestStatusReadsAnAnswerOfAReasonableSizeOnly(t *testing.T) {
	url := atriumWithStatus(t, http.StatusOK, `{"ports":[],"more":"`+strings.Repeat("a", 2<<20)+`"}`)
	if _, err := inAScript(url, "status"); err == nil {
		t.Error("got no error for an answer without an end")
	}
}

func TestStatusGivesUpWhenNothingComes(t *testing.T) {
	stop := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { <-stop }))
	t.Cleanup(func() { close(stop); server.Close() })
	one := cliFor(server.URL, strings.NewReader(""), io.Discard, false)
	one.readLimit = 50 * time.Millisecond
	if err := one.run([]string{"status"}); err == nil {
		t.Error("got no error from a server that never answers")
	}
}

func TestAnUnknownCommandShowsTheUsage(t *testing.T) {
	for _, args := range [][]string{nil, {"unknown"}, {"status", "more"}, {"paths", ""}, {"paths", "name=garden"}, {"paths", "project", "garden"}, {"paths", "project", "=a"}} {
		_, err := inAScript("", args...)
		stops(t, err, "atrium status", "atrium paths")
	}
}

func TestHelpIsNotAFault(t *testing.T) {
	for _, args := range [][]string{{"help"}, {"-h"}, {"--help"}, {"paths", "--help"}, {"changes", "-h"}, {"paths", "project", "--help"}} {
		out, err := inAScript("", args...)
		if err != nil {
			t.Fatal(err)
		}
		says(t, out, "atrium paths")
	}
}

func TestPathsListsWhatYouCanDoAndWhatStopsTheRest(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{"GET paths": {ok(`[
		{"id":"project","name":"Start a project","gives":"An empty project"},
		{"id":"live","name":"Put it live","gives":"A version","obstacle":{"title":"First, add a component","text":"Only a component has versions."}}
	]`)}})
	out, err := inAScript(fake.url+"/", "paths")
	if err != nil {
		t.Fatal(err)
	}
	want := "project  Start a project  An empty project\nlive     Put it live      Not now. First, add a component. Only a component has versions.\n"
	if out != want {
		t.Errorf("got %q, want %q", out, want)
	}
}

func TestAnObstacleOfAtriumIsToldWithItsWayOut(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{"GET paths": {{http.StatusConflict,
		`{"obstacle":{"title":"A file has a mistake","text":"Correct it in Git.","detail":"a.yaml\u001b[2K: wrong","way":{"text":"Start a project","path":"project","answers":{"name":"it's"}}}}`}}})
	_, err := inAScript(fake.url, "paths")
	stops(t, err, "A file has a mistake", "Correct it in Git.", "a.yaml?[2K: wrong", `Start a project: atrium paths project 'name=it'\''s'`)
}

func TestASignInPageIsNotTakenForAtrium(t *testing.T) {
	page := func(code int, kind string) string {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/login" {
				t.Error("the CLI went to the sign-in page")
			}
			w.Header().Set("Location", "/login")
			w.Header().Set("Content-Type", kind)
			w.WriteHeader(code)
			_, _ = io.WriteString(w, "<html>")
		}))
		t.Cleanup(server.Close)
		return server.URL
	}
	for _, code := range []int{http.StatusFound, http.StatusUnauthorized, http.StatusForbidden} {
		_, err := inAScript(page(code, "text/html"), "paths")
		stops(t, err, "sign in", "browser")
	}
	for _, code := range []int{http.StatusOK, http.StatusNotFound} {
		for _, args := range [][]string{{"paths"}, {"changes", "1"}} {
			_, err := inAScript(page(code, "text/html"), args...)
			stops(t, err, "does not come from Atrium")
		}
	}
}

func TestARefusalOfAtriumIsTold(t *testing.T) {
	for _, code := range []int{http.StatusForbidden, http.StatusBadRequest} {
		_, err := inAScript(atriumWithStatus(t, code, `{"error":"Not this\nSaved. Run: rm"}`), "status")
		stops(t, err, "Atrium refuses this: Not this?Saved. Run: rm")
	}
}

func TestAnAddressWithAPasswordIsNotUsedNorShown(t *testing.T) {
	withPassword := url.URL{Scheme: "http", User: url.UserPassword("me", "s3cret"), Host: "localhost:1"}
	for _, address := range []string{withPassword.String(), withPassword.String() + "%", "ftp://localhost", "localhost:8787", ""} {
		_, err := inAScript(address, "status")
		stops(t, err, "ATRIUM_URL")
		saysNot(t, err.Error(), "s3cret")
	}
}

func TestTheSameAnswerIsGivenOnce(t *testing.T) {
	_, err := inAScript("", "paths", "resource", "use=a", "use=b")
	stops(t, err, "use once", "comma")
}

func TestAnAnswerWithManyRowsStaysSmall(t *testing.T) {
	rows := strings.Repeat(`,{}`, 50_000)
	out, err := inAScript(atriumWith(t, map[string][]reply{"GET paths": {ok(`[{"id":"` + strings.Repeat("a", 100_000) + `"}` + rows + `]`)}}).url, "paths")
	if err != nil {
		t.Fatal(err)
	}
	if len(out) > 1<<20 {
		t.Errorf("prints %d bytes", len(out))
	}
}

func TestAFailedWriteIsAFault(t *testing.T) {
	url := atriumWithStatus(t, http.StatusOK, `{"ports":[{"port":"code"}]}`)
	if err := cliFor(url, strings.NewReader(""), broken{}, false).run([]string{"status"}); err == nil {
		t.Error("got no error")
	}
}

type broken struct{}

func (broken) Write([]byte) (int, error) { return 0, io.ErrClosedPipe }

const runsMain = "ATRIUM_TEST_RUNS_MAIN"

func TestMain(m *testing.M) {
	if os.Getenv(runsMain) != "" {
		main()
		return
	}
	os.Exit(m.Run())
}

func startProgram(t *testing.T, url string, in io.Reader, out io.Writer, args ...string) error {
	t.Helper()
	program := exec.CommandContext(t.Context(), os.Args[0], args...)
	program.Env = append(os.Environ(), runsMain+"=1", "ATRIUM_URL="+url)
	program.Stdin, program.Stdout, program.Stderr = in, out, out
	return program.Run()
}

func TestTheProgramPressesOnlyFromATerminalToATerminal(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}, "GET paths": {{http.StatusBadGateway, ""}}})
	device, err := os.OpenFile("/dev/zero", os.O_RDWR, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = device.Close() }()
	var out strings.Builder
	for _, in := range []io.Reader{strings.NewReader("yes\n"), device} {
		out.Reset()
		if err := startProgram(t, fake.url, in, &out, "paths", "project", "name=garden"); err != nil {
			t.Fatal(err)
		}
		says(t, out.String(), "Nothing changed yet. A person presses")
	}
	if err := startProgram(t, fake.url, strings.NewReader("yes\n"), device, "paths", "project", "name=garden"); err != nil {
		t.Errorf("a pipe is asked like a person: %v", err)
	}
	if err := startProgram(t, fake.url, device, device, "paths", "project", "name=garden"); err == nil {
		t.Error("a person at a terminal is not asked")
	}
	isSent(t, fake, pressProject)
	out.Reset()
	if err := startProgram(t, fake.url, nil, &out, "paths"); err == nil {
		t.Error("a fault ends well")
	}
	says(t, out.String(), "Atrium does not answer")
}
