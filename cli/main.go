package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"text/tabwriter"
	"time"
	"unicode"
)

type portStatus struct {
	Port  string `json:"port"`
	Tool  string `json:"tool"`
	Works bool   `json:"works"`
}

const (
	givesUpAfter  = 30 * time.Second
	largestAnswer = 1 << 20
)

func printable(text string) string {
	return strings.Map(func(sign rune) rune {
		if unicode.IsPrint(sign) {
			return sign
		}
		return '?'
	}, text)
}

func main() {
	url := os.Getenv("ATRIUM_URL")
	if url == "" {
		url = "http://localhost:8787"
	}
	if err := run(os.Args[1:], url, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, printable(err.Error()))
		os.Exit(1)
	}
}

func run(args []string, url string, out io.Writer) error {
	if len(args) != 1 || args[0] != "status" {
		return errors.New("usage: atrium status")
	}
	return status(&http.Client{Timeout: givesUpAfter}, url, out)
}

func status(client *http.Client, url string, out io.Writer) error {
	response, err := client.Get(url + "/api/v1/status")
	if err != nil {
		return err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("Atrium answers %s", response.Status)
	}
	var answer struct {
		Ports []portStatus `json:"ports"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, largestAnswer)).Decode(&answer); err != nil {
		return err
	}
	table := tabwriter.NewWriter(out, 0, 0, 2, ' ', 0)
	for _, row := range answer.Ports {
		state := "Failed"
		if row.Works {
			state = "Works"
		}
		if _, err := fmt.Fprintf(table, "%s\t%s\t%s\n", printable(row.Port), printable(row.Tool), state); err != nil {
			return err
		}
	}
	return table.Flush()
}
