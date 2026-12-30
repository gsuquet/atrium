//go:build unix

package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

type oneAtATime struct{}

func (oneAtATime) alone(do func() error) error {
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
	for err = syscall.EINTR; errors.Is(err, syscall.EINTR); {
		err = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX)
	}
	if err != nil {
		return errors.Join(errNoLock, err)
	}
	return do()
}

func leaveAlone(browser *exec.Cmd) { browser.SysProcAttr = &syscall.SysProcAttr{Setpgid: true} }
