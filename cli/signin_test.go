package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeKeychain struct {
	mutex  sync.Mutex
	kept   map[string]string
	broken error
}

func (f *fakeKeychain) read(name string) (string, error) {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	return f.kept[name], f.broken
}

func (f *fakeKeychain) write(name, secret string) error {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	f.kept[name] = secret
	return f.broken
}

func (f *fakeKeychain) remove(name string) error {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	delete(f.kept, name)
	return f.broken
}

type closedAtrium struct {
	*testing.T
	mutex      sync.Mutex
	url        string
	service    string
	keychain   *fakeKeychain
	resource   map[string]any
	metadata   map[string]any
	challenge  string
	redirect   string
	good       string
	refresh    string
	turn       int
	revoked    []string
	refreshes  int
	refusal    string
	answers    map[string]reply
	closes     int
	revocation int
	now        time.Time
}

func closed(t *testing.T) *closedAtrium {
	t.Helper()
	f := &closedAtrium{
		T: t, keychain: &fakeKeychain{kept: map[string]string{}}, revocation: http.StatusOK, closes: http.StatusUnauthorized,
		now:     time.Date(2026, 12, 30, 9, 0, 0, 0, time.UTC),
		answers: map[string]reply{"me": ok(`{"name":"sam"}`), "status": ok(`{"ports":[{"port":"code","tool":"pretend","works":true}]}`)},
	}
	service := httptest.NewServer(http.HandlerFunc(f.signIn))
	site := httptest.NewServer(http.HandlerFunc(f.atrium))
	t.Cleanup(service.Close)
	t.Cleanup(site.Close)
	f.url, f.service = site.URL, service.URL
	f.resource = map[string]any{"resource": f.url, "authorization_servers": []string{f.service}}
	f.metadata = map[string]any{
		"issuer":                           f.service,
		"authorization_endpoint":           f.service + "/authorize",
		"token_endpoint":                   f.service + "/token",
		"registration_endpoint":            f.service + "/register",
		"revocation_endpoint":              f.service + "/revoke",
		"code_challenge_methods_supported": []string{"S256"},
	}
	return f
}

func (f *closedAtrium) atrium(w http.ResponseWriter, r *http.Request) {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	if r.URL.Path == "/about-sign-in" {
		_ = json.NewEncoder(w).Encode(f.resource)
		return
	}
	if f.good == "" || r.Header.Get("Authorization") != "Bearer "+f.good {
		if f.resource != nil {
			w.Header().Set("WWW-Authenticate", `Bearer realm="OAuth", error="invalid_token", resource_metadata="`+f.url+`/about-sign-in"`)
		}
		http.Error(w, "<html>", f.closes)
		return
	}
	answer := f.answers[strings.TrimPrefix(r.URL.Path, "/api/v1/")]
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(answer.code)
	_, _ = io.WriteString(w, answer.body)
}

func (f *closedAtrium) gives(w http.ResponseWriter) {
	f.turn++
	f.good, f.refresh = fmt.Sprintf("access-%d", f.turn), fmt.Sprintf("refresh-%d", f.turn)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"access_token": f.good, "refresh_token": f.refresh, "token_type": "bearer", "expires_in": 900,
	})
}

func (f *closedAtrium) signIn(w http.ResponseWriter, r *http.Request) {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	refuse := func(why string) {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": why})
	}
	switch r.URL.Path {
	case "/.well-known/oauth-authorization-server":
		_ = json.NewEncoder(w).Encode(f.metadata)
	case "/register":
		var asked struct {
			Redirects []string `json:"redirect_uris"`
			Method    string   `json:"token_endpoint_auth_method"`
		}
		if json.NewDecoder(r.Body).Decode(&asked) != nil || len(asked.Redirects) != 1 || asked.Method != "none" || f.refusal != "" {
			refuse(f.refusal)
			return
		}
		f.redirect = asked.Redirects[0]
		w.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(w, `{"client_id":"the cli"}`)
	case "/token":
		_ = r.ParseForm()
		verifier := sha256.Sum256([]byte(r.Form.Get("code_verifier")))
		isCode := r.Form.Get("grant_type") == "authorization_code" && r.Form.Get("code") == "the code" &&
			r.Form.Get("redirect_uri") == f.redirect && base64.RawURLEncoding.EncodeToString(verifier[:]) == f.challenge
		isRefresh := r.Form.Get("grant_type") == "refresh_token" && r.Form.Get("refresh_token") == f.refresh && f.refresh != ""
		if isRefresh {
			f.refreshes++
		}
		if r.Form.Get("client_id") != "the cli" || !isCode && !isRefresh {
			refuse("invalid_grant")
			return
		}
		f.gives(w)
	case "/revoke":
		_ = r.ParseForm()
		f.revoked = append(f.revoked, r.Form.Get("token"))
		w.WriteHeader(f.revocation)
	}
}

func (f *closedAtrium) browser(change func(url.Values)) func(string) error {
	return func(address string) error {
		at, err := url.Parse(address)
		if err != nil {
			return err
		}
		asked := at.Query()
		f.mutex.Lock()
		f.challenge = asked.Get("code_challenge")
		isAsked := strings.HasPrefix(address, f.service+"/authorize?") && asked.Get("client_id") == "the cli" &&
			asked.Get("response_type") == "code" && asked.Get("code_challenge_method") == "S256" &&
			asked.Get("redirect_uri") == f.redirect && asked.Get("resource") == f.url
		f.mutex.Unlock()
		if !isAsked {
			f.Errorf("the browser opened %s", address)
		}
		back := url.Values{"code": {"the code"}, "state": {asked.Get("state")}}
		if change != nil {
			change(back)
		}
		go func() {
			answer, err := http.Get(asked.Get("redirect_uri") + "?" + back.Encode())
			if err == nil {
				_ = answer.Body.Close()
			}
		}()
		return nil
	}
}

func (f *closedAtrium) runs(open func(string) error, isPerson bool, args ...string) (string, error) {
	var out strings.Builder
	one := cliFor(f.url, strings.NewReader(""), &out, isPerson)
	one.keychain, one.open, one.signInLimit = f.keychain, open, 300*time.Millisecond
	one.now = func() time.Time { return f.now }
	err := one.run(args)
	return out.String(), err
}

func (f *closedAtrium) signedIn() *closedAtrium {
	f.Helper()
	out, err := f.runs(f.browser(nil), true, "sign-in")
	if err != nil {
		f.Fatal(err)
	}
	says(f.T, out, "You are signed in as sam", f.service+"/authorize?")
	saysNot(f.T, out, "access-1", "refresh-1", "the code")
	return f
}

func (f *closedAtrium) keptNothing() {
	f.Helper()
	if len(f.keychain.kept) > 0 {
		f.Errorf("the keychain holds %v", f.keychain.kept)
	}
}

func TestSignInKeepsASessionInTheKeychainForThisAtriumOnly(t *testing.T) {
	f := closed(t).signedIn()
	if len(f.keychain.kept) != 1 || f.keychain.kept[f.url] == "" {
		t.Errorf("the keychain holds %v", f.keychain.kept)
	}
	out, err := f.runs(nil, false, "status")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "Works")
	other := closed(t)
	other.keychain = f.keychain
	other.good = "access-1"
	_, err = other.runs(nil, false, "status")
	stops(t, err, "atrium sign-in")
}

func TestAPageToSignInIsFollowedByItsHeaderOnly(t *testing.T) {
	f := closed(t)
	f.closes = http.StatusFound
	f.signedIn()
}

func TestWithoutASessionTheCommandToSignInIsTold(t *testing.T) {
	_, err := closed(t).runs(nil, false, "status")
	stops(t, err, "asks you to sign in", "atrium sign-in")
}

func TestAScriptCannotSignIn(t *testing.T) {
	f := closed(t)
	_, err := f.runs(f.browser(nil), false, "sign-in")
	stops(t, err, "in a terminal")
	f.keptNothing()
}

func TestAnOpenAtriumNeedsNoSignIn(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{"GET me": {ok(`{"name":"sam"}`)}})
	out, err := atATerminal(fake.url, nil, "sign-in")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "asks nobody to sign in")
}

func TestSignInTakesOnlyTheAnswerToItsOwnQuestion(t *testing.T) {
	for name, change := range map[string]func(url.Values){
		"another state": func(back url.Values) { back.Set("state", "other") },
		"no state":      func(back url.Values) { back.Del("state") },
		"another iss":   func(back url.Values) { back.Set("iss", "https://other.example") },
		"another code":  func(back url.Values) { back.Set("code", "other") },
		"no code":       func(back url.Values) { back.Del("code") },
		"a refusal":     func(back url.Values) { back.Del("code"); back.Set("error", "access_denied") },
	} {
		t.Run(name, func(t *testing.T) {
			f := closed(t)
			_, err := f.runs(f.browser(change), true, "sign-in")
			stops(t, err, "not signed in")
			f.keptNothing()
		})
	}
}

func TestAWrongAnswerDoesNotEndTheWaitForTheRightOne(t *testing.T) {
	f := closed(t)
	right := f.browser(nil)
	open := func(address string) error {
		at, _ := url.Parse(address)
		back := at.Query().Get("redirect_uri")
		for _, wrong := range []string{"?code=x&state=y", "favicon.ico", "?error=access_denied"} {
			answer, err := http.Get(back + wrong)
			if err != nil {
				return err
			}
			_ = answer.Body.Close()
			if answer.StatusCode != http.StatusNotFound {
				t.Errorf("%s got %s", wrong, answer.Status)
			}
		}
		renamed, _ := http.NewRequest(http.MethodGet, back+"?code=x&state="+at.Query().Get("state"), nil)
		renamed.Host = "other.example"
		answer, err := http.DefaultClient.Do(renamed)
		if err != nil || answer.StatusCode != http.StatusNotFound {
			t.Errorf("another host got %v, %v", answer, err)
		}
		return right(address)
	}
	if _, err := f.runs(open, true, "sign-in"); err != nil {
		t.Fatal(err)
	}
}

func TestSignInStillWorksByHandWhenNoBrowserOpens(t *testing.T) {
	f := closed(t)
	open := func(address string) error {
		_ = f.browser(nil)(address)
		return errors.New("no browser")
	}
	if _, err := f.runs(open, true, "sign-in"); err != nil {
		t.Fatal(err)
	}
}

func TestSignInTrustsNoOtherPlace(t *testing.T) {
	for name, change := range map[string]func(*closedAtrium){
		"about another Atrium":         func(f *closedAtrium) { f.resource["resource"] = "https://other.example" },
		"without a service":            func(f *closedAtrium) { f.resource["authorization_servers"] = []string{} },
		"a service without a lock":     func(f *closedAtrium) { f.resource["authorization_servers"] = []string{"http://other.example"} },
		"another issuer":               func(f *closedAtrium) { f.metadata["issuer"] = "https://other.example" },
		"a page without a lock":        func(f *closedAtrium) { f.metadata["authorization_endpoint"] = "http://other.example/a" },
		"a page that is a file":        func(f *closedAtrium) { f.metadata["authorization_endpoint"] = "file:///etc/passwd" },
		"a token place without a lock": func(f *closedAtrium) { f.metadata["token_endpoint"] = "http://other.example/a" },
		"without the challenge":        func(f *closedAtrium) { f.metadata["code_challenge_methods_supported"] = []string{"plain"} },
		"without a way to register":    func(f *closedAtrium) { delete(f.metadata, "registration_endpoint") },
		"a CLI that is refused":        func(f *closedAtrium) { f.refusal = "invalid_redirect_uri" },
		"nothing about the sign-in":    func(f *closedAtrium) { f.resource = nil },
	} {
		t.Run(name, func(t *testing.T) {
			f := closed(t)
			change(f)
			open := func(address string) error { t.Errorf("it opened %s", address); return nil }
			_, err := f.runs(open, true, "sign-in")
			stops(t, err, "does not let a terminal sign in")
			f.keptNothing()
		})
	}
}

func TestSignInGoesOnlyThroughALock(t *testing.T) {
	for _, address := range []string{"http://atrium.example.com", "http://127.0.0.1.example.com", "http://localhost.example.com"} {
		_, err := atATerminal(address, nil, "sign-in")
		stops(t, err, "https")
	}
}

func TestSignInKeepsNothingForSomebodyWithoutAccess(t *testing.T) {
	f := closed(t)
	f.answers["me"] = reply{http.StatusConflict, `{"obstacle":{"title":"sam has no access yet","text":"Ask."}}`}
	_, err := f.runs(f.browser(nil), true, "sign-in")
	stops(t, err, "sam has no access yet")
	f.keptNothing()
	if fmt.Sprint(f.revoked) != "[refresh-1]" {
		t.Errorf("it ended %v", f.revoked)
	}
}

func TestSignInAsksForNothingWhenTheKeychainDoesNotWork(t *testing.T) {
	f := closed(t)
	f.keychain.broken = errors.New("the keychain is locked")
	open := func(string) error { t.Error("it opened a browser"); return nil }
	_, err := f.runs(open, true, "sign-in")
	stops(t, err, "the keychain is locked")
}

func TestABrokenKeychainStopsOnlyWhatNeedsIt(t *testing.T) {
	broken := &fakeKeychain{kept: map[string]string{}, broken: errors.New("the keychain is locked")}
	var out strings.Builder
	one := cliFor(atriumWithStatus(t, http.StatusOK, `{"ports":[]}`), strings.NewReader(""), &out, false)
	one.keychain = broken
	if err := one.run([]string{"status"}); err != nil {
		t.Error(err)
	}
	f := closed(t)
	f.keychain = broken
	_, err := f.runs(nil, false, "status")
	stops(t, err, "the keychain is locked")
}

func TestASecondSignInEndsTheFirstSession(t *testing.T) {
	f := closed(t).signedIn()
	if _, err := f.runs(f.browser(nil), true, "sign-in"); err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(f.revoked) != "[refresh-1]" {
		t.Errorf("it ended %v", f.revoked)
	}
}

func TestAnOldSessionIsRenewedAndKept(t *testing.T) {
	f := closed(t).signedIn()
	for _, wait := range []time.Duration{0, 15 * time.Minute, time.Minute, 15 * time.Minute} {
		f.now = f.now.Add(wait)
		if _, err := f.runs(nil, false, "status"); err != nil {
			t.Fatal(err)
		}
	}
	if f.refreshes != 2 {
		t.Errorf("it renewed %d times, want 2", f.refreshes)
	}
}

func TestASessionThatAtriumRefusesIsRenewedOnceAndTheRequestSentAgain(t *testing.T) {
	f := closed(t).signedIn()
	f.good = "another"
	if _, err := f.runs(nil, false, "status"); err != nil {
		t.Fatal(err)
	}
	if f.refreshes != 1 {
		t.Errorf("it renewed %d times, want 1", f.refreshes)
	}
}

func TestASessionThatEndedIsForgotten(t *testing.T) {
	f := closed(t).signedIn()
	f.good, f.refresh = "", ""
	_, err := f.runs(nil, false, "status")
	stops(t, err, "session has ended", "atrium sign-in")
	f.keptNothing()
}

func TestASessionStaysWhenTheSignInServiceIsAway(t *testing.T) {
	f := closed(t).signedIn()
	before := f.keychain.kept[f.url]
	f.now = f.now.Add(time.Hour)
	one := cliFor(f.url, strings.NewReader(""), io.Discard, false)
	one.keychain, one.now = f.keychain, func() time.Time { return f.now }
	one.client.Transport = awayFrom(f.service)
	err := one.run([]string{"status"})
	stops(t, err, "sign-in service does not answer")
	if !isSilent(err) || f.keychain.kept[f.url] != before {
		t.Errorf("got %v and the session %q", err, f.keychain.kept[f.url])
	}
}

type awayFrom string

func (a awayFrom) RoundTrip(r *http.Request) (*http.Response, error) {
	if strings.HasPrefix(r.URL.String(), string(a)) {
		return nil, errors.New("nobody there")
	}
	return http.DefaultTransport.RoundTrip(r)
}

func TestTwoCommandsAtOnceShareTheRenewedSession(t *testing.T) {
	f := closed(t).signedIn()
	slow := cliFor(f.url, strings.NewReader(""), io.Discard, false)
	slow.keychain, slow.now = f.keychain, func() time.Time { return f.now }
	if err := slow.run([]string{"status"}); err != nil {
		t.Fatal(err)
	}
	f.now = f.now.Add(time.Hour)
	if _, err := f.runs(nil, false, "status"); err != nil {
		t.Fatal(err)
	}
	if err := slow.run([]string{"status"}); err != nil {
		t.Fatal(err)
	}
	if f.refreshes != 1 {
		t.Errorf("it renewed %d times, want 1", f.refreshes)
	}
}

func TestSignOutEndsTheSessionEverywhere(t *testing.T) {
	f := closed(t).signedIn()
	out, err := f.runs(nil, false, "sign-out")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "You are signed out")
	f.keptNothing()
	if fmt.Sprint(f.revoked) != "[refresh-1]" {
		t.Errorf("it ended %v", f.revoked)
	}
	out, err = f.runs(nil, false, "sign-out")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "You are not signed in")
}

func TestSignOutSaysWhenTheServiceDidNotEndTheSession(t *testing.T) {
	f := closed(t).signedIn()
	f.revocation = http.StatusServiceUnavailable
	_, err := f.runs(nil, false, "sign-out")
	stops(t, err, "gone from this computer", "did not say")
	f.keptNothing()
}
