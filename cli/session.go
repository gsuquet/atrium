package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"regexp"
	"strings"
	"syscall"
	"time"
)

const (
	almostOver  = 30 * time.Second
	interrupted = 130
)

var (
	errSignIn     = errors.New("This Atrium asks you to sign in: atrium sign-in")
	errEnded      = errors.New("Your session has ended. Sign in again: atrium sign-in")
	errNoService  = fmt.Errorf("%w: its sign-in service does not answer", errNoAnswer)
	errNotRevoked = errors.New("The sign-in service did not say that the session ended. A copy of it works until it ends by itself")
	errRefused    = errors.New("The sign-in service gave no session. Try again: atrium sign-in")
	errOver       = fmt.Errorf("%w (the one before is over)", errRefused)
	errOther      = errors.New("Somebody else signed in to this Atrium on this computer in the meantime. Look again")
	errNotLetIn   = errors.New("You are signed in, but this Atrium does not let you in. Ask the people who run it")
	isHost        = regexp.MustCompile(`^[a-z0-9.:\[\]-]+$`)
)

type notSent struct{ error }

func (n notSent) Unwrap() error { return n.error }

type session struct {
	Name    string    `json:"name"`
	Client  string    `json:"client"`
	TokenAt string    `json:"tokenAt"`
	EndAt   string    `json:"endAt"`
	Token   string    `json:"token"`
	Renewal string    `json:"renewal"`
	Until   time.Time `json:"until"`
}

type given struct {
	Token   string `json:"access_token"`
	Renewal string `json:"refresh_token"`
	Kind    string `json:"token_type"`
	Seconds int    `json:"expires_in"`
}

func addressIn(text string) (*url.URL, error) {
	at, err := url.Parse(text)
	if err != nil || at.User != nil || at.Scheme != "http" && at.Scheme != "https" || !isHost.MatchString(strings.ToLower(at.Host)) {
		return nil, errAddress
	}
	return at, nil
}

func isPrivate(place string) bool { return strings.HasPrefix(place, "https://") }

func placeOf(at *url.URL) string { return at.Scheme + "://" + strings.ToLower(at.Host) }

func (a *api) place() (string, error) {
	at, err := addressIn(a.url)
	if err != nil {
		return "", err
	}
	return placeOf(at), nil
}

func (a *api) readSession(place string) (*session, error) {
	kept, err := a.keychain.read(place)
	if err != nil || kept == "" {
		return nil, err
	}
	var found session
	if json.Unmarshal([]byte(kept), &found) != nil {
		return nil, nil
	}
	return &found, nil
}

func (a *api) keep(place string, one *session) error {
	kept, err := json.Marshal(one)
	if err != nil {
		return err
	}
	return a.keychain.write(place, string(kept))
}

func (a *api) isOver(one *session) bool {
	return !one.Until.IsZero() && !a.now().Before(one.Until.Add(-almostOver))
}

func (a *api) signedIn(place string) error {
	if !a.sessionIsRead && isPrivate(place) {
		a.session, a.keychainFault = a.readSession(place)
		a.sessionIsRead = true
	}
	if a.session != nil && a.isOver(a.session) {
		return a.renew(place)
	}
	return nil
}

func (a *api) renew(place string) error {
	if err := a.keychain.alone(func() error { return a.renewAlone(place) }); err != nil {
		return notSent{err}
	}
	return nil
}

func (a *api) renewAlone(place string) error {
	old := a.session
	kept, err := a.readSession(place)
	if err != nil {
		return err
	}
	if kept != nil && kept.Name != old.Name {
		return errOther
	}
	a.session = kept
	if kept == nil {
		return errEnded
	}
	if kept.Token != old.Token && !a.isOver(kept) {
		return nil
	}
	return heldBack(func() error { return a.replaceTokens(place, kept) })
}

func heldBack(do func() error) error {
	broken := make(chan os.Signal, 1)
	signal.Notify(broken, syscall.SIGPIPE)
	defer signal.Stop(broken)
	came, done, isInterrupted := make(chan os.Signal, 1), make(chan struct{}), make(chan bool)
	for _, one := range []os.Signal{os.Interrupt, syscall.SIGTERM, syscall.SIGHUP} {
		if !signal.Ignored(one) {
			signal.Notify(came, one)
		}
	}
	go func() {
		select {
		case <-came:
			_, _ = os.Stderr.WriteString("One moment, your session is changing\n")
			isInterrupted <- true
		case <-done:
			isInterrupted <- len(came) > 0
		}
	}()
	err := do()
	signal.Stop(came)
	close(done)
	if <-isInterrupted {
		if err != nil {
			(&screen{out: os.Stderr}).lines(err.Error())
		}
		os.Exit(interrupted)
	}
	return err
}

func (a *api) replaceTokens(place string, kept *session) error {
	if kept.Renewal == "" {
		return a.forget(place)
	}
	found, err := a.tokens(kept.TokenAt, url.Values{
		"grant_type": {"refresh_token"}, "refresh_token": {kept.Renewal}, "client_id": {kept.Client},
	})
	if errors.Is(err, errOver) {
		return a.forget(place)
	}
	if err != nil {
		return err
	}
	a.session = kept.with(found, a.now())
	if err := a.keep(place, a.session); err != nil {
		return fmt.Errorf("%w\n%w", err, errEnded)
	}
	return nil
}

func (a *api) forget(place string) error {
	a.session = nil
	return errors.Join(errEnded, a.keychain.remove(place))
}

func (s session) with(found *given, now time.Time) *session {
	s.Token = found.Token
	if found.Renewal != "" {
		s.Renewal = found.Renewal
	}
	s.Until = time.Time{}
	if found.Seconds > 0 {
		s.Until = now.Add(time.Duration(found.Seconds) * time.Second)
	}
	return &s
}

func (a *api) tokens(address string, form url.Values) (*given, error) {
	var found given
	if err := a.askService(http.MethodPost, address, "application/x-www-form-urlencoded", form.Encode(), &found); err != nil {
		return nil, err
	}
	if found.Token == "" || !strings.EqualFold(found.Kind, "bearer") {
		return nil, errRefused
	}
	return &found, nil
}

func (a *api) revoke(one *session) error {
	if one.EndAt == "" {
		return errNotRevoked
	}
	form := url.Values{"token": {one.Renewal}, "token_type_hint": {"refresh_token"}, "client_id": {one.Client}}
	if one.Renewal == "" {
		form.Set("token", one.Token)
		form.Set("token_type_hint", "access_token")
	}
	if err := a.askService(http.MethodPost, one.EndAt, "application/x-www-form-urlencoded", form.Encode(), nil); err != nil {
		return errNotRevoked
	}
	return nil
}

func (a *api) askService(method, address, kind, body string, found any) error {
	patience, stop := context.WithTimeout(context.Background(), a.readLimit)
	defer stop()
	request, err := http.NewRequestWithContext(patience, method, address, strings.NewReader(body))
	if err != nil {
		return errRefused
	}
	request.Header.Set("Accept", "application/json")
	if kind != "" {
		request.Header.Set("Content-Type", kind)
	}
	response, err := a.client.Do(request)
	if err != nil {
		return errNoService
	}
	defer func() { _ = response.Body.Close() }()
	code := response.StatusCode
	if code >= 500 || code == http.StatusTooManyRequests || code == http.StatusRequestTimeout {
		return errNoService
	}
	if code != http.StatusOK && code != http.StatusCreated {
		return whyRefused(response)
	}
	if found == nil {
		return nil
	}
	if json.NewDecoder(io.LimitReader(response.Body, largestAnswer)).Decode(found) != nil {
		return errRefused
	}
	return nil
}

func whyRefused(response *http.Response) error {
	var refusal struct {
		Error string `json:"error"`
	}
	isOver := json.NewDecoder(io.LimitReader(response.Body, largestAnswer)).Decode(&refusal) == nil &&
		(refusal.Error == "invalid_grant" || refusal.Error == "invalid_client")
	if isOver {
		return errOver
	}
	return errRefused
}

func (c *cli) signOut() error {
	place, err := c.place()
	if err != nil {
		return err
	}
	return c.keychain.alone(func() error {
		kept, err := c.readSession(place)
		if err != nil {
			return err
		}
		return heldBack(func() error { return c.endSession(place, kept) })
	})
}

func (c *cli) endSession(place string, kept *session) error {
	if err := c.keychain.remove(place); err != nil {
		return err
	}
	if kept == nil {
		c.line("The keychain shows no session for %s", place)
		return nil
	}
	if err := c.revoke(kept); err != nil {
		return fmt.Errorf("The session is gone from this computer. %w", err)
	}
	c.line("You are signed out of %s", place)
	return nil
}
