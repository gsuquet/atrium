//go:build unix

package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

const betweenTries = 20 * time.Millisecond

type oneAtATime struct{ limit time.Duration }

func (o oneAtATime) alone(do func() error) error {
	folder, err := os.UserCacheDir()
	if err != nil {
		return errors.Join(errNoLock, err)
	}
	folder = filepath.Join(folder, "atrium")
	if err := os.MkdirAll(folder, 0o700); err != nil {
		return errors.Join(errNoLock, err)
	}
	lock, err := os.OpenFile(filepath.Join(folder, "session.lock"), os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return errors.Join(errNoLock, err)
	}
	defer func() { _ = lock.Close() }()
	for end := time.Now().Add(o.limit); ; time.Sleep(betweenTries) {
		err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
		if err == nil {
			return do()
		}
		if !errors.Is(err, syscall.EWOULDBLOCK) && !errors.Is(err, syscall.EINTR) {
			return errors.Join(errNoLock, err)
		}
		if time.Now().After(end) {
			return errBusy
		}
	}
}

func leaveAlone(program *exec.Cmd) { program.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} }
