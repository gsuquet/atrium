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
	"os"
	"os/exec"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeKeychain struct {
	lock   sync.Mutex
	mutex  sync.Mutex
	kept   map[string]string
	broken error
	full   bool
}

func (f *fakeKeychain) read(name string) (string, error) {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	return f.kept[name], f.broken
}

func (f *fakeKeychain) write(name, secret string) error {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	if f.full {
		return errNotKept
	}
	f.kept[name] = secret
	return f.broken
}

func (f *fakeKeychain) remove(name string) error {
	f.mutex.Lock()
	defer f.mutex.Unlock()
	delete(f.kept, name)
	return f.broken
}

func (f *fakeKeychain) alone(do func() error) error {
	f.lock.Lock()
	defer f.lock.Unlock()
	return do()
}

type closedAtrium struct {
	*testing.T
	mutex      sync.Mutex
	url        string
	service    string
	keychain   *fakeKeychain
	about      string
	metadataAt string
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
	trusts     http.RoundTripper
	sent       []string
	odd        *reply
	shut       bool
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
	service := httptest.NewTLSServer(http.HandlerFunc(f.signIn))
	site := httptest.NewTLSServer(http.HandlerFunc(f.atrium))
	t.Cleanup(service.Close)
	t.Cleanup(site.Close)
	f.url, f.service, f.trusts = site.URL, service.URL, site.Client().Transport
	f.metadataAt = "/.well-known/oauth-authorization-server"
	f.about = f.url + "/about-sign-in"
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
	if f.shut || f.good == "" || r.Header.Get("Authorization") != "Bearer "+f.good {
		if f.resource != nil {
			w.Header().Set("WWW-Authenticate", `Bearer realm="OAuth", error="invalid_token", resource_metadata="`+f.about+`"`)
		}
		http.Error(w, "<html>", f.closes)
		return
	}
	body, _ := io.ReadAll(r.Body)
	f.sent = append(f.sent, r.Method+" "+r.URL.Path+" "+string(body))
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
	case f.metadataAt:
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
		if f.odd != nil {
			w.WriteHeader(f.odd.code)
			_, _ = io.WriteString(w, f.odd.body)
			return
		}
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
	person := typing("yes")
	one := f.cli(person, person, isPerson)
	one.open = open
	err := one.run(args)
	return person.saw(), err
}

func (f *closedAtrium) cli(in io.Reader, out io.Writer, isPerson bool) *cli {
	one := cliFor(f.url, in, out, isPerson)
	one.keychain, one.signInLimit, one.client.Transport = f.keychain, 300*time.Millisecond, f.trusts
	one.now = func() time.Time { return f.now }
	return one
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
			stops(t, err, "did not work")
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
		"from another place":           func(f *closedAtrium) { f.about = "https://other.example/about" },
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

func TestSignInNeedsAPrivateAddress(t *testing.T) {
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("WWW-Authenticate", `Bearer resource_metadata="http://`+r.Host+`/about"`)
		w.WriteHeader(http.StatusUnauthorized)
	}))
	t.Cleanup(site.Close)
	_, err := atATerminal(site.URL, nil, "sign-in")
	stops(t, err, "https://")
}

func TestSignInAsksFirstWhetherAnAddressIsYours(t *testing.T) {
	f := closed(t)
	for _, typed := range []string{"", "no"} {
		person := typing(typed)
		one := f.cli(person, person, true)
		one.open = func(string) error { t.Error("it opened a browser"); return nil }
		stops(t, one.run([]string{"sign-in"}), "Nothing changed")
		says(t, person.saw(), "no session for "+f.url)
	}
	f.signedIn()
	out, err := f.runs(f.browser(nil), true, "sign-in")
	if err != nil {
		t.Fatal(err)
	}
	saysNot(t, out, "no session for")
}

func TestAnAnswerWithoutTheNameOfTheServiceIsRefusedWhenItPromisesOne(t *testing.T) {
	f := closed(t)
	f.metadata["authorization_response_iss_parameter_supported"] = true
	_, err := f.runs(f.browser(nil), true, "sign-in")
	stops(t, err, "did not work")
	if _, err := f.runs(f.browser(func(back url.Values) { back.Set("iss", f.service) }), true, "sign-in"); err != nil {
		t.Fatal(err)
	}
}

func TestEachChallengeStartsWithALetterOrADigit(t *testing.T) {
	for range 1000 {
		if _, challenge := newChallenge(); strings.ContainsAny(challenge[:1], "-_") {
			t.Fatalf("got %s", challenge)
		}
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
	one := f.cli(strings.NewReader(""), io.Discard, false)
	one.client.Transport = awayFrom{f.service, f.trusts}
	err := one.run([]string{"status"})
	stops(t, err, "sign-in service does not answer")
	if !isSilent(err) || f.keychain.kept[f.url] != before {
		t.Errorf("got %v and the session %q", err, f.keychain.kept[f.url])
	}
}

type awayFrom struct {
	service string
	other   http.RoundTripper
}

func (a awayFrom) RoundTrip(r *http.Request) (*http.Response, error) {
	if strings.HasPrefix(r.URL.String(), a.service) {
		return nil, errors.New("nobody there")
	}
	return a.other.RoundTrip(r)
}

func TestACommandTakesTheSessionThatAnotherOneRenewed(t *testing.T) {
	f := closed(t).signedIn()
	slow := f.cli(strings.NewReader(""), io.Discard, false)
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

func TestAnOddAnswerOfTheServiceEndsNoSession(t *testing.T) {
	for name, odd := range map[string]reply{
		"odd kind":   ok(`{"access_token":"a","token_type":"mac"}`),
		"cut":        ok(`{"access_tok`),
		"empty":      ok(`{}`),
		"a wall":     {http.StatusForbidden, "<html>"},
		"moved":      {http.StatusFound, ""},
		"not there":  {http.StatusNotFound, `{"error":"not_found"}`},
		"too often":  {http.StatusTooManyRequests, `{"error":"invalid_grant"}`},
		"has fallen": {http.StatusBadGateway, `{"error":"invalid_grant"}`},
	} {
		t.Run(name, func(t *testing.T) {
			f := closed(t).signedIn()
			f.now, f.odd = f.now.Add(time.Hour), &odd
			_, err := f.runs(nil, false, "status")
			stops(t, err, "sign-in service")
			saysNot(t, err.Error(), "has ended")
			f.odd = nil
			if _, err := f.runs(nil, false, "status"); err != nil {
				t.Error(err)
			}
		})
	}
}

func TestASessionWithoutARenewalJustEnds(t *testing.T) {
	f := closed(t)
	f.odd = &reply{http.StatusOK, `{"access_token":"access-1","token_type":"Bearer","expires_in":900}`}
	f.good = "access-1"
	f.answers["me"] = ok(`{"name":"sam"}`)
	if _, err := f.runs(f.browser(nil), true, "sign-in"); err != nil {
		t.Fatal(err)
	}
	f.now = f.now.Add(time.Hour)
	_, err := f.runs(nil, false, "status")
	stops(t, err, "session has ended")
	f.keptNothing()
}

func TestARenewalWithoutANewOneKeepsTheOld(t *testing.T) {
	f := closed(t).signedIn()
	f.odd = &reply{http.StatusOK, `{"access_token":"access-1","token_type":"Bearer"}`}
	f.now = f.now.Add(time.Hour)
	for range 2 {
		if _, err := f.runs(nil, false, "status"); err != nil {
			t.Fatal(err)
		}
		f.now = f.now.Add(time.Hour)
	}
	f.odd, f.good = nil, "another"
	if _, err := f.runs(nil, false, "status"); err != nil {
		t.Fatal(err)
	}
}

func TestAWaitingCommandDoesNotGoOnAsSomebodyElse(t *testing.T) {
	f := closed(t).signedIn()
	_, err := f.presses(func() {
		f.answers["me"] = ok(`{"name":"lea"}`)
		if _, err := f.runs(f.browser(nil), true, "sign-in"); err != nil {
			t.Error(err)
		}
	})
	stops(t, err, "Nothing changed", "Somebody else signed in")
}

func TestTheKeychainStaysClosedForAnAddressThatIsNotPrivate(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{"GET status": {{http.StatusUnauthorized, "{}"}}})
	one := cliFor(fake.url, strings.NewReader(""), io.Discard, false)
	one.keychain = &fakeKeychain{kept: map[string]string{fake.url: `{"token":"a"}`}, broken: errors.New("it was read")}
	err := one.run([]string{"status"})
	stops(t, err, "atrium sign-in")
	saysNot(t, err.Error(), "it was read")
}

func TestAnInterruptWaitsUntilTheRenewedSessionIsKept(t *testing.T) {
	if os.Getenv("ATRIUM_TEST_INTERRUPTS") != "" {
		_ = heldBack(func() error {
			self, _ := os.FindProcess(os.Getpid())
			_ = self.Signal(os.Interrupt)
			time.Sleep(50 * time.Millisecond)
			_, _ = os.Stdout.WriteString("it is kept")
			return nil
		})
		_, _ = os.Stdout.WriteString("it went on")
		return
	}
	again := exec.Command(os.Args[0], "-test.run=^"+t.Name()+"$")
	again.Env = append(os.Environ(), "ATRIUM_TEST_INTERRUPTS=1")
	reader, writer, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	_ = reader.Close()
	again.Stderr = writer
	out, err := again.Output()
	_ = writer.Close()
	var ended *exec.ExitError
	if !errors.As(err, &ended) || ended.ExitCode() != interrupted {
		t.Errorf("got %v", err)
	}
	says(t, string(out), "it is kept")
	saysNot(t, string(out), "it went on")
}

func TestManyCommandsAtOnceLoseNoSession(t *testing.T) {
	f := closed(t).signedIn()
	f.now = f.now.Add(time.Hour)
	var all sync.WaitGroup
	for range 20 {
		all.Go(func() {
			if _, err := f.runs(nil, false, "status"); err != nil {
				t.Error(err)
			}
		})
	}
	all.Wait()
	if f.refreshes != 1 {
		t.Errorf("it renewed %d times, want 1", f.refreshes)
	}
}

func TestAWaitingCommandRenewsWithTheNewestSession(t *testing.T) {
	f := closed(t).signedIn()
	waiting := f.cli(strings.NewReader(""), io.Discard, false)
	for range 2 {
		if err := waiting.run([]string{"status"}); err != nil {
			t.Fatal(err)
		}
		f.now = f.now.Add(time.Hour)
		if _, err := f.runs(nil, false, "status"); err != nil {
			t.Fatal(err)
		}
		f.now = f.now.Add(time.Hour)
	}
	if err := waiting.run([]string{"status"}); err != nil {
		t.Fatal(err)
	}
}

func TestAWaitingCommandDoesNotSignInAgainAfterSignOut(t *testing.T) {
	f := closed(t).signedIn()
	waiting := f.cli(strings.NewReader(""), io.Discard, false)
	if err := waiting.run([]string{"status"}); err != nil {
		t.Fatal(err)
	}
	f.revocation = http.StatusServiceUnavailable
	if _, err := f.runs(nil, false, "sign-out"); err == nil {
		t.Error("it did not say that the session stays")
	}
	f.now = f.now.Add(time.Hour)
	stops(t, waiting.run([]string{"status"}), "session has ended")
	f.keptNothing()
}

func TestARenewedSessionThatIsNotKeptIsTold(t *testing.T) {
	f := closed(t).signedIn()
	f.now, f.keychain.full = f.now.Add(time.Hour), true
	_, err := f.runs(nil, false, "status")
	stops(t, err, "did not keep the session", "atrium sign-in")
}

func TestSignInDoesNotHelpWhoIsNotLetIn(t *testing.T) {
	f := closed(t).signedIn()
	f.shut = true
	_, err := f.runs(nil, false, "status")
	stops(t, err, "does not let you in")
	saysNot(t, err.Error(), "atrium sign-in")
}

func TestADamagedSessionCanBeReplacedAndRemoved(t *testing.T) {
	f := closed(t)
	f.keychain.kept[f.url] = "not a session"
	f.signedIn()
	f.keychain.kept[f.url] = "not a session"
	if _, err := f.runs(nil, false, "sign-out"); err != nil {
		t.Fatal(err)
	}
	f.keptNothing()
}

type hesitant struct {
	*person
	meanwhile func()
}

func (h hesitant) Read(into []byte) (int, error) {
	size, err := h.person.Read(into)
	h.meanwhile()
	return size, err
}

func (f *closedAtrium) presses(meanwhile func()) (string, error) {
	f.answers["paths/project/prepare"], f.answers["paths/project/press"] = ok(garden), ok(saved)
	f.answers["changes/7"] = ok(doneGarden)
	person := typing("yes")
	err := f.cli(hesitant{person, meanwhile}, person, true).run([]string{"paths", "project", "name=garden"})
	return person.saw(), err
}

func TestAPressAfterARenewalIsSentWhole(t *testing.T) {
	f := closed(t).signedIn()
	out, err := f.presses(func() {
		f.mutex.Lock()
		defer f.mutex.Unlock()
		f.good = "another"
	})
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "garden is ready")
	press := `POST /api/v1/paths/project/press {"answers":{"name":"garden"},"seen":"what \u003cyou\u003e saw"}`
	if !slices.Contains(f.sent, press) {
		t.Errorf("got %q, want %q", f.sent, press)
	}
}

func TestAPressThatWasNotSentIsNotSaved(t *testing.T) {
	f := closed(t).signedIn()
	_, err := f.presses(func() {
		f.mutex.Lock()
		defer f.mutex.Unlock()
		f.good, f.odd = "another", &reply{http.StatusBadGateway, ""}
	})
	stops(t, err, "Nothing changed", "sign-in service does not answer")
	saysNot(t, err.Error(), "may be saved")
}

func TestAServiceCanHaveAPathOfItsOwn(t *testing.T) {
	f := closed(t)
	f.resource["authorization_servers"], f.metadata["issuer"] = []string{f.service + "/team"}, f.service+"/team"
	f.metadataAt += "/team"
	f.signedIn()
}

func TestASessionIsEndedOnlyThroughAPrivateAddress(t *testing.T) {
	f := closed(t)
	f.metadata["revocation_endpoint"] = "http://other.example/revoke"
	_, err := f.signedIn().runs(nil, false, "sign-out")
	stops(t, err, "did not say")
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
	says(t, out, "shows no session")
}

func TestSignOutSaysWhenTheServiceDidNotEndTheSession(t *testing.T) {
	f := closed(t).signedIn()
	f.revocation = http.StatusServiceUnavailable
	_, err := f.runs(nil, false, "sign-out")
	stops(t, err, "gone from this computer", "did not say")
	f.keptNothing()
}
