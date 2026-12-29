package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func atriumThatAnswers(t *testing.T, code int, body string) string {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/status" {
			t.Errorf("asked %s", r.URL.Path)
		}
		w.WriteHeader(code)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)
	return server.URL
}

func TestStatusPrintsOneLineForEachPort(t *testing.T) {
	url := atriumThatAnswers(t, http.StatusOK,
		`{"ports":[{"port":"code","tool":"pretend","works":true},{"port":"cost","tool":"pretend","works":false}]}`)
	var out strings.Builder
	if err := run([]string{"status"}, url, &out); err != nil {
		t.Fatal(err)
	}
	want := "code  pretend  Works\ncost  pretend  Failed\n"
	if out.String() != want {
		t.Errorf("got %q, want %q", out.String(), want)
	}
}

func TestStatusFailsWhenAtriumDoesNotAnswer(t *testing.T) {
	url := atriumThatAnswers(t, http.StatusServiceUnavailable, "")
	err := run([]string{"status"}, url, &strings.Builder{})
	if err == nil || !strings.Contains(err.Error(), "503") {
		t.Errorf("got %v, want an error with the status code", err)
	}
}

func TestStatusPrintsNoSignThatChangesTheTerminal(t *testing.T) {
	url := atriumThatAnswers(t, http.StatusOK,
		`{"ports":[{"port":"code","tool":"git\u001b[2K\nhub","works":true}]}`)
	var out strings.Builder
	if err := run([]string{"status"}, url, &out); err != nil {
		t.Fatal(err)
	}
	if want := "code  git?[2K?hub  Works\n"; out.String() != want {
		t.Errorf("got %q, want %q", out.String(), want)
	}
}

func TestStatusReadsAnAnswerOfAReasonableSizeOnly(t *testing.T) {
	url := atriumThatAnswers(t, http.StatusOK, `{"ports":[],"more":"`+strings.Repeat("a", 2<<20)+`"}`)
	if err := run([]string{"status"}, url, &strings.Builder{}); err == nil {
		t.Error("got no error for an answer without an end")
	}
}

func TestStatusGivesUpWhenNothingComes(t *testing.T) {
	stop := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { <-stop }))
	t.Cleanup(func() { close(stop); server.Close() })
	client := &http.Client{Timeout: 50 * time.Millisecond}
	if err := status(client, server.URL, &strings.Builder{}); err == nil {
		t.Error("got no error from a server that never answers")
	}
}

func TestAnUnknownCommandShowsTheUsage(t *testing.T) {
	for _, args := range [][]string{nil, {"unknown"}} {
		err := run(args, "", &strings.Builder{})
		if err == nil || !strings.Contains(err.Error(), "usage: atrium status") {
			t.Errorf("%v: got %v, want the usage", args, err)
		}
	}
}
