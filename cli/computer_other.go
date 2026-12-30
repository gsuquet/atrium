//go:build !unix

package main

import "os/exec"

type oneAtATime struct{}

func (oneAtATime) alone(func() error) error { return errNoLock }

func leaveAlone(*exec.Cmd) {}
