package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

type reply struct {
	code int
	body string
}

type fakeAtrium struct {
	url     string
	mutex   sync.Mutex
	replies map[string][]reply
	sent    []string
}

func ok(body string) reply { return reply{http.StatusOK, body} }

func atriumWith(t *testing.T, replies map[string][]reply) *fakeAtrium {
	t.Helper()
	fake := &fakeAtrium{replies: replies}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	fake.url = server.URL
	return fake
}

func (f *fakeAtrium) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	asked := r.Method + " " + strings.TrimPrefix(r.URL.EscapedPath(), "/api/v1/")
	body, _ := io.ReadAll(r.Body)
	f.sent = append(f.sent, strings.TrimSpace(asked+" "+string(body)))
	left := f.replies[asked]
	if len(left) == 0 {
		http.Error(w, `{"error":"No such address"}`, http.StatusNotFound)
		return
	}
	if len(left) > 1 {
		f.replies[asked] = left[1:]
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(left[0].code)
	_, _ = io.WriteString(w, left[0].body)
}

func (f *fakeAtrium) sentTo(asked string) []string {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	var found []string
	for _, one := range f.sent {
		if body, isIt := strings.CutPrefix(one, asked); isIt {
			found = append(found, strings.TrimSpace(body))
		}
	}
	return found
}

func inAScript(url string, args ...string) (string, error) {
	var out strings.Builder
	one := newCLI(url, strings.NewReader(""), &out, false)
	one.pause = func(time.Duration) {}
	err := one.run(args)
	return out.String(), err
}

func atATerminal(url, typed string, args ...string) (string, error) {
	var out strings.Builder
	one := newCLI(url, strings.NewReader(typed), &out, true)
	one.pause = func(time.Duration) {}
	err := one.run(args)
	return out.String(), err
}

func says(t *testing.T, text string, wanted ...string) {
	t.Helper()
	for _, one := range wanted {
		if !strings.Contains(text, one) {
			t.Errorf("got %q, want it to say %q", text, one)
		}
	}
}

func saysNot(t *testing.T, text string, unwanted ...string) {
	t.Helper()
	for _, one := range unwanted {
		if strings.Contains(text, one) {
			t.Errorf("got %q, want it not to say %q", text, one)
		}
	}
}

func stops(t *testing.T, err error, wanted ...string) {
	t.Helper()
	if err == nil {
		t.Fatalf("got no error, want %q", wanted)
	}
	says(t, err.Error(), wanted...)
}
