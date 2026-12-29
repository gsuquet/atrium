package main

import (
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strings"
)

var errNothingChanged = errors.New("Nothing changed")

type walk struct {
	*cli
	way
	hasChanged bool
}

func (c *cli) walk(path string, given answers) error {
	w := &walk{cli: c, way: way{Path: path, Answers: given}}
	found, err := w.prepare()
	for err == nil && found != nil {
		if !c.isPerson {
			return w.report(found)
		}
		found, err = w.next(found)
	}
	return err
}

func (w *walk) address(step string) string {
	return "paths/" + url.PathEscape(w.Path) + "/" + step
}

func (w *walk) prepare() (*preparation, error) {
	for {
		var found preparation
		err := w.post(w.address("prepare"), pressing{Answers: w.Answers}, &found)
		var missing notThere
		if errors.As(err, &missing) {
			return nil, fmt.Errorf("Atrium has no path called %s. See them all: atrium paths", w.Path)
		}
		if err != nil {
			return nil, err
		}
		if !w.asLists(found.Questions) && !w.leavesOut(&found) {
			return &found, nil
		}
	}
}

func (w *walk) asLists(questions []question) bool {
	isNew := false
	for _, asked := range questions {
		answer, isGiven := w.Answers[asked.Key]
		if asked.Several && isGiven && !answer.isList {
			w.Answers[asked.Key] = several(answer.String())
			isNew = true
		}
	}
	return isNew
}

func (w *walk) leavesOut(found *preparation) bool {
	if !w.hasChanged || found.State != "blocked" || found.Shown != nil || len(found.Questions) == 0 {
		return false
	}
	before := len(w.Answers)
	for key := range w.Answers {
		if found.question(key) == nil {
			delete(w.Answers, key)
		}
	}
	return len(w.Answers) < before
}

func (p *preparation) question(key string) *question {
	index := slices.IndexFunc(p.Questions, func(asked question) bool { return asked.Key == key })
	if index < 0 {
		return nil
	}
	return &p.Questions[index]
}

func (p *preparation) wrong() []question {
	var found []question
	for _, asked := range p.Questions {
		if asked.Fault != "" {
			found = append(found, asked)
		}
	}
	return found
}

func (w *walk) report(found *preparation) error {
	switch found.State {
	case "ready":
		w.check(found)
		w.line("Nothing changed yet. A person presses, in a terminal or on the website:")
		w.line("  %s", w.command())
		w.line("  %s", w.page(w.url))
		return nil
	case "blocked":
		w.check(found)
		return found.Obstacle
	default:
		w.line("%s", found.Name)
		var missing []string
		for _, asked := range found.wrong() {
			w.line("")
			w.explain(asked)
			w.line("  %s", asked.Fault)
			missing = append(missing, asked.Key+"=…")
		}
		return errors.New("Answer this first: " + strings.Join(missing, " "))
	}
}

func (w *walk) next(found *preparation) (*preparation, error) {
	switch found.State {
	case "ready":
		w.check(found)
		return w.press(found)
	case "blocked":
		w.check(found)
		if len(found.Questions) == 0 {
			return nil, found.Obstacle
		}
		w.lines(found.Obstacle.Error())
		return w.change(found)
	}
	wrong := found.wrong()
	if len(wrong) == 0 {
		return nil, fmt.Errorf("%w in a way that the CLI knows", errNoAnswer)
	}
	return w.answer(wrong[0])
}

func (w *walk) check(found *preparation) {
	w.line("")
	w.line("%s", found.Name)
	var rows [][]string
	for _, asked := range found.Questions {
		rows = append(rows, []string{asked.Key + "=" + asked.Value.String(), sentenceOf(asked)})
	}
	w.table("  ", rows)
	seen := found.Shown
	if seen == nil {
		return
	}
	w.line("")
	w.line("%s", seen.Summary)
	w.facts(seen.Changes)
	for _, one := range seen.Checks {
		if one.State == "ok" {
			w.line("  Fine: %s", one.Text)
		} else {
			w.line("  Stops here: %s", one.Text)
		}
	}
	for _, warning := range seen.Warnings {
		w.line("  Look out: %s", warning)
	}
	if seen.Undo.Never != "" {
		w.line("  You cannot undo this in Atrium. %s", seen.Undo.Never)
	} else if found.State == "ready" {
		w.line("  You can undo it afterwards: %s", sentence(seen.Undo.Text))
	}
	w.line("")
}

func sentenceOf(asked question) string {
	var texts []string
	for _, value := range asked.Value.texts {
		for _, one := range asked.Choices {
			if one.Value == value && one.Text != value {
				texts = append(texts, one.Text)
			}
		}
	}
	if len(texts) == 0 {
		return asked.Label
	}
	return labelled(asked.Label, strings.Join(texts, ", "))
}

func (w *walk) explain(asked question) {
	w.line("%s", asked.Label)
	if asked.Hint != "" {
		w.line("  %s", asked.Hint)
	}
	w.choices(asked.Choices)
	if len(asked.Refused) > 0 {
		w.line("  Not possible:")
		w.choices(asked.Refused)
	}
}

func (w *walk) choices(all []choice) {
	var rows [][]string
	for _, one := range all {
		link := ""
		if one.Link != "" {
			link = "https://" + one.Link
		}
		rows = append(rows, []string{one.Value, sentences(one.Text, one.Hint, one.Why, one.Cost) + strings.TrimRight(" "+link, " ")})
	}
	w.table("  ", rows)
}

func (w *walk) read(prompt string) (string, error) {
	w.write(printable(prompt) + " ")
	if w.err != nil {
		return "", w.err
	}
	text, err := w.typed.ReadString('\n')
	if err != nil {
		w.line("")
		return "", errNothingChanged
	}
	return strings.TrimSpace(text), nil
}

func (w *walk) answer(asked question) (*preparation, error) {
	w.line("")
	w.explain(asked)
	if asked.Several {
		w.line("  For several, separate them with a comma.")
	}
	if asked.Given && asked.Fault != "" {
		w.line("  %s", asked.Fault)
	}
	prompt := asked.Key + ":"
	if asked.Fault == "" {
		prompt = asked.Key + " [" + asked.Value.String() + "]:"
	}
	for {
		typed, err := w.read(prompt)
		if err != nil {
			return nil, err
		}
		if typed != "" {
			w.Answers[asked.Key] = asked.meant(typed)
		} else if asked.Fault != "" {
			w.line("  %s", asked.Fault)
			continue
		} else {
			w.Answers[asked.Key] = asked.Value
		}
		w.hasChanged = true
		return w.prepare()
	}
}

func (q question) meant(typed string) words {
	if !q.Several {
		return one(q.choiceFor(typed))
	}
	found := several(typed)
	for index, item := range found.texts {
		found.texts[index] = q.choiceFor(item)
	}
	return found
}

func (q question) choiceFor(typed string) string {
	all := slices.Concat(q.Choices, q.Refused)
	matches := []func(choice) bool{
		func(one choice) bool { return one.Value == typed },
		func(one choice) bool {
			return strings.EqualFold(one.Text, typed) || strings.EqualFold(one.Value, typed)
		},
		func(one choice) bool { return strings.HasPrefix(one.Value, typed) },
	}
	for _, isMeant := range matches {
		var found []string
		for _, one := range all {
			if isMeant(one) {
				found = append(found, one.Value)
			}
		}
		if len(found) == 1 {
			return found[0]
		}
	}
	return typed
}

func (w *walk) change(found *preparation) (*preparation, error) {
	for {
		typed, err := w.read("Type a word before = to change that answer, or nothing to stop:")
		if err != nil {
			return nil, err
		}
		if typed == "" {
			return nil, errNothingChanged
		}
		if asked := found.question(typed); asked != nil {
			return w.answer(*asked)
		}
	}
}

func (w *walk) press(found *preparation) (*preparation, error) {
	toType := found.Shown.ToType
	word := toType
	if word == "" {
		word = "yes"
	}
	for {
		typed, err := w.read("Type " + word + " to go on, a word before = to change that answer, or nothing to stop:")
		if err != nil {
			return nil, err
		}
		if typed == "" {
			return nil, errNothingChanged
		}
		if typed != word {
			if asked := found.question(typed); asked != nil {
				return w.answer(*asked)
			}
			if toType == "" {
				continue
			}
		}
		sent := pressing{Answers: w.Answers, Seen: found.Seen}
		if toType != "" {
			sent.Typed = typed
		}
		var answer pressAnswer
		if err := w.post(w.address("press"), sent, &answer); err != nil {
			return nil, w.lost(err)
		}
		switch answer.Outcome {
		case "saved":
			w.line("")
			w.line("Saved. You can stop looking at any moment, and follow it again: %s", followCommand(answer.Run))
			return nil, w.follow(answer.Run)
		case "look-again":
			w.line("")
			w.line("Something changed since you looked. Nothing of yours was saved. Look at it again.")
			return answer.Preparation, nil
		case "confirm":
			return nil, fmt.Errorf("Nothing changed. This needs your passkey, and only a browser can use it. Press there:\n%s", w.page(w.url))
		case "refused":
			if typed == word {
				return nil, answer.Obstacle
			}
			w.lines(answer.Obstacle.Error())
		default:
			return nil, w.lost(errNoAnswer)
		}
	}
}

func (w *walk) lost(err error) error {
	if !isSilent(err) {
		return err
	}
	return errors.New("Atrium does not answer. It may be saved already. Look before you press again: atrium changes")
}
