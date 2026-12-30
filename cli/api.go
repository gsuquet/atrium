package main

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"runtime"
	"strings"
	"time"
)

const (
	longestRead   = 15 * time.Second
	longestPress  = 60 * time.Second
	largestAnswer = 1 << 20
)

type api struct {
	client        *http.Client
	url           string
	readLimit     time.Duration
	keychain      keychain
	session       *session
	sessionIsRead bool
	keychainFault error
	now           func() time.Time
}

type words struct {
	texts  []string
	isList bool
}

type answers map[string]words

type way struct {
	Text    string  `json:"text"`
	Path    string  `json:"path"`
	Answers answers `json:"answers"`
}

type obstacle struct {
	Title  string `json:"title"`
	Text   string `json:"text"`
	Detail string `json:"detail"`
	Way    *way   `json:"way"`
	Silent bool   `json:"silent"`
}

type portStatus struct {
	Port  string `json:"port"`
	Tool  string `json:"tool"`
	Works bool   `json:"works"`
}

type pathAnswer struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	Gives    string    `json:"gives"`
	Obstacle *obstacle `json:"obstacle"`
}

type undo struct {
	Never string `json:"never"`
	way
}

type row struct {
	Name  string `json:"name"`
	Value string `json:"value"`
}

type choice struct {
	Value string `json:"value"`
	Text  string `json:"text"`
	Hint  string `json:"hint"`
	Why   string `json:"why"`
	Cost  string `json:"cost"`
	Link  string `json:"link"`
}

type question struct {
	Key     string   `json:"key"`
	Label   string   `json:"label"`
	Hint    string   `json:"hint"`
	Choices []choice `json:"choices"`
	Refused []choice `json:"refused"`
	Several bool     `json:"several"`
	Value   words    `json:"value"`
	Given   bool     `json:"given"`
	Fault   string   `json:"fault"`
}

type check struct {
	State string `json:"state"`
	Text  string `json:"text"`
}

type shown struct {
	Summary  string   `json:"summary"`
	Changes  []row    `json:"changes"`
	Checks   []check  `json:"checks"`
	Warnings []string `json:"warnings"`
	ToType   string   `json:"toType"`
	Undo     undo     `json:"undo"`
}

type preparation struct {
	Name      string     `json:"name"`
	State     string     `json:"state"`
	Questions []question `json:"questions"`
	Obstacle  *obstacle  `json:"obstacle"`
	Shown     *shown     `json:"shown"`
	Seen      string     `json:"seen"`
}

type pressing struct {
	Answers answers `json:"answers"`
	Seen    string  `json:"seen,omitempty"`
	Typed   string  `json:"typed,omitempty"`
}

type pressAnswer struct {
	Outcome     string       `json:"outcome"`
	Run         string       `json:"run"`
	Obstacle    *obstacle    `json:"obstacle"`
	Preparation *preparation `json:"preparation"`
}

type step struct {
	Text  string `json:"text"`
	State string `json:"state"`
}

type change struct {
	ID       string    `json:"id"`
	Summary  string    `json:"summary"`
	By       string    `json:"by"`
	At       time.Time `json:"at"`
	State    string    `json:"state"`
	Steps    []step    `json:"steps"`
	NoReport bool      `json:"noReport"`
	Done     struct {
		Title string `json:"title"`
		Rows  []row  `json:"rows"`
	} `json:"done"`
	Moves struct {
		From string `json:"from"`
	} `json:"moves"`
	Stopped struct {
		By        string `json:"by"`
		Why       string `json:"why"`
		Stays     string `json:"stays"`
		StillRuns bool   `json:"stillRuns"`
	} `json:"stopped"`
	Undo  *undo `json:"undo"`
	Again *way  `json:"again"`
}

func (w words) MarshalJSON() ([]byte, error) {
	if !w.isList {
		return json.Marshal(w.String())
	}
	return json.Marshal(append([]string{}, w.texts...))
}

func (w *words) UnmarshalJSON(data []byte) error {
	var text string
	if json.Unmarshal(data, &text) == nil {
		*w = single(text)
		return nil
	}
	w.isList = true
	return json.Unmarshal(data, &w.texts)
}

func (w words) String() string { return strings.Join(w.texts, ",") }

func single(text string) words { return words{texts: []string{text}} }

func several(text string) words {
	found := words{isList: true}
	for item := range strings.SplitSeq(text, ",") {
		if item = strings.TrimSpace(item); item != "" {
			found.texts = append(found.texts, item)
		}
	}
	return found
}

var (
	errNoAnswer      = errors.New("Atrium does not answer")
	errNotUnderstood = fmt.Errorf("%w in a way that the CLI understands", errNoAnswer)
	errAddress       = errors.New("ATRIUM_URL has to be an address such as https://atrium.example.com, with no name or password in it")
)

type notThere struct{ text string }

func (n notThere) Error() string { return n.text }

func (o *obstacle) Error() string {
	lines := []string{clean(o.Title), clean(o.Text)}
	if o.Detail != "" {
		lines = append(lines, clean(o.Detail))
	}
	if o.Way != nil {
		lines = append(lines, o.Way.suggestion())
	}
	return strings.Join(lines, "\n")
}

func isSilent(err error) bool {
	var found *obstacle
	return errors.Is(err, errNoAnswer) || errors.As(err, &found) && found.Silent
}

func newAPI(address string) api {
	return api{
		url:       strings.TrimRight(address, "/"),
		readLimit: longestRead,
		keychain:  keychainOf(runtime.GOOS),
		now:       time.Now,
		client: &http.Client{
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
}

func (a *api) get(address string, found any) error {
	return a.ask(http.MethodGet, address, nil, a.readLimit, found)
}

func (a *api) post(address string, sent, found any) error {
	body, err := json.Marshal(sent)
	if err != nil {
		return err
	}
	return a.ask(http.MethodPost, address, body, longestPress, found)
}

func (a *api) ask(method, address string, body []byte, limit time.Duration, found any) error {
	place, err := a.place()
	if err != nil {
		return err
	}
	if err := a.signedIn(place); err != nil {
		return err
	}
	if a.session == nil {
		err := a.once("", method, address, body, limit, found)
		if errors.Is(err, errSignIn) {
			return notSent{cmp.Or(a.keychainFault, errSignIn)}
		}
		return err
	}
	err = a.once(a.session.Token, method, address, body, limit, found)
	if !errors.Is(err, errSignIn) {
		return err
	}
	if err := a.renew(place); err != nil {
		return err
	}
	err = a.once(a.session.Token, method, address, body, limit, found)
	if errors.Is(err, errSignIn) {
		return notSent{errNotLetIn}
	}
	return err
}

func (a *api) once(token, method, address string, body []byte, limit time.Duration, found any) error {
	response, stop, err := a.send(token, method, address, body, limit)
	if err != nil {
		return err
	}
	defer stop()
	return a.read(response, found)
}

func (a *api) send(token, method, address string, body []byte, limit time.Duration) (*http.Response, func(), error) {
	patience, stop := context.WithTimeout(context.Background(), limit)
	request, err := http.NewRequestWithContext(patience, method, a.url+"/api/v1/"+address, bytes.NewReader(body))
	if err != nil {
		stop()
		return nil, nil, err
	}
	request.Header.Set("Accept", "application/json")
	request.Header.Set("X-Requested-With", "XMLHttpRequest")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	if method == http.MethodPost {
		request.Header.Set("Content-Type", "application/json")
	}
	response, err := a.client.Do(request)
	if err != nil {
		stop()
		return nil, nil, fmt.Errorf("%w: %w", errNoAnswer, err)
	}
	return response, func() { _ = response.Body.Close(); stop() }, nil
}

func (a *api) read(response *http.Response, found any) error {
	code := response.StatusCode
	kind, _, _ := mime.ParseMediaType(response.Header.Get("Content-Type"))
	isJSON := kind == "application/json"
	if code == http.StatusUnauthorized || code == http.StatusForbidden && !isJSON || code >= 300 && code < 400 {
		return errSignIn
	}
	if !isJSON && code < 500 {
		return fmt.Errorf("%w: what %s sends does not come from Atrium", errNoAnswer, a.url)
	}
	body := json.NewDecoder(io.LimitReader(response.Body, largestAnswer))
	if code == http.StatusOK {
		if err := body.Decode(found); err != nil {
			return errNotUnderstood
		}
		return nil
	}
	var refusal struct {
		Obstacle *obstacle `json:"obstacle"`
		Error    string    `json:"error"`
	}
	_ = body.Decode(&refusal)
	switch {
	case refusal.Obstacle != nil:
		return refusal.Obstacle
	case code == http.StatusNotFound:
		return notThere{clean(refusal.Error)}
	case code < 400, code == http.StatusRequestTimeout, code >= 500:
		return fmt.Errorf("%w (%s)", errNoAnswer, response.Status)
	default:
		return fmt.Errorf("Atrium refuses this: %s (%s)", clean(refusal.Error), response.Status)
	}
}
