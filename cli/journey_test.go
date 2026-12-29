package main

import (
	"bufio"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

func pretendAtrium(t *testing.T) string {
	t.Helper()
	server := exec.Command("node", "api/src/container.ts")
	server.Dir = ".."
	server.Env = append(os.Environ(), "PORT=0", "ATRIUM_HOST=127.0.0.1", "ATRIUM_PRETEND_PERSON=sam")
	server.Stderr = os.Stderr
	out, err := server.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := server.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = server.Process.Kill()
		_ = server.Wait()
	})
	said := bufio.NewScanner(out)
	for said.Scan() {
		if _, url, listens := strings.Cut(said.Text(), "Atrium listens on "); listens {
			return url
		}
	}
	t.Fatal("Atrium does not start")
	return ""
}

func TestEveryPathCanBeWalkedFromTheTerminal(t *testing.T) {
	t.Parallel()
	url := pretendAtrium(t)
	for _, walked := range []struct{ typed, command, says string }{
		{"garden\nyes\n", "paths project", "Start a project called garden"},
		{"garden-site\ncode.example.com/sam/garden\nyes\n", "paths component project=garden", "Add a web app called garden-site to garden"},
		{"use\ngarden-site\nyes\n", "paths resource project=garden what=database use=garden-site", "garden-site"},
		{"yes\n", "paths endpoint what=garden-site", "Open garden-site.example.com"},
		{"yes\n", "paths live what=storefront", "Put gift-cards live on storefront"},
		{"yes\n", "paths back what=storefront", "Take storefront back to delivery-dates"},
		{"sign-in\nyes\n", "paths reach what=garden-site.example.com", "Everyone who signs in"},
		{"garden\n", "paths retire what=project:garden", "Retire"},
		{"yes\n", "paths bring what=project:garden", "Bring"},
	} {
		var out strings.Builder
		one := newCLI(url, strings.NewReader(walked.typed), &out, true)
		one.patience = 0
		if err := one.run(strings.Fields(walked.command)); err != nil {
			t.Fatalf("%s: %v\n%s", walked.command, err, out.String())
		}
		says(t, out.String(), walked.says, "Saved", "Saved in Git")
	}
	out, err := inAScript(url, "changes")
	if err != nil {
		t.Fatal(err)
	}
	if saved := strings.Count(out, "\n"); saved != 9 {
		t.Errorf("got %d changes, want 9: %s", saved, out)
	}
}

func TestAProjectIsStartedAndFollowedUntilItIsReady(t *testing.T) {
	t.Parallel()
	var out strings.Builder
	one := newCLI(pretendAtrium(t), strings.NewReader("yes\n"), &out, true)
	one.pause = func(time.Duration) { time.Sleep(time.Second) }
	if err := one.run([]string{"paths", "project", "name=garden"}); err != nil {
		t.Fatal(err)
	}
	says(t, out.String(), "Where it runs: Cloudflare", "Now      Its space on Cloudflare is prepared", "Now      garden is ready", "Done     garden is ready", "atrium paths retire what=project:garden")
}
