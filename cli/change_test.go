package main

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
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

func TestAChangeStoppedByACheckNeverHappened(t *testing.T) {
	checked := strings.Replace(stoppedGarden, `"by":"delivery","why":"No space left"`, `"by":"check","why":"The check “files” failed"`, 1)
	_, err := inAScript(atriumWith(t, map[string][]reply{seventh: {ok(checked)}}).url, "changes", "7")
	stops(t, err, "The check “files” failed")
	saysNot(t, err.Error(), "It did not work", "What ran before")
}

func TestAVersionThatDidNotWorkSaysIfTheOneBeforeStillRuns(t *testing.T) {
	for runs, words := range map[string]string{"true": "What ran before went on running.", "false": "What ran before stopped running."} {
		version := strings.Replace(stoppedGarden, `"stillRuns":true}`, `"stillRuns":`+runs+`},"moves":{"to":"c4","from":"c3"}`, 1)
		_, err := inAScript(atriumWith(t, map[string][]reply{seventh: {ok(version)}}).url, "changes", "7")
		stops(t, err, words)
	}
	_, err := inAScript(atriumWith(t, map[string][]reply{seventh: {ok(stoppedGarden)}}).url, "changes", "7")
	saysNot(t, err.Error(), "What ran before")
}

func follows(t *testing.T, replies ...reply) (string, []time.Duration, error) {
	t.Helper()
	var out strings.Builder
	var pauses []time.Duration
	one := cliFor(atriumWith(t, map[string][]reply{seventh: replies}).url, strings.NewReader(""), &out, false)
	pause := one.pause
	one.pause = func(length time.Duration) {
		pauses = append(pauses, length)
		pause(length)
	}
	err := one.run([]string{"changes", "7"})
	return out.String(), pauses, err
}

func total(pauses []time.Duration) time.Duration {
	var all time.Duration
	for _, pause := range pauses {
		all += pause
	}
	return all
}

func TestFollowingASlowChangeAsksLessAndLessAndEnds(t *testing.T) {
	out, pauses, err := follows(t, ok(movingGarden("running", "now")))
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "It goes on without you. Follow it again: atrium changes 7")
	saysNot(t, out, "Nothing says yet")
	if first, last := pauses[0], pauses[len(pauses)-1]; first != 1500*time.Millisecond || last != 10*time.Second {
		t.Errorf("pauses from %s to %s", first, last)
	}
	if all := total(pauses); all < 5*time.Minute || all > 6*time.Minute {
		t.Errorf("follows for %s", all)
	}
}

func TestFollowingEndsSoonWhenNothingSaysHowFarItIs(t *testing.T) {
	silent := strings.Replace(movingGarden("running", "now"), `"state":"running"`, `"state":"running","noReport":true`, 1)
	out, pauses, err := follows(t, ok(silent))
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "Nothing says yet how far it is.", "atrium changes 7")
	if all := total(pauses); all > 30*time.Second {
		t.Errorf("follows for %s", all)
	}
	_, pauses, err = follows(t, reply{http.StatusBadGateway, ""})
	stops(t, err, "Atrium does not answer")
	if all := total(pauses); all > 30*time.Second {
		t.Errorf("follows for %s", all)
	}
}

func TestOneLostAnswerAfterALongTimeDoesNotEndTheFollowing(t *testing.T) {
	replies := slices.Repeat([]reply{ok(movingGarden("running", "now"))}, 10)
	out, _, err := follows(t, append(replies, reply{http.StatusBadGateway, ""}, ok(doneGarden))...)
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "garden is ready")
}

func TestAFaultWhileFollowingIsToldAtOnce(t *testing.T) {
	_, pauses, err := follows(t, reply{http.StatusConflict, `{"obstacle":{"title":"A file has a mistake","text":"Correct it in Git."}}`})
	stops(t, err, "A file has a mistake")
	if len(pauses) > 0 {
		t.Errorf("waits %d times", len(pauses))
	}
}

func TestASilentToolDoesNotSayThatNothingChanged(t *testing.T) {
	_, _, err := follows(t, reply{http.StatusServiceUnavailable, `{"obstacle":{"title":"GitHub does not answer","text":"Nothing changed. Try again.","silent":true}}`})
	stops(t, err, "GitHub does not answer", "Follow it again: atrium changes 7")
	saysNot(t, err.Error(), "Nothing changed")
}

func TestTheSummaryIsSaidOnce(t *testing.T) {
	bare := `{"summary":"Make it","state":"running","steps":[]}`
	out, _, err := follows(t, ok(bare), ok(bare), ok(doneGarden))
	if err != nil {
		t.Fatal(err)
	}
	if times := strings.Count(out, "Make it"); times != 1 {
		t.Errorf("says it %d times, want 1", times)
	}
}

func TestTheNameOfAChangeForgesNoLine(t *testing.T) {
	_, err := inAScript(atriumWith(t, nil).url, "changes", "7\nDone")
	stops(t, err, "called 7?Done.")
}

func TestNoChangeYetIsSaid(t *testing.T) {
	out, err := inAScript(atriumWith(t, map[string][]reply{"GET changes": {ok("[]")}}).url, "changes")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "Nothing changed yet.")
}

func TestAnUnknownChangeIsNotAskedTwice(t *testing.T) {
	fake := atriumWith(t, nil)
	_, err := inAScript(fake.url, "changes", "9")
	stops(t, err, "9", "atrium changes")
	if asked := len(fake.sentTo("GET changes/9")); asked != 1 {
		t.Errorf("asked %d times, want 1", asked)
	}
}
