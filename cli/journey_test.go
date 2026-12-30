package main

import (
	"bufio"
	"maps"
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
	server.Env = append(os.Environ(), "PORT=0", "ATRIUM_HOST=127.0.0.1", "ATRIUM_PRETEND_PERSON=sam", "GITHUB_REPOSITORY=")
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
	listed, walks := map[string]bool{}, map[string]bool{}
	for _, walked := range []struct {
		lines         typed
		command, says string
	}{
		{typed{"garden", "yes"}, "paths project", "Start a project called garden"},
		{typed{"garden-site", "code.example.com/sam/garden", "yes"}, "paths component project=garden", "Add a web app called garden-site to garden"},
		{typed{"use=", "garden-site", "yes"}, "paths resource project=garden what=database speaks=SQLite use=garden-site", "garden-site"},
		{typed{"yes"}, "paths endpoint what=garden-site", "Open garden-site.example.com"},
		{typed{"yes"}, "paths live what=storefront", "Put gift-cards live on storefront"},
		{typed{"yes"}, "paths back what=storefront", "Take storefront back to delivery-dates"},
		{typed{"sign-in", "yes"}, "paths reach what=garden-site.example.com", "Everyone who signs in"},
		{typed{"garden"}, "paths retire what=project:garden", "Retire"},
		{typed{"yes"}, "paths bring what=project:garden", "Bring"},
	} {
		out, _ := inAScript(url, "paths")
		for line := range strings.Lines(out) {
			listed[strings.Fields(line)[0]] = true
		}
		someone := typing(walked.lines...)
		one := cliFor(url, someone, someone, true)
		one.patience = 0
		if err := one.run(strings.Fields(walked.command)); err != nil {
			t.Fatalf("%s: %v\n%s", walked.command, err, someone.saw())
		}
		says(t, someone.saw(), walked.says, "Saved", "Saved in Git")
		walks[strings.Fields(walked.command)[1]] = true
	}
	if !maps.Equal(listed, walks) {
		t.Errorf("walks %v, and Atrium has %v", walks, listed)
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
	someone := typing("yes")
	one := newCLI(pretendAtrium(t), someone, someone, true)
	one.pause = func(time.Duration) { time.Sleep(time.Second) }
	if err := one.run([]string{"paths", "project", "name=garden"}); err != nil {
		t.Fatal(err)
	}
	says(t, someone.saw(), "Where it runs: Cloudflare", "Now      Its space on Cloudflare is prepared", "Now      garden is ready", "Done     garden is ready", "atrium paths retire what=project:garden")
}
