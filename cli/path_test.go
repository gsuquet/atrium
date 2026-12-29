package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

const (
	audience = `{"key":"audience","label":"Who can open it?","value":"people","given":false,"choices":[
		{"value":"me","text":"Only me","hint":"Nobody else is in the project."},
		{"value":"people","text":"People I choose"}],
		"refused":[{"value":"everyone","text":"Everyone","why":"Your home is closed."}]}`
	noName = `{"path":"project","name":"Start a project","state":"asking","questions":[
		{"key":"name","label":"Name","hint":"Small letters.","value":"","given":false,"fault":"Write a name."},` + audience + `]}`
	garden = `{"path":"project","name":"Start a project","state":"ready","questions":[
		{"key":"name","label":"Name","value":"garden","given":true},` + audience + `],
		"seen":"what <you> saw","shown":{"summary":"Start a project called garden",
			"changes":[{"name":"New project","value":"garden"}],
			"checks":[{"state":"ok","text":"The name is free"},{"state":"bad","text":"It costs more"}],"warnings":["It is only a test."],
			"undo":{"text":"Retire it","path":"retire","answers":{"what":"project:garden"}}}}`
	retireGarden = `{"path":"retire","name":"Retire something","state":"ready","questions":[
		{"key":"what","label":"What","value":"project:garden","given":true,"choices":[{"value":"project:garden","text":"The project garden"}]}],
		"seen":"s","shown":{"summary":"Retire garden","changes":[],"checks":[],"warnings":[],"toType":"garden",
			"undo":{"never":"Its data is gone."}}}`
	doneGarden = `{"id":"7","path":"project","summary":"Start a project called garden","by":"sam","at":"2026-12-29T21:00:00Z","state":"done",
		"steps":[{"text":"Saved in Git","state":"done"},{"text":"garden is ready","state":"done"}],
		"done":{"title":"garden is ready","rows":[{"name":"Runs on","value":"Cloudflare"}]},
		"undo":{"text":"Retire it","path":"retire","answers":{"what":"project:garden"}}}`
	useless = `{"path":"project","name":"Start a project","state":"blocked","obstacle":{"title":"Atrium does not need the answer “home” here","text":"Leave it out."},
		"questions":[{"key":"name","label":"Name","value":"garden","given":true},` + audience + `]}`
	saved = `{"outcome":"saved","run":"7"}`
)

const (
	prepareProject = "POST paths/project/prepare"
	pressProject   = "POST paths/project/press"
	prepareRetire  = "POST paths/retire/prepare"
	pressRetire    = "POST paths/retire/press"
	seventh        = "GET changes/7"
)

func isSent(t *testing.T, fake *fakeAtrium, asked string, wanted ...string) {
	t.Helper()
	if found := fake.sentTo(asked); !reflect.DeepEqual(found, wanted) {
		t.Errorf("%s got %q, want %q", asked, found, wanted)
	}
}

func TestAScriptSeesTheChangeAndAPersonPressesIt(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}})
	out, err := inAScript(fake.url, "paths", "project", "name=garden")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out,
		"Start a project called garden", "New project  garden", "Fine: The name is free", "Stops here: It costs more", "It is only a test.",
		"name=garden", "audience=people  Who can open it? People I choose",
		"You can undo it afterwards: Retire it.", "Nothing changed yet",
		"atrium paths project name=garden\n", fake.url+"/paths/project?name=garden\n")
	isSent(t, fake, prepareProject, `{"answers":{"name":"garden"}}`)
	isSent(t, fake, pressProject)
}

func TestAScriptIsToldWhichAnswersAreMissing(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(noName)}})
	out, err := inAScript(fake.url, "paths", "project")
	stops(t, err, "Answer this first: name=…")
	says(t, out, "Name", "Small letters.", "Write a name.")
	saysNot(t, out, "Only me")
}

func TestAPersonIsAskedOnlyWhatIsMissing(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{
		prepareProject: {ok(noName), ok(garden)}, pressProject: {ok(saved)}, seventh: {ok(doneGarden)},
	})
	out, err := atATerminal(fake.url, typed{"garden", "yes"}, "paths", "project")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "Small letters.", "Type yes", "Saved in Git", "garden is ready", "Runs on  Cloudflare",
		"Retire it: atrium paths retire what=project:garden", "atrium changes 7")
	saysNot(t, out, "Write a name.")
	isSent(t, fake, prepareProject, `{"answers":{}}`, `{"answers":{"name":"garden"}}`)
	isSent(t, fake, pressProject, `{"answers":{"name":"garden"},"seen":"what \u003cyou\u003e saw"}`)
}

func TestNothingIsPressedWithoutAYes(t *testing.T) {
	for _, lines := range []typed{nil, {""}, {"y", ""}, {"maybe"}} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}})
		_, err := atATerminal(fake.url, lines, "paths", "project", "name=garden")
		stops(t, err, "Nothing changed")
		isSent(t, fake, pressProject)
	}
}

func TestAnAnswerCanBeChangedBeforeThePress(t *testing.T) {
	for meant, sent := range map[string]string{
		"me": "me", "Only Me": "me", "m": "m", "Everyone": "everyone", "nobody": "nobody",
	} {
		for _, lines := range []typed{{"audience=", meant}, {"audience=" + meant}} {
			fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}})
			out, err := atATerminal(fake.url, lines, "paths", "project", "name=garden")
			stops(t, err, "Nothing changed")
			if len(lines) == 2 {
				says(t, out, "me      Only me. Nobody else is in the project.", "Not possible", "everyone  Everyone. Your home is closed.", "audience [people]: ")
			}
			isSent(t, fake, prepareProject, `{"answers":{"name":"garden"}}`, `{"answers":{"audience":"`+sent+`","name":"garden"}}`)
		}
	}
}

func TestAnAnswerThatIsKeptStaysASuggestion(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}, pressProject: {ok(saved)}, seventh: {ok(doneGarden)}})
	if _, err := atATerminal(fake.url, typed{"audience=", "", "yes"}, "paths", "project", "name=garden"); err != nil {
		t.Fatal(err)
	}
	isSent(t, fake, pressProject, `{"answers":{"name":"garden"},"seen":"what \u003cyou\u003e saw"}`)
}

func TestABeginningIsNotTakenForAnotherChoice(t *testing.T) {
	asked := question{Choices: []choice{{Value: "garden-site"}, {Value: "a", Text: "Same"}, {Value: "b", Text: "Same"}}}
	for typed, meant := range map[string]string{"garden": "garden", "Garden-Site": "garden-site", "same": "same"} {
		if found := asked.choiceFor(typed); found != meant {
			t.Errorf("%s: got %q, want %q", typed, found, meant)
		}
	}
}

func TestAnAnswerThatNobodyAskedForCanBeLeftOutAtAQuestion(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(noName)}})
	_, _ = atATerminal(fake.url, typed{"foo="}, "paths", "project", "foo=1")
	isSent(t, fake, prepareProject, `{"answers":{"foo":"1"}}`, `{"answers":{}}`)
}

func TestWhatThePersonAnsweredIsNotSaidToBeChosenForThem(t *testing.T) {
	given := strings.Replace(noName, `"value":"people","given":false`, `"value":"people","given":true`, 1)
	out, _ := inAScript(atriumWith(t, map[string][]reply{prepareProject: {ok(given)}}).url, "paths", "project", "audience=people")
	saysNot(t, out, "Already chosen for you")
}

func TestAWordThatIsNotUnderstoodSaysHowToChangeAnAnswer(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}})
	out, err := atATerminal(fake.url, typed{"audience", "colour=red"}, "paths", "project", "name=garden")
	stops(t, err, "Nothing changed")
	says(t, out, "(such as name=) to change an answer", "To change an answer, type its word and =", "Nothing here is called colour")
	isSent(t, fake, pressProject)
}

func TestWhatWasTypedBeforeTheChangeWasShownDoesNotPress(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}, pressProject: {ok(saved)}})
	var out strings.Builder
	early := cliFor(fake.url, strings.NewReader("yes\nyes\n"), &out, true)
	early.settle = 200 * time.Millisecond
	stops(t, early.run([]string{"paths", "project", "name=garden"}), "Nothing changed")
	says(t, out.String(), "Type yes to go on")
	isSent(t, fake, pressProject)
}

func TestWhatIsAlreadyChosenIsShownWithTheQuestion(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(noName), ok(garden)}})
	out, _ := atATerminal(fake.url, typed{"audience=me", "garden"}, "paths", "project")
	chosen, _, _ := strings.Cut(out, "Small letters.")
	says(t, chosen, "Already chosen for you", "audience=people  Who can open it? People I choose")
	isSent(t, fake, prepareProject, `{"answers":{}}`, `{"answers":{"audience":"me"}}`)
	out, _ = inAScript(atriumWith(t, map[string][]reply{prepareProject: {ok(noName)}}).url, "paths", "project")
	says(t, out, "audience=people")
}

func TestAWalkThatEndsCanGoOnFromThere(t *testing.T) {
	for name, press := range map[string]reply{
		"refused": ok(`{"outcome":"refused","obstacle":{"title":"Git is busy","text":"Try again in a moment."}}`),
		"lost":    {http.StatusBadGateway, ""},
	} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {ok(noName), ok(garden)}, pressProject: {press}})
		_, err := atATerminal(fake.url, typed{"garden", "yes"}, "paths", "project")
		if err == nil || !strings.Contains(err.Error(), "Go on from here: atrium paths project name=garden") {
			t.Errorf("%s: got %v", name, err)
		}
	}
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(noName), {http.StatusBadGateway, ""}}})
	_, err := atATerminal(fake.url, typed{"garden"}, "paths", "project")
	stops(t, err, "Atrium does not answer", "Go on from here: atrium paths project name=garden")
}

func TestAWrongAnswerIsAskedAgainWithItsFault(t *testing.T) {
	wrong := strings.Replace(noName, `"value":"","given":false`, `"value":"Gar den","given":true`, 1)
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(wrong), ok(garden)}})
	out, _ := atATerminal(fake.url, typed{"", "garden"}, "paths", "project", "name=Gar den")
	says(t, out, "Write a name.")
	isSent(t, fake, prepareProject, `{"answers":{"name":"Gar den"}}`, `{"answers":{"name":"garden"}}`)
}

func TestSeveralAnswersAreSentAsAList(t *testing.T) {
	use := func(rest string) string {
		return `{"path":"resource","name":"Add a resource","state":"asking","questions":[{"key":"use","label":"Which components use it?","several":true,
			"choices":[{"value":"site","text":"site"},{"value":"shop","text":"The shop"}],` + rest + `}]}`
	}
	fake := atriumWith(t, map[string][]reply{"POST paths/resource/prepare": {
		ok(use(`"value":[],"given":true,"fault":"Send a list."`)), ok(use(`"value":["wrong"],"given":true,"fault":"Not a choice."`)),
		ok(use(`"value":["site","shop"],"given":true`)),
	}})
	out, _ := atATerminal(fake.url, typed{"site, the shop"}, "paths", "resource", "use=site,wrong")
	says(t, out, "with a comma", "Not a choice.")
	saysNot(t, out, "Send a list.")
	isSent(t, fake, "POST paths/resource/prepare", `{"answers":{"use":"site,wrong"}}`,
		`{"answers":{"use":["site","wrong"]}}`, `{"answers":{"use":["site","shop"]}}`)
}

func TestAnAnswerThatIsNoLongerNeededIsLeftOut(t *testing.T) {
	withHome := strings.Replace(garden, `"questions":[`, `"questions":[{"key":"home","label":"Keep everything at home?","value":"yes","given":true},`, 1)
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(withHome), ok(useless), ok(garden)}})
	out, err := atATerminal(fake.url, typed{"audience=me", ""}, "paths", "project", "name=garden", "home=yes")
	stops(t, err, "Nothing changed")
	says(t, out, "Left out, because Atrium does not need it now: home=yes")
	isSent(t, fake, prepareProject, `{"answers":{"home":"yes","name":"garden"}}`,
		`{"answers":{"audience":"me","home":"yes","name":"garden"}}`, `{"answers":{"audience":"me","name":"garden"}}`)

	fake = atriumWith(t, map[string][]reply{prepareProject: {ok(useless)}})
	_, err = inAScript(fake.url, "paths", "project", "home=yes")
	stops(t, err, "does not need the answer “home”")
}

func TestAnAnswerThatWasNeverNeededIsLeftOutOnlyByThePerson(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(useless), ok(useless), ok(garden)}})
	out, err := atATerminal(fake.url, typed{"audience=me", "home=", ""}, "paths", "project", "name=garden", "home=yes")
	stops(t, err, "Nothing changed")
	says(t, out, "does not need the answer “home”", "Type home= to leave it out")
	isSent(t, fake, prepareProject, `{"answers":{"home":"yes","name":"garden"}}`,
		`{"answers":{"audience":"me","home":"yes","name":"garden"}}`, `{"answers":{"audience":"me","name":"garden"}}`)
}

func TestWhatIsNotPossibleSaysWhyAndCanBeAnsweredOtherwise(t *testing.T) {
	blocked := strings.Replace(strings.Replace(garden, `"ready"`, `"blocked"`, 1), `"seen":"what <you> saw"`,
		`"obstacle":{"title":"This costs too much","text":"Choose a smaller one."}`, 1)
	replies := map[string][]reply{prepareProject: {ok(blocked)}}
	fake := atriumWith(t, replies)
	out, err := inAScript(fake.url, "paths", "project", "name=garden")
	stops(t, err, "This costs too much", "Choose a smaller one.")
	says(t, out, "New project  garden")
	saysNot(t, out, "Nothing changed yet", "You can undo it")

	out, err = atATerminal(fake.url, typed{"yes", "audience=me", ""}, "paths", "project", "name=garden")
	stops(t, err, "Nothing changed")
	says(t, out, "This costs too much\nChoose a smaller one.\n")
	isSent(t, fake, pressProject)

	fake = atriumWith(t, map[string][]reply{prepareProject: {ok(`{"name":"Add a component","state":"blocked","questions":[],"obstacle":{"title":"First, start a project","text":"You have none."}}`)}})
	_, err = atATerminal(fake.url, typed{"yes"}, "paths", "project")
	stops(t, err, "First, start a project")
}

func TestToRetireYouTypeTheName(t *testing.T) {
	refused := `{"outcome":"refused","obstacle":{"title":"Type the name first","text":"Write garden to say that you are sure."}}`
	fake := atriumWith(t, map[string][]reply{
		prepareRetire: {ok(retireGarden)}, pressRetire: {ok(refused), ok(saved)}, seventh: {ok(doneGarden)},
	})
	out, err := atATerminal(fake.url, typed{"yes", "garden"}, "paths", "retire", "what=project:garden")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "You cannot undo this in Atrium. Its data is gone.", "Type garden", "Type the name first", "garden is ready")
	isSent(t, fake, pressRetire, `{"answers":{"what":"project:garden"},"seen":"s","typed":"yes"}`,
		`{"answers":{"what":"project:garden"},"seen":"s","typed":"garden"}`)
}

func TestTheRightNameThatGitRefusesEndsTheWalk(t *testing.T) {
	for lines, answer := range map[string]string{
		"garden": `{"outcome":"refused","obstacle":{"title":"Git refused the change","text":"Nothing changed."}}`,
		"gardn":  `{"outcome":"refused","obstacle":{"title":"Git does not answer","text":"Nothing changed.","silent":true}}`,
	} {
		fake := atriumWith(t, map[string][]reply{prepareRetire: {ok(retireGarden)}, pressRetire: {ok(answer)}})
		_, err := atATerminal(fake.url, typed{lines, "garden"}, "paths", "retire", "what=project:garden")
		stops(t, err, "Git ")
		if pressed := len(fake.sentTo(pressRetire)); pressed != 1 {
			t.Errorf("%s: pressed %d times, want 1", lines, pressed)
		}
	}
}

func TestAChangeWithoutQuestionsCanBePressedOrLeft(t *testing.T) {
	bare := `{"name":"New","state":"ready","questions":[],"seen":"s","shown":{"summary":"Do it","undo":{"never":"No."}}}`
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(bare)}})
	out, err := atATerminal(fake.url, typed{"no", "a=b"}, "paths", "project")
	stops(t, err, "Nothing changed")
	says(t, out, "Type yes to go on, or nothing to stop: ")
}

func TestWhatIsChosenIsSaidOnceUntilItChanges(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(noName)}})
	out, _ := atATerminal(fake.url, typed{"Gar den", "garden"}, "paths", "project")
	if times := strings.Count(out, "audience=people"); times != 1 {
		t.Errorf("says it %d times, want 1", times)
	}
}

func TestAnAnswerIsLeftOutOnlyWhenAtriumStopsForIt(t *testing.T) {
	withHome := `"questions":[{"key":"home","label":"Home?","value":"yes","given":true},`
	first := ok(strings.Replace(garden, `"questions":[`, withHome, 1))
	costly := strings.Replace(garden, `"ready"`, `"blocked","obstacle":{"title":"Too much","text":"Choose."}`, 1)
	for name, second := range map[string]string{
		"asking": noName, "shown": costly, "no questions": `{"name":"New","state":"blocked","questions":[],"obstacle":{"title":"Too much","text":"Choose."}}`,
	} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {first, ok(second)}})
		out, _ := atATerminal(fake.url, typed{"audience=me", ""}, "paths", "project", "home=yes")
		if strings.Contains(out, "Left out") {
			t.Errorf("%s: an answer is left out", name)
		}
	}
}

func TestNothingIsPressedWhenTheChangeCannotBeShown(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}, pressProject: {ok(saved)}})
	if err := cliFor(fake.url, strings.NewReader("yes\n"), broken{}, true).run([]string{"paths", "project"}); err == nil {
		t.Error("got no error")
	}
	isSent(t, fake, pressProject)
}

func TestAPressMayTakeLongerThanARead(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.HasSuffix(r.URL.Path, "/press") {
			time.Sleep(300 * time.Millisecond)
			_, _ = io.WriteString(w, `{"outcome":"refused","obstacle":{"title":"It was slow","text":"Nothing changed."}}`)
			return
		}
		_, _ = io.WriteString(w, garden)
	}))
	t.Cleanup(server.Close)
	someone := typing("yes")
	one := cliFor(server.URL, someone, someone, true)
	one.readLimit = 100 * time.Millisecond
	stops(t, one.run([]string{"paths", "project"}), "It was slow")
}

func TestAPasskeyIsAskedInTheBrowser(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{
		prepareRetire: {ok(retireGarden)}, pressRetire: {ok(`{"outcome":"confirm","ask":{"challenge":"c","passkeys":[]}}`)},
	})
	_, err := atATerminal(fake.url, typed{"garden"}, "paths", "retire", "what=project:garden")
	stops(t, err, "Nothing changed", "passkey", fake.url+"/paths/retire?what=project%3Agarden")
}

func TestWhatChangedSinceYouLookedIsShownAgain(t *testing.T) {
	other := strings.ReplaceAll(garden, "New project", "Newer project")
	fake := atriumWith(t, map[string][]reply{
		prepareProject: {ok(garden)},
		pressProject:   {ok(`{"outcome":"look-again","preparation":` + strings.Replace(other, "what <you> saw", "newer", 1) + `}`), ok(saved)},
		seventh:        {ok(doneGarden)},
	})
	out, err := atATerminal(fake.url, typed{"yes", "yes"}, "paths", "project", "name=garden")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "Something changed since you looked. Nothing of yours was saved.", "Newer project")
	says(t, fake.sentTo(pressProject)[1], `"seen":"newer"`)
	if asked := len(fake.sentTo(prepareProject)); asked != 1 {
		t.Errorf("asked %d times, want 1", asked)
	}
}

func TestAPressWithoutAnAnswerMayBeSaved(t *testing.T) {
	for name, answer := range map[string]reply{
		"unsure":     ok(`{"outcome":"unsure","obstacle":{"title":"Git does not answer","text":"It may be saved already.","silent":true}}`),
		"silent":     {http.StatusServiceUnavailable, `{"obstacle":{"title":"GitHub does not answer","text":"Nothing changed.","silent":true}}`},
		"new code":   {http.StatusCreated, `{}`},
		"too late":   {http.StatusRequestTimeout, `{"error":"Too late"}`},
		"fault":      {http.StatusInternalServerError, `{"error":"Atrium has a fault"}`},
		"unreadable": ok(`{"outcome":`),
		"unknown":    ok(`{"outcome":"new"}`),
	} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}, pressProject: {answer}})
		_, err := atATerminal(fake.url, typed{"yes"}, "paths", "project", "name=garden")
		if err == nil || !strings.Contains(err.Error(), "may be saved already") || !strings.Contains(err.Error(), "atrium changes") {
			t.Errorf("%s: got %v", name, err)
		}
		if err != nil && strings.Contains(err.Error(), "Nothing changed") {
			t.Errorf("%s: says that nothing changed: %v", name, err)
		}
	}
}

func TestARefusedPressSaysWhy(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)},
		pressProject: {ok(`{"outcome":"refused","obstacle":{"title":"Git refused the change","text":"Nothing changed."}}`)}})
	_, err := atATerminal(fake.url, typed{"yes"}, "paths", "project", "name=garden")
	stops(t, err, "Git refused the change")
}

func TestAPressThatAtriumDoesNotTakeIsNotSaved(t *testing.T) {
	for _, answer := range []reply{
		{http.StatusConflict, `{"obstacle":{"title":"A file has a mistake","text":"Correct it in Git."}}`},
		{http.StatusRequestEntityTooLarge, `{"error":"Send less"}`},
	} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}, pressProject: {answer}})
		_, err := atATerminal(fake.url, typed{"yes"}, "paths", "project", "name=garden")
		stops(t, err, "Go on from here")
		saysNot(t, err.Error(), "may be saved")
	}
}

func TestAnAnswerWithAPartMissingIsNoAnswer(t *testing.T) {
	for _, body := range []string{`{}`, `{"state":"ready"}`, `{"state":"blocked"}`, `{"state":"asking"}`} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {ok(body)}})
		_, err := inAScript(fake.url, "paths", "project")
		stops(t, err, "Atrium does not answer")
		_, err = atATerminal(fake.url, nil, "paths", "project")
		stops(t, err, "Atrium does not answer")
	}
	for _, body := range []string{`{"outcome":"refused"}`, `{"outcome":"look-again"}`, `{"outcome":"look-again","preparation":{"state":"ready"}}`, `{"outcome":"saved"}`} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}, pressProject: {ok(body)}})
		_, err := atATerminal(fake.url, typed{"yes"}, "paths", "project", "name=garden")
		stops(t, err, "may be saved already")
	}
}

func TestTheNameToTypeCanBeTheWordOfAnAnswer(t *testing.T) {
	called := strings.NewReplacer(`"toType":"garden"`, `"toType":"what"`).Replace(retireGarden)
	fake := atriumWith(t, map[string][]reply{prepareRetire: {ok(called)}, pressRetire: {ok(saved)}, seventh: {ok(doneGarden)}})
	out, _ := atATerminal(fake.url, typed{"what="}, "paths", "retire", "what=project:garden")
	says(t, out, "Type what to go on", "what [project:garden]: ")
	isSent(t, fake, pressRetire)
}

func TestAnUnknownPathSaysWhereToLook(t *testing.T) {
	fake := atriumWith(t, nil)
	_, err := inAScript(fake.url, "paths", "../status")
	stops(t, err, "../status", "atrium paths")
	isSent(t, fake, "POST paths/..%2Fstatus/prepare", `{"answers":{}}`)
}

func TestATextOfAtriumCannotChangeTheTerminalOrForgeALine(t *testing.T) {
	hostile := strings.NewReplacer("New project", `New\u001b[2J`, "It is only a test.", `a\nFine: b\u202e\u3164\u2800`+strings.Repeat(" ", 80)+"Fine: c", "Only me", `Only\r me`).Replace(garden)
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(hostile)}})
	out, _ := atATerminal(fake.url, typed{"audience="}, "paths", "project", "name=garden")
	saysNot(t, out, "\x1b", "\r", "\u202e", "\u3164", "\u2800", "\nFine: b", "     Fine: c")
	says(t, out, " Fine: c")
}

func TestALongTextIsCut(t *testing.T) {
	long := strings.Replace(garden, "It is only a test.", strings.Repeat("é", 5000), 1)
	out, err := inAScript(atriumWith(t, map[string][]reply{prepareProject: {ok(long)}}).url, "paths", "project")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "é…")
	if len(out) > 3000 {
		t.Errorf("prints %d bytes", len(out))
	}
}

func TestACommandThatCannotBeCopiedLeavesItsAnswersOut(t *testing.T) {
	for _, value := range []string{"a\u200bb", "a\nb", "a\u3164"} {
		found := way{Path: "retire", Answers: answers{"what": single(value)}}
		if found.command() != "atrium paths retire" {
			t.Errorf("got %q", found.command())
		}
	}
	twice := way{Path: "retire", Answers: answers{"what": single("a  b")}}
	if want := verbatim("atrium paths retire 'what=a  b'"); twice.command() != want {
		t.Errorf("got %q, want %q", twice.command(), want)
	}
}

func TestAnUndoWithSeveralAnswersLeadsToTheSameCommandAndPage(t *testing.T) {
	found := way{Path: "resource", Answers: answers{"use": several("a,b"), "name": single("it is; rm")}}
	if want := verbatim("atrium paths resource 'name=it is; rm' use=a,b"); found.command() != want {
		t.Errorf("got %q, want %q", found.command(), want)
	}
	if want := "http://a/paths/resource?name=it+is%3B+rm&use%5B%5D=a&use%5B%5D=b"; found.page("http://a") != want {
		t.Errorf("got %q, want %q", found.page("http://a"), want)
	}
}

func TestAFileIsNotATerminal(t *testing.T) {
	null, err := os.Open(os.DevNull)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = null.Close() }()
	file, err := os.Create(filepath.Join(t.TempDir(), "file"))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = file.Close() }()
	if isTerminal(null) || isTerminal(file) {
		t.Error("takes a file for a terminal")
	}
}
