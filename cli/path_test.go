package main

import (
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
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
			"checks":[{"state":"ok","text":"The name is free"}],"warnings":["It is only a test."],
			"undo":{"text":"Retire it","path":"retire","answers":{"what":"project:garden"}}}}`
	retireGarden = `{"path":"retire","name":"Retire something","state":"ready","questions":[
		{"key":"what","label":"What","value":"project:garden","given":true,"choices":[{"value":"project:garden","text":"The project garden"}]}],
		"seen":"s","shown":{"summary":"Retire garden","changes":[],"checks":[],"warnings":[],"toType":"garden",
			"undo":{"never":"Its data is gone."}}}`
	doneGarden = `{"id":"7","path":"project","summary":"Start a project called garden","by":"sam","at":"2026-12-29T21:00:00Z","state":"done",
		"steps":[{"text":"Saved in Git","state":"done"},{"text":"garden is ready","state":"done"}],
		"done":{"title":"garden is ready","rows":[{"name":"Runs on","value":"Cloudflare"}]},
		"undo":{"text":"Retire it","path":"retire","answers":{"what":"project:garden"}}}`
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
		"Start a project called garden", "New project  garden", "Fine: The name is free", "It is only a test.",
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
	out, err := atATerminal(fake.url, "garden\nyes\n", "paths", "project")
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
	for _, typed := range []string{"", "\n", "yes", "y\n", "maybe\n\n"} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}})
		_, err := atATerminal(fake.url, typed, "paths", "project", "name=garden")
		stops(t, err, "Nothing changed")
		isSent(t, fake, pressProject)
	}
}

func TestAnAnswerCanBeChangedBeforeThePress(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}})
	for typed, sent := range map[string]string{
		"me": "me", "Only Me": "me", "m": "me", "": "people", "everyone": "everyone", "nobody": "nobody",
	} {
		fake.sent = nil
		out, err := atATerminal(fake.url, "audience\n"+typed+"\n", "paths", "project", "name=garden")
		stops(t, err, "Nothing changed")
		says(t, out, "me      Only me. Nobody else is in the project.", "Not possible", "everyone  Everyone. Your home is closed.")
		isSent(t, fake, prepareProject, `{"answers":{"name":"garden"}}`, `{"answers":{"audience":"`+sent+`","name":"garden"}}`)
	}
}

func TestAWrongAnswerIsAskedAgainWithItsFault(t *testing.T) {
	wrong := strings.Replace(noName, `"value":"","given":false`, `"value":"Gar den","given":true`, 1)
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(wrong), ok(garden)}})
	out, _ := atATerminal(fake.url, "\ngarden\n", "paths", "project", "name=Gar den")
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
	out, _ := atATerminal(fake.url, "site, the shop\n", "paths", "resource", "use=site,wrong")
	says(t, out, "with a comma", "Not a choice.")
	saysNot(t, out, "Send a list.")
	isSent(t, fake, "POST paths/resource/prepare", `{"answers":{"use":"site,wrong"}}`,
		`{"answers":{"use":["site","wrong"]}}`, `{"answers":{"use":["site","shop"]}}`)
}

func TestAnAnswerThatIsNoLongerNeededIsLeftOut(t *testing.T) {
	useless := `{"path":"project","name":"Start a project","state":"blocked","obstacle":{"title":"Atrium does not need the answer “home” here","text":"Leave it out."},
		"questions":[{"key":"name","label":"Name","value":"garden","given":true},` + audience + `]}`
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden), ok(useless), ok(garden)}})
	_, err := atATerminal(fake.url, "audience\nme\n\n", "paths", "project", "name=garden", "home=yes")
	stops(t, err, "Nothing changed")
	isSent(t, fake, prepareProject, `{"answers":{"home":"yes","name":"garden"}}`,
		`{"answers":{"audience":"me","home":"yes","name":"garden"}}`, `{"answers":{"audience":"me","name":"garden"}}`)

	fake = atriumWith(t, map[string][]reply{prepareProject: {ok(useless)}})
	_, err = inAScript(fake.url, "paths", "project", "home=yes")
	stops(t, err, "does not need the answer “home”")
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

	out, err = atATerminal(fake.url, "yes\naudience\nme\n\n", "paths", "project", "name=garden")
	stops(t, err, "Nothing changed")
	says(t, out, "This costs too much\nChoose a smaller one.\n")
	isSent(t, fake, pressProject)

	fake = atriumWith(t, map[string][]reply{prepareProject: {ok(`{"name":"Add a component","state":"blocked","questions":[],"obstacle":{"title":"First, start a project","text":"You have none."}}`)}})
	_, err = atATerminal(fake.url, "yes\n", "paths", "project")
	stops(t, err, "First, start a project")
}

func TestToRetireYouTypeTheName(t *testing.T) {
	refused := `{"outcome":"refused","obstacle":{"title":"Type the name first","text":"Write garden to say that you are sure."}}`
	fake := atriumWith(t, map[string][]reply{
		prepareRetire: {ok(retireGarden)}, pressRetire: {ok(refused), ok(saved)}, seventh: {ok(doneGarden)},
	})
	out, err := atATerminal(fake.url, "yes\ngarden\n", "paths", "retire", "what=project:garden")
	if err != nil {
		t.Fatal(err)
	}
	says(t, out, "You cannot undo this in Atrium. Its data is gone.", "Type garden", "Type the name first", "garden is ready")
	isSent(t, fake, pressRetire, `{"answers":{"what":"project:garden"},"seen":"s","typed":"yes"}`,
		`{"answers":{"what":"project:garden"},"seen":"s","typed":"garden"}`)
}

func TestAPasskeyIsAskedInTheBrowser(t *testing.T) {
	fake := atriumWith(t, map[string][]reply{
		prepareRetire: {ok(retireGarden)}, pressRetire: {ok(`{"outcome":"confirm","ask":{"challenge":"c","passkeys":[]}}`)},
	})
	_, err := atATerminal(fake.url, "garden\n", "paths", "retire", "what=project:garden")
	stops(t, err, "Nothing changed", "passkey", fake.url+"/paths/retire?what=project%3Agarden")
}

func TestWhatChangedSinceYouLookedIsShownAgain(t *testing.T) {
	other := strings.ReplaceAll(garden, "New project", "Newer project")
	fake := atriumWith(t, map[string][]reply{
		prepareProject: {ok(garden)},
		pressProject:   {ok(`{"outcome":"look-again","preparation":` + strings.Replace(other, "what <you> saw", "newer", 1) + `}`), ok(saved)},
		seventh:        {ok(doneGarden)},
	})
	out, err := atATerminal(fake.url, "yes\nyes\n", "paths", "project", "name=garden")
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
		"fault":      {http.StatusInternalServerError, `{"error":"Atrium has a fault"}`},
		"unreadable": ok(`{"outcome":`),
		"unknown":    ok(`{"outcome":"new"}`),
	} {
		fake := atriumWith(t, map[string][]reply{prepareProject: {ok(garden)}, pressProject: {answer}})
		_, err := atATerminal(fake.url, "yes\n", "paths", "project", "name=garden")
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
	_, err := atATerminal(fake.url, "yes\n", "paths", "project", "name=garden")
	stops(t, err, "Git refused the change")
}

func TestAnUnknownPathSaysWhereToLook(t *testing.T) {
	fake := atriumWith(t, nil)
	_, err := inAScript(fake.url, "paths", "../status")
	stops(t, err, "../status", "atrium paths")
	isSent(t, fake, "POST paths/..%2Fstatus/prepare", `{"answers":{}}`)
}

func TestATextOfAtriumCannotChangeTheTerminal(t *testing.T) {
	hostile := strings.NewReplacer("New project", `New\u001b[2J`, "It is only a test.", `a\nFine: b\u202e`, "Only me", `Only\r me`).Replace(garden)
	fake := atriumWith(t, map[string][]reply{prepareProject: {ok(hostile)}})
	out, _ := atATerminal(fake.url, "audience\n", "paths", "project", "name=garden")
	saysNot(t, out, "\x1b", "\r", "\u202e", "\nFine: b")
}

func TestAnUndoWithSeveralAnswersLeadsToTheSameCommandAndPage(t *testing.T) {
	found := way{Path: "resource", Answers: answers{"use": several("a,b"), "name": one("it is; rm")}}
	if want := "atrium paths resource 'name=it is; rm' use=a,b"; found.command() != want {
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
