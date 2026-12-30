package main

import (
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"os/exec"
	"strings"
)

const (
	keptAs         = "atrium"
	longestMacLine = 4096
	nothingOnMac   = 44
	nothingOnLinux = 1
)

var (
	errNoKeychain = errors.New("The CLI keeps your session in the keychain of the computer, and finds none here. On Linux, install secret-tool. On Windows, use Atrium in a browser")
	errTooLong    = errors.New("The keychain did not keep the session: it is too long")
	errNotKept    = errors.New("The keychain did not keep the session")
)

type keychain interface {
	read(name string) (string, error)
	write(name, secret string) error
	remove(name string) error
}

type macKeychain struct{ program string }

type linuxKeychain struct{ program string }

type noKeychain struct{}

func keychainOf(system string) keychain {
	switch system {
	case "darwin":
		return macKeychain{program: "/usr/bin/security"}
	case "linux":
		return linuxKeychain{program: "secret-tool"}
	}
	return noKeychain{}
}

type failure struct {
	code int
	text string
}

func (f failure) Error() string { return "The keychain does not work: " + clean(f.text) }

func (f failure) isNothing(code int) bool { return f.code == code && f.text == "" }

func tell(program, input string, args ...string) (string, error) {
	asked := exec.Command(program, args...)
	asked.Stdin = strings.NewReader(input)
	var out, fault bytes.Buffer
	asked.Stdout, asked.Stderr = &out, &fault
	err := asked.Run()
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
	if err != nil {
		return "", err
	}
	secret, err := base64.StdEncoding.DecodeString(strings.TrimSpace(kept))
	if err != nil {
		return "", errors.New("The keychain holds something that is not a session")
	}
	return string(secret), nil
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

func (m macKeychain) none(err error) bool {
	var found failure
	return errors.As(err, &found) && found.code == nothingOnMac
}

func (m macKeychain) read(name string) (string, error) {
	kept, err := tell(m.program, "", "find-generic-password", "-a", name, "-s", keptAs, "-w")
	if m.none(err) {
		return "", nil
	}
	return opened(kept, err)
}

func (m macKeychain) write(name, secret string) error {
	line := fmt.Sprintf("add-generic-password -U -a %q -s %q -w %q\n", name, keptAs, sealed(secret))
	if len(line) >= longestMacLine {
		return errTooLong
	}
	if _, err := tell(m.program, line, "-i"); err != nil {
		return err
	}
	return isKept(m, name, secret)
}

func (m macKeychain) remove(name string) error {
	_, err := tell(m.program, "", "delete-generic-password", "-a", name, "-s", keptAs)
	if m.none(err) {
		return nil
	}
	return err
}

func (l linuxKeychain) none(err error) bool {
	var found failure
	return errors.As(err, &found) && found.isNothing(nothingOnLinux)
}

func (l linuxKeychain) read(name string) (string, error) {
	kept, err := tell(l.program, "", "lookup", "service", keptAs, "address", name)
	if l.none(err) {
		return "", nil
	}
	return opened(kept, err)
}

func (l linuxKeychain) write(name, secret string) error {
	if _, err := tell(l.program, sealed(secret), "store", "--label=Atrium at "+name, "service", keptAs, "address", name); err != nil {
		return err
	}
	return isKept(l, name, secret)
}

func (l linuxKeychain) remove(name string) error {
	_, err := tell(l.program, "", "clear", "service", keptAs, "address", name)
	if l.none(err) {
		return nil
	}
	return err
}

func (noKeychain) read(string) (string, error) { return "", errNoKeychain }

func (noKeychain) write(string, string) error { return errNoKeychain }

func (noKeychain) remove(string) error { return errNoKeychain }
