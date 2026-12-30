package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

const almostOver = 30 * time.Second

var (
	errSignIn     = errors.New("This Atrium asks you to sign in: atrium sign-in")
	errEnded      = errors.New("Your session has ended. Sign in again: atrium sign-in")
	errNoService  = fmt.Errorf("%w: its sign-in service does not answer", errNoAnswer)
	errNotRevoked = errors.New("The session is gone from this computer, but the sign-in service did not say that it ended. Whoever has a copy of it can use it until it ends by itself")
	errRefused    = errors.New("The sign-in service refuses this")
	isHost        = regexp.MustCompile(`^[a-z0-9.:\[\]-]+$`)
)

type session struct {
	Client  string    `json:"client"`
	TokenAt string    `json:"tokenAt"`
	EndAt   string    `json:"endAt"`
	Pass    string    `json:"pass"`
	Renewal string    `json:"renewal"`
	Until   time.Time `json:"until"`
}

type given struct {
	Pass    string `json:"access_token"`
	Renewal string `json:"refresh_token"`
	Kind    string `json:"token_type"`
	Seconds int    `json:"expires_in"`
}

func isOwnComputer(at *url.URL) bool {
	host := at.Hostname()
	return host == "localhost" || net.ParseIP(host).IsLoopback()
}

func isLocked(at *url.URL) bool {
	return at.Scheme == "https" || at.Scheme == "http" && isOwnComputer(at)
}

func addressIn(text string) (*url.URL, error) {
	at, err := url.Parse(text)
	if err != nil || at.User != nil || at.Scheme != "http" && at.Scheme != "https" || !isHost.MatchString(strings.ToLower(at.Host)) {
		return nil, errAddress
	}
	return at, nil
}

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
	if !a.isRead {
		a.session, a.locked = a.readSession(place)
		a.isRead = true
	}
	if a.session != nil && a.isOver(a.session) {
		return a.renew(place)
	}
	return nil
}

func (a *api) renew(place string) error {
	old := a.session
	if a.takesNewer(place, old) {
		return nil
	}
	found, err := a.tokens(old.TokenAt, url.Values{
		"grant_type": {"refresh_token"}, "refresh_token": {old.Renewal}, "client_id": {old.Client},
	})
	if errors.Is(err, errRefused) {
		if a.takesNewer(place, old) {
			return nil
		}
		a.session = nil
		return errors.Join(errEnded, a.keychain.remove(place))
	}
	if err != nil {
		return err
	}
	a.session = old.with(found, a.now())
	return a.keep(place, a.session)
}

func (a *api) takesNewer(place string, old *session) bool {
	kept, err := a.readSession(place)
	if err != nil || kept == nil || kept.Pass == old.Pass || a.isOver(kept) {
		return false
	}
	a.session = kept
	return true
}

func (s session) with(found *given, now time.Time) *session {
	s.Pass = found.Pass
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
	if found.Pass == "" || !strings.EqualFold(found.Kind, "bearer") {
		return nil, errRefused
	}
	return &found, nil
}

func (a *api) revoke(one *session) error {
	if one.EndAt == "" {
		return errNotRevoked
	}
	form := url.Values{"token": {one.Renewal}, "token_type_hint": {"refresh_token"}, "client_id": {one.Client}}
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
		return errRefused
	}
	if found == nil {
		return nil
	}
	if json.NewDecoder(io.LimitReader(response.Body, largestAnswer)).Decode(found) != nil {
		return errRefused
	}
	return nil
}

func (c *cli) signOut() error {
	place, err := c.place()
	if err != nil {
		return err
	}
	kept, err := c.readSession(place)
	if err != nil {
		return err
	}
	if err := c.keychain.remove(place); err != nil {
		return err
	}
	if kept == nil {
		c.line("You are not signed in to %s.", place)
		return nil
	}
	if err := c.revoke(kept); err != nil {
		return err
	}
	c.line("You are signed out of %s.", place)
	return nil
}
