//go:build !unix

package main

import (
	"os/exec"
	"time"
)

type oneAtATime struct{ limit time.Duration }

func (oneAtATime) alone(func() error) error { return errNoLock }

func leaveAlone(*exec.Cmd) {}
