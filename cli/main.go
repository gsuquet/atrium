package main

import (
	"errors"
	"io"
	"os"
	"slices"
	"strings"
	"time"
)

const usage = `usage:
  atrium status                        which tool is behind each part of Atrium
  atrium paths                         what you can do
  atrium paths <path> [answer=value]   do it, for example: atrium paths project name=garden
  atrium changes                       the last changes
  atrium changes <id>                  follow one until it is done
  atrium sign-in                       sign in to Atrium in your browser
  atrium sign-out                      end the session of this computer`

type cli struct {
	api
	screen
	in       io.Reader
	typed    chan string
	isPerson bool
	settle   time.Duration
	patience time.Duration
	pause    func(time.Duration)
	open     func(string) error

	signInLimit time.Duration
}

func newCLI(url string, in io.Reader, out io.Writer, isPerson bool) *cli {
	return &cli{
		api:      newAPI(url),
		screen:   screen{out: out},
		in:       in,
		typed:    make(chan string),
		isPerson: isPerson,
		settle:   50 * time.Millisecond,
		patience: longestFollow,
		pause:    time.Sleep,
		open:     openInBrowser,

		signInLimit: longestSignIn,
	}
}

func main() {
	url := os.Getenv("ATRIUM_URL")
	if url == "" {
		url = "http://localhost:8787"
	}
	err := newCLI(url, os.Stdin, os.Stdout, isTerminal(os.Stdin) && isTerminal(os.Stdout)).run(os.Args[1:])
	if err != nil {
		(&screen{out: os.Stderr}).lines(err.Error())
		os.Exit(1)
	}
}

func isTerminal(file *os.File) bool {
	found, err := file.Stat()
	if err != nil || found.Mode()&os.ModeCharDevice == 0 {
		return false
	}
	null, err := os.Stat(os.DevNull)
	return err != nil || !os.SameFile(found, null)
}

func (c *cli) run(args []string) error {
	if err := c.do(args); err != nil {
		return err
	}
	return c.err
}

func (c *cli) do(args []string) error {
	switch {
	case len(args) == 1 && args[0] == "help", slices.Contains(args, "-h"), slices.Contains(args, "--help"):
		c.write(usage + "\n")
		return nil
	case len(args) == 1 && args[0] == "sign-in":
		return c.signIn()
	case len(args) == 1 && args[0] == "sign-out":
		return c.signOut()
	case len(args) == 1 && args[0] == "status":
		return c.status()
	case len(args) == 1 && args[0] == "paths":
		return c.paths()
	case len(args) == 1 && args[0] == "changes":
		return c.changes()
	case len(args) == 2 && args[0] == "changes" && args[1] != "":
		return c.follow(args[1])
	case len(args) > 1 && args[0] == "paths" && args[1] != "" && !strings.Contains(args[1], "="):
		given, err := answersIn(args[2:])
		if err != nil {
			return err
		}
		return c.walk(args[1], given)
	}
	return errors.New(usage)
}

func (c *cli) status() error {
	var answer struct {
		Ports []portStatus `json:"ports"`
	}
	if err := c.get("status", &answer); err != nil {
		return err
	}
	var rows [][]string
	for _, one := range answer.Ports {
		state := "Failed"
		if one.Works {
			state = "Works"
		}
		rows = append(rows, []string{one.Port, one.Tool, state})
	}
	c.table("", rows)
	return nil
}

func (c *cli) paths() error {
	var found []pathAnswer
	if err := c.get("paths", &found); err != nil {
		return err
	}
	var rows [][]string
	for _, path := range found {
		gives := path.Gives
		if path.Obstacle != nil {
			gives = sentences("Not now", path.Obstacle.Title, path.Obstacle.Text)
		}
		rows = append(rows, []string{path.ID, path.Name, gives})
	}
	c.table("", rows)
	return nil
}
