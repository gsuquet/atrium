package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"text/tabwriter"
)

type portStatus struct {
	Port  string `json:"port"`
	Tool  string `json:"tool"`
	Works bool   `json:"works"`
}

func main() {
	url := os.Getenv("ATRIUM_URL")
	if url == "" {
		url = "http://localhost:8787"
	}
	if err := run(os.Args[1:], url, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string, url string, out io.Writer) error {
	if len(args) != 1 || args[0] != "status" {
		return errors.New("usage: atrium status")
	}
	return status(url, out)
}

func status(url string, out io.Writer) error {
	response, err := http.Get(url + "/api/v1/status")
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
	if err := json.NewDecoder(response.Body).Decode(&answer); err != nil {
		return err
	}
	table := tabwriter.NewWriter(out, 0, 0, 2, ' ', 0)
	for _, row := range answer.Ports {
		state := "Failed"
		if row.Works {
			state = "Works"
		}
		if _, err := fmt.Fprintf(table, "%s\t%s\t%s\n", row.Port, row.Tool, state); err != nil {
			return err
		}
	}
	return table.Flush()
}
