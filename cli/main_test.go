package main

import (
	"io"
	"net/http"
	"net/http/httptest"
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
	one := newCLI(server.URL, strings.NewReader(""), io.Discard, false)
	one.client.Timeout = 50 * time.Millisecond
	if err := one.run([]string{"status"}); err == nil {
		t.Error("got no error from a server that never answers")
	}
}

func TestAnUnknownCommandShowsTheUsage(t *testing.T) {
	for _, args := range [][]string{nil, {"unknown"}, {"status", "more"}, {"paths", ""}, {"paths", "name=garden"}, {"paths", "project", "garden"}} {
		_, err := inAScript("", args...)
		stops(t, err, "atrium status", "atrium paths")
	}
}

func TestHelpIsNotAFault(t *testing.T) {
	for _, word := range []string{"help", "-h", "--help"} {
		out, err := inAScript("", word)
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
	_, err := inAScript(page(http.StatusOK, "text/html"), "paths")
	stops(t, err, "does not come from Atrium")
}
