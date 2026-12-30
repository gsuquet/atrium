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
	if r.Header.Get("X-Requested-With") != "XMLHttpRequest" {
		http.Error(w, "a sign-in page answers here", http.StatusFound)
		return
	}
	body, _ := io.ReadAll(r.Body)
	f.sent = append(f.sent, strings.TrimSpace(asked+" "+string(body)))
	left := f.replies[asked]
	if len(left) == 0 {
		left = []reply{{http.StatusNotFound, `{"error":"No such address"}`}}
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

type person struct {
	mutex  sync.Mutex
	asked  *sync.Cond
	lines  []string
	seen   strings.Builder
	prompt bool
}

func typing(lines ...string) *person {
	one := &person{lines: lines}
	one.asked = sync.NewCond(&one.mutex)
	return one
}

func (p *person) Write(text []byte) (int, error) {
	p.mutex.Lock()
	defer p.mutex.Unlock()
	p.seen.Write(text)
	if p.prompt = strings.HasSuffix(p.seen.String(), ": "); p.prompt {
		p.asked.Signal()
	}
	return len(text), nil
}

func (p *person) Read(into []byte) (int, error) {
	p.mutex.Lock()
	defer p.mutex.Unlock()
	for !p.prompt {
		p.asked.Wait()
	}
	p.prompt = false
	if len(p.lines) == 0 {
		return 0, io.EOF
	}
	size := copy(into, p.lines[0]+"\n")
	p.lines = p.lines[1:]
	return size, nil
}

func (p *person) saw() string {
	p.mutex.Lock()
	defer p.mutex.Unlock()
	return p.seen.String()
}

func cliFor(url string, in io.Reader, out io.Writer, isPerson bool) *cli {
	clock := time.Date(2026, 12, 29, 21, 0, 0, 0, time.UTC)
	one := newCLI(url, in, out, isPerson)
	one.settle = time.Millisecond
	one.keychain = &fakeKeychain{kept: map[string]string{}}
	one.now = func() time.Time { return clock }
	one.pause = func(pause time.Duration) { clock = clock.Add(pause) }
	return one
}

func inAScript(url string, args ...string) (string, error) {
	var out strings.Builder
	err := cliFor(url, strings.NewReader("yes\nyes\n"), &out, false).run(args)
	return out.String(), err
}

func atATerminal(url string, typed []string, args ...string) (string, error) {
	one := typing(typed...)
	err := cliFor(url, one, one, true).run(args)
	return one.saw(), err
}

type typed = []string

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
