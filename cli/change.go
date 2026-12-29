package main

import (
	"errors"
	"fmt"
	"net/url"
	"time"
)

const (
	shortestPause  = 1500 * time.Millisecond
	longestPause   = 10 * time.Second
	longestFollow  = 5 * time.Minute
	longestSilence = 15 * time.Second
)

var changeWords = map[string]string{"saved": "Checking", "running": "Running", "done": "Done", "stopped": "Stopped"}

var stepWords = map[string]string{"done": "Done", "now": "Now", "failed": "Stopped"}

func (c *cli) changes() error {
	var found []change
	if err := c.get("changes", &found); err != nil {
		return err
	}
	if len(found) == 0 {
		c.line("Nothing changed yet.")
	}
	var rows [][]string
	for _, one := range found {
		rows = append(rows, []string{one.ID, one.word(), one.Summary, one.By, one.At.Local().Format("2006-01-02 15:04")})
	}
	c.table("", rows)
	return nil
}

func (c change) word() string {
	if word, isKnown := changeWords[c.State]; isKnown {
		return word
	}
	return c.State
}

func (c *cli) follow(id string) error {
	told := map[int]string{}
	pause := shortestPause
	var followed, silence time.Duration
	for {
		var now change
		err := c.get("changes/"+url.PathEscape(id), &now)
		var missing notThere
		switch {
		case errors.As(err, &missing):
			return fmt.Errorf("Atrium has no change called %s. See the last ones: atrium changes", id)
		case err != nil && !isSilent(err):
			return err
		case err == nil:
			c.steps(now, told)
			if now.State == "done" {
				c.done(now)
				return nil
			}
			if now.State == "stopped" {
				return now.whyStopped()
			}
		}
		if err == nil && !now.NoReport {
			silence = 0
		} else if silence >= longestSilence {
			if err != nil {
				return err
			}
			c.line("Nothing says yet how far it is.")
			followed = c.patience
		}
		if followed >= c.patience {
			c.line("It goes on without you. Follow it again: %s", followCommand(id))
			return nil
		}
		c.pause(pause)
		followed += pause
		silence += pause
		pause = min(pause*3/2, longestPause)
	}
}

func followCommand(id string) string { return "atrium changes " + quoted(id) }

func (c *cli) steps(now change, told map[int]string) {
	if len(told) == 0 {
		c.line("%s", now.Summary)
	}
	for index, one := range now.Steps {
		word, isTold := stepWords[one.State]
		if isTold && told[index] != one.State {
			told[index] = one.State
			c.line("  %-7s  %s", word, one.Text)
		}
	}
}

func (c *cli) done(now change) {
	c.line("%s", now.Done.Title)
	c.facts(now.Done.Rows)
	if now.Undo != nil {
		c.line("%s", now.Undo.inWords())
	}
}

func (u undo) inWords() string {
	if u.Never != "" {
		return u.Never
	}
	return "You can undo it. " + u.Text + ": " + u.command()
}

func (c change) whyStopped() error {
	title := c.Stopped.Why
	text := sentence(c.Stopped.Stays)
	if c.Stopped.By == "delivery" {
		title = "It did not work"
		text += " Last error: " + c.Stopped.Why
	}
	found := &obstacle{Title: title, Text: text, Way: c.Again}
	if c.Undo != nil {
		found.Detail = c.Undo.inWords()
	}
	return found
}
