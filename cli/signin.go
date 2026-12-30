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
	errNoLock       = errors.New("The CLI signs in only to an address that starts with https://")
	errNoTerminal   = errors.New("This Atrium does not let a terminal sign in. The people who run it can allow it, as in “How to let Atrium write alone”")
	errNotSignedIn  = errors.New("You are not signed in")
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
	at, err := addressIn(c.url)
	if err != nil {
		return err
	}
	if !isLocked(at) {
		return errNoLock
	}
	place := placeOf(at)
	about, err := c.asksToSignIn()
	if err != nil {
		return err
	}
	if about == nil {
		c.line("This Atrium asks nobody to sign in: %s", place)
		return nil
	}
	before, err := c.readSession(place)
	if err != nil {
		return err
	}
	found, err := c.serviceOf(at, *about)
	if err != nil {
		return err
	}
	one, err := c.confirmed(found)
	if err != nil {
		return err
	}
	name, err := c.nameWith(one)
	if err == nil {
		err = c.keep(place, one)
	}
	if err != nil {
		_ = c.revoke(one)
		return err
	}
	if before != nil {
		_ = c.revoke(before)
	}
	c.line("You are signed in as %s, to %s", name, place)
	return nil
}

func (c *cli) nameWith(one *session) (string, error) {
	var me struct {
		Name string `json:"name"`
	}
	err := c.once(one.Pass, http.MethodGet, "me", nil, c.readLimit, &me)
	return me.Name, err
}

func (c *cli) asksToSignIn() (*string, error) {
	response, stop, err := c.send("", http.MethodGet, "me", nil, c.readLimit)
	if err != nil {
		return nil, err
	}
	defer stop()
	if response.StatusCode != http.StatusOK {
		challenge := strings.Join(response.Header.Values("WWW-Authenticate"), ", ")
		if found := metadataAddress.FindStringSubmatch(challenge); found != nil {
			return &found[1], nil
		}
	}
	err = c.read(response, &struct{}{})
	if errors.Is(err, errSignIn) {
		return nil, errNoTerminal
	}
	return nil, err
}

func (c *cli) serviceOf(atrium *url.URL, about string) (*service, error) {
	isTrusted := func(text string) (*url.URL, bool) {
		at, err := addressIn(text)
		return at, err == nil && isLocked(at) && (!isOwnComputer(at) || isOwnComputer(atrium))
	}
	var resource struct {
		Resource string   `json:"resource"`
		Services []string `json:"authorization_servers"`
	}
	at, isGood := isTrusted(about)
	if !isGood || placeOf(at) != placeOf(atrium) {
		return nil, errNoTerminal
	}
	if err := c.learn(about, &resource); err != nil {
		return nil, err
	}
	if at, err := addressIn(resource.Resource); err != nil || placeOf(at) != placeOf(atrium) || len(resource.Services) == 0 {
		return nil, errNoTerminal
	}
	issuer := strings.TrimRight(resource.Services[0], "/")
	at, isGood = isTrusted(issuer)
	if !isGood {
		return nil, errNoTerminal
	}
	found := service{resource: resource.Resource}
	if err := c.learn(placeOf(at)+"/.well-known/oauth-authorization-server"+at.EscapedPath(), &found); err != nil {
		return nil, err
	}
	for _, address := range []string{found.Page, found.TokenAt, found.Register} {
		if _, isGood := isTrusted(address); !isGood {
			return nil, errNoTerminal
		}
	}
	if _, isGood := isTrusted(found.EndAt); !isGood {
		found.EndAt = ""
	}
	if strings.TrimRight(found.Issuer, "/") != issuer || !slices.Contains(found.Methods, "S256") {
		return nil, errNoTerminal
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
	state, secret, challenge := rand.Text(), "", ""
	for !isAlphanumeric.MatchString(challenge) {
		secret = rand.Text() + rand.Text()
		sum := sha256.Sum256([]byte(secret))
		challenge = base64.RawURLEncoding.EncodeToString(sum[:])
	}
	page, err := url.Parse(from.Page)
	if err != nil {
		return nil, errNoTerminal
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
	answered := listenFor(answer{state: state, issuer: from.Issuer}, listener)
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
	if err != nil {
		return nil, fmt.Errorf("%w. %w", errNotSignedIn, err)
	}
	return session{Client: client, TokenAt: from.TokenAt, EndAt: from.EndAt}.with(found, c.now()), nil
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

type answer struct{ state, issuer string }

func (a answer) isIn(r *http.Request, host string) bool {
	said := r.URL.Query()
	isSame := subtle.ConstantTimeCompare([]byte(said.Get("state")), []byte(a.state)) == 1
	return r.Method == http.MethodGet && r.Host == host && r.URL.Path == "/" && isSame &&
		(!said.Has("iss") || said.Get("iss") == a.issuer)
}

type waiting struct {
	came chan url.Values
	stop func()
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
	return waiting{came: came, stop: func() {
		patience, stop := context.WithTimeout(context.Background(), time.Second)
		defer stop()
		_ = server.Shutdown(patience)
	}}
}

func (w waiting) within(limit time.Duration) (string, error) {
	select {
	case said := <-w.came:
		if code := said.Get("code"); code != "" {
			return code, nil
		}
		return "", fmt.Errorf("%w. The sign-in service says: %s", errNotSignedIn, clean(said.Get("error")))
	case <-time.After(limit):
		return "", fmt.Errorf("%w. Nobody confirmed in time", errNotSignedIn)
	}
}
