package main

import (
	"bufio"
	"os"
	"strings"
	"time"
)

func (c *cli) listen() {
	go func() {
		defer close(c.typed)
		lines := bufio.NewScanner(c.in)
		for lines.Scan() {
			c.typed <- strings.TrimSpace(lines.Text())
		}
	}()
}

func (c *cli) forgetWhatWasTyped() {
	if terminal, isFile := c.in.(*os.File); isFile {
		flush(terminal)
	}
	for {
		select {
		case _, isOpen := <-c.typed:
			if !isOpen {
				return
			}
		case <-time.After(c.settle):
			return
		}
	}
}

func (c *cli) hear(prompt string) (string, error) {
	c.write(printable(prompt))
	if c.err != nil {
		return "", c.err
	}
	typed, isOpen := <-c.typed
	if !isOpen {
		c.line("")
		return "", errNothingChanged
	}
	return typed, nil
}
