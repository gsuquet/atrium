package main

import (
	"net/http"
	"strings"
	"testing"
)

func movingGarden(state, second string) string {
	return `{"id":"7","path":"project","summary":"Start a project called garden","by":"sam","at":"2026-12-29T21:00:00Z","state":"` + state + `",
		"steps":[{"text":"Saved in Git","state":"done"},{"text":"garden is ready","state":"` + second + `"}]}`
}

const stoppedGarden = `{"id":"7","path":"project","summary":"Start a project called garden","by":"sam","at":"2026-12-29T21:00:00Z","state":"stopped",
	"steps":[{"text":"Saved in Git","state":"done"},{"text":"garden is ready","state":"failed"}],
	"stopped":{"by":"delivery","why":"No space left","stays":"Nothing of garden started","stillRuns":true},
	"again":{"text":"Try again","path":"project","answers":{"name":"garden"}},
	"undo":{"never":"You cannot undo this now."}}`

func TestChangesListsTheLastOnes(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{"GET changes": {ok("[" + movingGarden("saved", "next") + "," + doneGarden + "," + stoppedGarden + "]")}})
	out, err := inAScript(fake.url, "changes")
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(out, "\n")
	says(t, lines[0], "7  Checking  Start a project called garden  sam  2026-12-")
	says(t, lines[1], "Done")
	says(t, lines[2], "Stopped")
}

func TestAChangeIsFollowedUntilItIsDone(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{seventh: {
		ok(movingGarden("saved", "next")), ok(movingGarden("running", "now")), {http.StatusBadGateway, ""}, ok(movingGarden("running", "now")), ok(doneGarden),
	}})
	out, err := inAScript(fake.url, "changes", "7")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "Start a project called garden", "Done     Saved in Git\n", "Now      garden is ready\n", "Done     garden is ready\n", "Retire it: atrium paths retire what=project:garden")
	if times := strings.Count(out, "Now      garden is ready"); times != 1 {
		t.Errorf("says %d times that garden gets ready, want 1", times)
	}
}

func TestAChangeThatStopsFailsAndSaysWhatStillRuns(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{seventh: {ok(stoppedGarden)}})
	out, err := inAScript(fake.url, "changes", "7")
	stops(t, err, "It did not work", "No space left", "Nothing of garden started.", "Try again: atrium paths project name=garden", "You cannot undo this now.")
	says(t, out, "Stopped  garden is ready")
}

func TestFollowingEndsWhenNothingMoves(t *testing.T) {
	silent := strings.Replace(movingGarden("running", "now"), `"state":"running"`, `"state":"running","noReport":true`, 1)
	for name, one := range map[string]reply{"slow": ok(movingGarden("running", "now")), "no report": ok(silent)} {
		fake := atriumWith(t, map[string][]reply{seventh: {one}})
		out, err := inAScript(fake.url, "changes", "7")
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		says(t, out, "It goes on without you", "atrium changes 7")
	}
	fake := atriumWith(t, map[string][]reply{seventh: {{http.StatusBadGateway, ""}}})
	_, err := inAScript(fake.url, "changes", "7")
	stops(t, err, "Atrium does not answer")
}

func TestAnUnknownChangeIsNotAskedTwice(t *testing.T) {
	fake := atriumWith(t, nil)
	_, err := inAScript(fake.url, "changes", "9")
	stops(t, err, "9", "atrium changes")
	if asked := len(fake.sentTo("GET changes/9")); asked != 1 {
		t.Errorf("asked %d times, want 1", asked)
	}
}
