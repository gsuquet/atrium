package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"time"
)

const (
	longestWait    = time.Minute
	keptAs         = "atrium"
	longestMacLine = 4096
	nothingOnMac   = 44
	nothingOnLinux = 1
)

var (
	errNoKeychain     = errors.New("The CLI keeps your session in the keychain of the computer, and finds none here. On Linux, install secret-tool. On Windows, use Atrium in a browser")
	errTooLong        = errors.New("The keychain cannot keep the session: it is too long. Use Atrium in a browser")
	errNotKept        = errors.New("The keychain did not keep the session")
	errSilentKeychain = errors.New("The keychain does not answer. Unlock it, then try again")
	errLockedKeychain = errors.New("The keychain is locked. Unlock it, then try again")
	errBusy           = errors.New("Another atrium command is changing the session, and does not end. Try again when it has")
	errNoLock         = errors.New("The CLI cannot make its lock in the cache folder of your account")
)

type keychain interface {
	read(name string) (string, error)
	write(name, secret string) error
	remove(name string) error
	alone(do func() error) error
}

type tool struct {
	program string
	limit   time.Duration
}

type macKeychain struct {
	oneAtATime
	tool
}

type linuxKeychain struct {
	oneAtATime
	tool
}

type noKeychain struct{}

func keychainOf(system string) keychain {
	switch system {
	case "darwin":
		return macKeychain{oneAtATime{longestWait}, tool{"/usr/bin/security", longestWait}}
	case "linux":
		return linuxKeychain{oneAtATime{longestWait}, tool{"secret-tool", longestWait}}
	}
	return noKeychain{}
}

type failure struct {
	code int
	text string
}

func (f failure) Error() string { return "The keychain does not work: " + clean(f.text) }

func isNothingOnMac(err error) bool {
	var found failure
	return errors.As(err, &found) && found.code == nothingOnMac
}

func (l linuxKeychain) whyNothing(name string, err error) error {
	var found failure
	if !errors.As(err, &found) || found != (failure{code: nothingOnLinux}) {
		return err
	}
	if listed, err := l.tell("", "search", "--all", "service", keptAs, "address", name); err != nil || listed != "" {
		return errLockedKeychain
	}
	return nil
}

func (t tool) tell(input string, args ...string) (string, error) {
	patience, stop := context.WithTimeout(context.Background(), t.limit)
	defer stop()
	asked := exec.CommandContext(patience, t.program, args...)
	asked.WaitDelay = time.Second
	leaveAlone(asked)
	asked.Stdin = strings.NewReader(input)
	var out, fault bytes.Buffer
	asked.Stdout, asked.Stderr = &out, &fault
	err := asked.Run()
	if patience.Err() != nil {
		return "", errSilentKeychain
	}
	var ended *exec.ExitError
	if errors.As(err, &ended) {
		return "", failure{ended.ExitCode(), strings.TrimSpace(fault.String())}
	}
	if err != nil {
		return "", fmt.Errorf("%w (%w)", errNoKeychain, err)
	}
	return out.String(), nil
}

func sealed(secret string) string { return base64.StdEncoding.EncodeToString([]byte(secret)) }

func opened(kept string, err error) (string, error) {
	secret, _ := base64.StdEncoding.DecodeString(strings.TrimSpace(kept))
	return string(secret), err
}

func isKept(k keychain, name, secret string) error {
	kept, err := k.read(name)
	if err != nil {
		return err
	}
	if kept != secret {
		return errNotKept
	}
	return nil
}

func (m macKeychain) read(name string) (string, error) {
	kept, err := m.tell("", "find-generic-password", "-a", name, "-s", keptAs, "-w")
	if isNothingOnMac(err) {
		return "", nil
	}
	return opened(kept, err)
}

func (m macKeychain) write(name, secret string) error {
	line := fmt.Sprintf("add-generic-password -U -a %q -s %q -w %q\n", name, keptAs, sealed(secret))
	if len(line) >= longestMacLine {
		return errTooLong
	}
	if _, err := m.tell(line, "-i"); err != nil {
		return err
	}
	return isKept(m, name, secret)
}

func (m macKeychain) remove(name string) error {
	_, err := m.tell("", "delete-generic-password", "-a", name, "-s", keptAs)
	if isNothingOnMac(err) {
		return nil
	}
	return err
}

func (l linuxKeychain) read(name string) (string, error) {
	kept, err := l.tell("", "lookup", "service", keptAs, "address", name)
	return opened(kept, l.whyNothing(name, err))
}

func (l linuxKeychain) write(name, secret string) error {
	if _, err := l.tell(sealed(secret), "store", "--label=Atrium at "+name, "service", keptAs, "address", name); err != nil {
		return err
	}
	return isKept(l, name, secret)
}

func (l linuxKeychain) remove(name string) error {
	_, err := l.tell("", "clear", "service", keptAs, "address", name)
	return l.whyNothing(name, err)
}

func (noKeychain) read(string) (string, error) { return "", errNoKeychain }

func (noKeychain) write(string, string) error { return errNoKeychain }

func (noKeychain) remove(string) error { return errNoKeychain }

func (noKeychain) alone(func() error) error { return errNoKeychain }
