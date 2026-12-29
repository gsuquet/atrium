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
		rows = append(rows, []string{one.ID, changeWords[one.State], one.Summary, one.By, one.At.Local().Format("2006-01-02 15:04")})
	}
	c.table("", rows)
	return nil
}

func (c *cli) follow(id string) error {
	told := map[int]string{}
	isTold := false
	pause := shortestPause
	start := c.now()
	heard := start
	for {
		var now change
		err := c.get("changes/"+url.PathEscape(id), &now)
		var missing notThere
		if errors.As(err, &missing) {
			return fmt.Errorf("Atrium has no change called %s. See the last ones: atrium changes", clean(id))
		}
		if err != nil && !isSilent(err) {
			return err
		}
		if err == nil {
			if !isTold {
				c.line("%s", now.Summary)
				isTold = true
			}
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
			heard = c.now()
		}
		isQuiet := c.now().Sub(heard) >= longestSilence
		if isQuiet && err != nil {
			return fmt.Errorf("%s\nFollow it again: %s", whoIsSilent(err), followCommand(id))
		}
		if isQuiet {
			c.line("Nothing says yet how far it is.")
		}
		if isQuiet || c.now().Sub(start) >= c.patience {
			c.line("It goes on without you. Follow it again: %s", followCommand(id))
			return nil
		}
		c.pause(pause)
		pause = min(pause*3/2, longestPause)
	}
}

func whoIsSilent(err error) string {
	var found *obstacle
	if errors.As(err, &found) {
		return clean(found.Title)
	}
	return err.Error()
}

func (c *cli) steps(now change, told map[int]string) {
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
		c.lines(now.Undo.inWords())
	}
}

func (u undo) inWords() string {
	if u.Never != "" {
		return clean(u.Never)
	}
	return "You can undo it. " + u.suggestion()
}

func (c change) whyStopped() error {
	found := &obstacle{Title: c.Stopped.Why, Text: c.Stopped.Stays, Way: c.Again}
	if c.Stopped.By == "delivery" {
		found.Title = "It did not work"
		if c.Moves.From != "" {
			found.Text = sentences(found.Text, whatRanBefore(c.Stopped.StillRuns))
		}
		found.Text = sentences(found.Text, "Last error: "+c.Stopped.Why)
	}
	if c.Undo == nil {
		return found
	}
	return fmt.Errorf("%w\n%s", found, c.Undo.inWords())
}

func whatRanBefore(stillRuns bool) string {
	if stillRuns {
		return "What ran before went on running"
	}
	return "What ran before stopped running"
}
