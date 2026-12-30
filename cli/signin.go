package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os/exec"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"time"
)

const longestSignIn = 5 * time.Minute

var (
	errByAPerson    = errors.New("Only you can sign in. Run this yourself, in a terminal: atrium sign-in")
	errNotPrivate   = errors.New("The CLI signs in only to an address that starts with https://")
	errNoTerminal   = errors.New("This Atrium does not let a terminal sign in. The people who run it can allow it, as in “How to let Atrium write alone”")
	errNotSignedIn  = errors.New("This sign-in did not work")
	metadataAddress = regexp.MustCompile(`(?i)\bresource_metadata="([^"]+)"`)
	isAlphanumeric  = regexp.MustCompile(`^[A-Za-z0-9]`)
)

type service struct {
	resource string
	Issuer   string   `json:"issuer"`
	Page     string   `json:"authorization_endpoint"`
	TokenAt  string   `json:"token_endpoint"`
	EndAt    string   `json:"revocation_endpoint"`
	Register string   `json:"registration_endpoint"`
	Methods  []string `json:"code_challenge_methods_supported"`
	NamesIt  bool     `json:"authorization_response_iss_parameter_supported"`
}

func openInBrowser(address string) error {
	program := []string{"xdg-open"}
	switch runtime.GOOS {
	case "darwin":
		program = []string{"/usr/bin/open"}
	case "windows":
		program = []string{"rundll32", "url.dll,FileProtocolHandler"}
	}
	browser := exec.Command(program[0], append(program[1:], address)...)
	leaveAlone(browser)
	if err := browser.Start(); err != nil {
		return err
	}
	go func() { _ = browser.Wait() }()
	return nil
}

func (c *cli) signIn() error {
	if !c.isPerson {
		return errByAPerson
	}
	place, err := c.place()
	if err != nil {
		return err
	}
	about, err := c.asksToSignIn()
	if errors.Is(err, errNoTerminal) && !isPrivate(place) {
		return errNotPrivate
	}
	if err != nil {
		return err
	}
	if about == "" {
		c.line("This Atrium asks nobody to sign in: %s", place)
		return nil
	}
	if !isPrivate(place) {
		return errNotPrivate
	}
	var before *session
	err = c.keychain.alone(func() (err error) {
		before, err = c.readSession(place)
		return err
	})
	if err != nil {
		return err
	}
	if before == nil && !c.isYours(place) {
		return errNothingChanged
	}
	found, err := c.serviceOf(place, about)
	if err != nil {
		return err
	}
	one, err := c.confirmed(found)
	if err != nil {
		return err
	}
	return heldBack(func() error { return c.takeUp(place, one) })
}

func (c *cli) takeUp(place string, one *session) (err error) {
	var before *session
	if one.Name, err = c.nameWith(one); err == nil {
		before, err = c.replace(place, one)
	}
	if err != nil {
		return errors.Join(err, c.revoke(one))
	}
	c.line("You are signed in as %s, to %s", one.Name, place)
	if before != nil && c.revoke(before) != nil {
		c.line("The sign-in service did not say that your session before this one ended")
	}
	return nil
}

func (c *cli) isYours(place string) bool {
	c.listen()
	c.forgetWhatWasTyped()
	typed, err := c.hear("This computer has no session for " + place + ". Type yes if it is your Atrium, or nothing to stop: ")
	return err == nil && typed == "yes"
}

func (c *cli) replace(place string, one *session) (*session, error) {
	var before *session
	err := c.keychain.alone(func() (err error) {
		if before, err = c.readSession(place); err != nil {
			return err
		}
		return c.keep(place, one)
	})
	return before, err
}

func (c *cli) nameWith(one *session) (string, error) {
	var me struct {
		Name string `json:"name"`
	}
	err := c.once(one.Token, http.MethodGet, "me", nil, c.readLimit, &me)
	if errors.Is(err, errSignIn) {
		return "", errNotLetIn
	}
	return me.Name, err
}

func (c *cli) asksToSignIn() (string, error) {
	response, stop, err := c.send("", http.MethodGet, "me", nil, c.readLimit)
	if err != nil {
		return "", err
	}
	defer stop()
	if response.StatusCode != http.StatusOK {
		challenge := strings.Join(response.Header.Values("WWW-Authenticate"), ", ")
		if found := metadataAddress.FindStringSubmatch(challenge); found != nil {
			return found[1], nil
		}
	}
	err = c.read(response, &struct{}{})
	if errors.Is(err, errSignIn) {
		return "", errNoTerminal
	}
	return "", err
}

func isAt(address, place string) bool {
	at, err := addressIn(address)
	return err == nil && placeOf(at) == place
}

func trusted(address string) (*url.URL, error) {
	at, err := addressIn(address)
	if err != nil || !isPrivate(placeOf(at)) {
		return nil, errNoTerminal
	}
	return at, nil
}

func (c *cli) serviceOf(place, about string) (*service, error) {
	var resource struct {
		Resource string   `json:"resource"`
		Services []string `json:"authorization_servers"`
	}
	if !isAt(about, place) {
		return nil, errNoTerminal
	}
	if err := c.learn(about, &resource); err != nil {
		return nil, err
	}
	if !isAt(resource.Resource, place) || len(resource.Services) == 0 {
		return nil, errNoTerminal
	}
	issuer, err := trusted(strings.TrimRight(resource.Services[0], "/"))
	if err != nil {
		return nil, err
	}
	found := service{resource: resource.Resource}
	if err := c.learn(placeOf(issuer)+"/.well-known/oauth-authorization-server"+issuer.EscapedPath(), &found); err != nil {
		return nil, err
	}
	for _, address := range []string{found.Page, found.TokenAt, found.Register} {
		if _, err := trusted(address); err != nil {
			return nil, err
		}
	}
	if !slices.Contains(found.Methods, "S256") || strings.TrimRight(found.Issuer, "/") != issuer.String() {
		return nil, errNoTerminal
	}
	if _, err := trusted(found.EndAt); err != nil {
		found.EndAt = ""
	}
	return &found, nil
}

func (c *cli) learn(address string, found any) error {
	err := c.askService(http.MethodGet, address, "", "", found)
	if errors.Is(err, errRefused) {
		return errNoTerminal
	}
	return err
}

func (c *cli) confirmed(from *service) (*session, error) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, fmt.Errorf("%w: the CLI cannot listen for the answer of your browser", errNotSignedIn)
	}
	defer func() { _ = listener.Close() }()
	back := "http://" + listener.Addr().String() + "/"
	client, err := c.register(from, back)
	if err != nil {
		return nil, err
	}
	state := rand.Text()
	secret, challenge := newChallenge()
	page, err := trusted(from.Page)
	if err != nil {
		return nil, err
	}
	asked := page.Query()
	for key, value := range map[string]string{
		"response_type": "code", "client_id": client, "redirect_uri": back, "resource": from.resource,
		"state": state, "code_challenge": challenge, "code_challenge_method": "S256",
	} {
		asked.Set(key, value)
	}
	page.RawQuery, page.Fragment = asked.Encode(), ""

	c.line("Confirm in your browser. If it does not open, open this yourself, on this computer:")
	c.write(printable(page.String()) + "\n")
	answered := listenFor(answer{state: state, issuer: from.Issuer, namesIt: from.NamesIt}, listener)
	defer answered.stop()
	_ = c.open(page.String())
	code, err := answered.within(c.signInLimit)
	if err != nil {
		return nil, err
	}
	found, err := c.tokens(from.TokenAt, url.Values{
		"grant_type": {"authorization_code"}, "code": {code}, "client_id": {client},
		"redirect_uri": {back}, "code_verifier": {secret},
	})
	if errors.Is(err, errOver) {
		err = errRefused
	}
	if err != nil {
		return nil, fmt.Errorf("%w. %w", errNotSignedIn, err)
	}
	return session{Client: client, TokenAt: from.TokenAt, EndAt: from.EndAt}.with(found, c.now()), nil
}

func newChallenge() (string, string) {
	for {
		secret := rand.Text() + rand.Text()
		sum := sha256.Sum256([]byte(secret))
		challenge := base64.RawURLEncoding.EncodeToString(sum[:])
		if isAlphanumeric.MatchString(challenge) {
			return secret, challenge
		}
	}
}

func (c *cli) register(from *service, back string) (string, error) {
	body, err := json.Marshal(map[string]any{
		"client_name": "Atrium CLI", "redirect_uris": []string{back}, "resource": from.resource,
		"token_endpoint_auth_method": "none", "response_types": []string{"code"},
		"grant_types": []string{"authorization_code", "refresh_token"},
	})
	if err != nil {
		return "", err
	}
	var found struct {
		Client string `json:"client_id"`
	}
	err = c.askService(http.MethodPost, from.Register, "application/json", string(body), &found)
	if errors.Is(err, errRefused) || err == nil && found.Client == "" {
		return "", errNoTerminal
	}
	return found.Client, err
}

type answer struct {
	state, issuer string
	namesIt       bool
}

func (a answer) isIn(r *http.Request, host string) bool {
	said := r.URL.Query()
	isSame := subtle.ConstantTimeCompare([]byte(said.Get("state")), []byte(a.state)) == 1
	return r.Method == http.MethodGet && r.Host == host && r.URL.Path == "/" && isSame
}

func (a answer) comesFromTheService(said url.Values) bool {
	return !a.namesIt && !said.Has("iss") || said.Get("iss") == a.issuer
}

type waiting struct {
	wanted answer
	came   chan url.Values
	stop   func()
}

func listenFor(wanted answer, listener net.Listener) waiting {
	came := make(chan url.Values, 1)
	server := &http.Server{ReadHeaderTimeout: 5 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if !wanted.isIn(r, listener.Addr().String()) {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		select {
		case came <- r.URL.Query():
		default:
		}
		_, _ = w.Write([]byte("Go back to your terminal. You can close this page.\n"))
	})}
	go func() { _ = server.Serve(listener) }()
	return waiting{wanted: wanted, came: came, stop: func() {
		patience, stop := context.WithTimeout(context.Background(), time.Second)
		defer stop()
		_ = server.Shutdown(patience)
	}}
}

func (w waiting) within(limit time.Duration) (string, error) {
	select {
	case said := <-w.came:
		if !w.wanted.comesFromTheService(said) {
			return "", fmt.Errorf("%w. The answer comes from another sign-in service", errNotSignedIn)
		}
		if code := said.Get("code"); code != "" {
			return code, nil
		}
		return "", fmt.Errorf("%w. The sign-in service says: %s", errNotSignedIn, clean(said.Get("error")))
	case <-time.After(limit):
		return "", fmt.Errorf("%w. Nobody confirmed in time", errNotSignedIn)
	}
}
