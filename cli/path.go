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
	known map[string]bool
	told  map[string]string
	saved string
}

func (c *cli) walk(path string, given answers) error {
	w := &walk{cli: c, way: way{Path: path, Answers: given}, known: map[string]bool{}, told: map[string]string{}}
	found, err := w.prepare()
	if err != nil {
		return err
	}
	if !c.isPerson {
		return w.report(found)
	}
	c.listen()
	for err == nil && w.saved == "" {
		found, err = w.next(found)
	}
	if err != nil {
		return err
	}
	c.line("")
	c.line("Saved. You can stop looking at any moment, and follow it again: %s", followCommand(w.saved))
	return c.follow(w.saved)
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
			return nil, fmt.Errorf("Atrium has no path called %s. See them all: atrium paths", clean(w.Path))
		}
		if err == nil && !found.isWhole() {
			err = errNotUnderstood
		}
		if err != nil {
			return nil, err
		}
		if !w.asLists(found.Questions) && !w.leavesOut(&found) {
			return &found, nil
		}
	}
}

func (p *preparation) isWhole() bool {
	switch p.State {
	case "ready":
		return p.Shown != nil && p.Seen != ""
	case "blocked":
		return p.Obstacle != nil
	default:
		return len(p.wrong()) > 0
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
	for _, asked := range found.Questions {
		w.known[asked.Key] = true
	}
	if found.State != "blocked" || found.Shown != nil || len(found.Questions) == 0 {
		return false
	}
	isNew := false
	for key, answer := range w.Answers {
		if w.known[key] && found.question(key) == nil {
			delete(w.Answers, key)
			w.line("Left out, because Atrium does not need it now: %s", key+"="+answer.String())
			isNew = true
		}
	}
	return isNew
}

func (p *preparation) question(key string) *question {
	index := slices.IndexFunc(p.Questions, func(asked question) bool { return asked.Key == key })
	if index < 0 {
		return nil
	}
	return &p.Questions[index]
}

func (p *preparation) wrong() []question {
	return slices.DeleteFunc(slices.Clone(p.Questions), func(asked question) bool { return asked.Fault == "" })
}

func (w *walk) report(found *preparation) error {
	switch found.State {
	case "ready":
		w.show(found)
		w.line("Nothing changed yet. A person presses, in a terminal or on the website:")
		w.line("  %s", w.command())
		w.line("  %s", w.page(w.url))
		return nil
	case "blocked":
		w.show(found)
		return found.Obstacle
	}
	w.chosen(found)
	var missing []string
	for _, asked := range found.wrong() {
		w.line("")
		w.explain(asked)
		w.line("  %s", asked.Fault)
		missing = append(missing, asked.Key+"=…")
	}
	return errors.New("Answer this first: " + strings.Join(missing, " "))
}

func (w *walk) next(found *preparation) (*preparation, error) {
	switch found.State {
	case "ready":
		w.show(found)
		return w.press(found)
	case "blocked":
		w.show(found)
		if len(found.Questions) == 0 {
			return nil, found.Obstacle
		}
		return w.unblock(found)
	}
	w.chosen(found)
	return w.answer(found, found.wrong()[0])
}

func (w *walk) chosen(found *preparation) {
	w.line("")
	w.line("%s", found.Name)
	var rows [][]string
	for _, asked := range found.Questions {
		value := asked.Value.String()
		if asked.Fault == "" && !asked.Given && w.told[asked.Key] != value {
			w.told[asked.Key] = value
			rows = append(rows, asked.row())
		}
	}
	if len(rows) > 0 {
		w.line("Already chosen for you:")
		w.table("  ", rows)
	}
}

func (w *walk) show(found *preparation) {
	w.line("")
	w.line("%s", found.Name)
	var rows [][]string
	for _, asked := range found.Questions {
		rows = append(rows, asked.row())
	}
	w.table("  ", rows)
	w.line("")
	seen := found.Shown
	if seen == nil {
		return
	}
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

func (q question) row() []string {
	var texts []string
	for _, value := range q.Value.texts {
		for _, one := range q.Choices {
			if one.Value == value && one.Text != value {
				texts = append(texts, one.Text)
			}
		}
	}
	return []string{q.Key + "=" + q.Value.String(), labelled(q.Label, strings.Join(texts, ", "))}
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
		text, link := one.Text, ""
		if text == one.Value {
			text = ""
		}
		if one.Link != "" {
			link = "https://" + one.Link
		}
		rows = append(rows, []string{one.Value, strings.TrimSpace(sentences(text, one.Hint, one.Why, one.Cost) + " " + link)})
	}
	w.table("  ", rows)
}

func (w *walk) goOn(err error) error {
	if len(w.Answers) == 0 {
		return err
	}
	return fmt.Errorf("%w\nGo on from here: %s", err, w.command())
}

func (w *walk) prepareAgain() (*preparation, error) {
	found, err := w.prepare()
	if err != nil {
		return nil, w.goOn(err)
	}
	return found, nil
}

func (w *walk) answer(found *preparation, asked question) (*preparation, error) {
	w.line("")
	w.explain(asked)
	if asked.Several {
		w.line("  For several, separate them with a comma.")
	}
	if asked.Given && asked.Fault != "" {
		w.line("  %s", asked.Fault)
	}
	prompt := asked.Key + ": "
	if asked.Fault == "" {
		prompt = asked.Key + " [" + asked.Value.String() + "]: "
	}
	for {
		typed, err := w.hear(prompt)
		if err != nil {
			return nil, w.goOn(err)
		}
		if typed != "" {
			if key, _, isChange := strings.Cut(typed, "="); isChange && (found.question(key) != nil || w.hasGiven(key)) {
				now, isUnderstood, err := w.changeAnswer(found, typed)
				if isUnderstood {
					return now, err
				}
				continue
			}
			w.Answers[asked.Key] = asked.meant(typed)
			return w.prepareAgain()
		}
		if asked.Fault == "" {
			return found, nil
		}
		w.line("  %s", asked.Fault)
	}
}

func (w *walk) hasGiven(key string) bool {
	_, isGiven := w.Answers[key]
	return isGiven
}

func (w *walk) changeAnswer(found *preparation, typed string) (now *preparation, isUnderstood bool, err error) {
	key, value, isChange := strings.Cut(typed, "=")
	if !isChange {
		w.line("To change an answer, type its word and =")
		return nil, false, nil
	}
	asked := found.question(key)
	switch {
	case asked != nil && value == "":
		now, err = w.answer(found, *asked)
		return now, true, err
	case asked != nil:
		w.Answers[key] = asked.meant(value)
	case w.hasGiven(key) && value == "":
		delete(w.Answers, key)
	default:
		w.line("Nothing here is called %s", key)
		return nil, false, nil
	}
	now, err = w.prepareAgain()
	return now, true, err
}

func (q question) meant(typed string) words {
	if !q.Several {
		return single(q.choiceFor(typed))
	}
	found := several(typed)
	for index, item := range found.texts {
		found.texts[index] = q.choiceFor(item)
	}
	return found
}

func (q question) choiceFor(typed string) string {
	matches := []func(choice) bool{
		func(one choice) bool { return one.Value == typed },
		func(one choice) bool {
			return strings.EqualFold(one.Text, typed) || strings.EqualFold(one.Value, typed)
		},
	}
	for _, isMeant := range matches {
		var found []string
		for _, one := range slices.Concat(q.Choices, q.Refused) {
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

func (w *walk) unblock(found *preparation) (*preparation, error) {
	w.lines(found.Obstacle.Error())
	for key := range w.Answers {
		if found.question(key) == nil {
			w.line("Type %s to leave it out", key+"=")
		}
	}
	for {
		typed, err := w.hear("Type a word and = (such as " + found.Questions[0].Key + "=) to change an answer, or nothing to stop: ")
		if err != nil || typed == "" {
			return nil, w.goOn(errNothingChanged)
		}
		if now, isUnderstood, err := w.changeAnswer(found, typed); isUnderstood {
			return now, err
		}
	}
}

func (w *walk) press(found *preparation) (*preparation, error) {
	word := found.Shown.ToType
	hasName := word != ""
	if !hasName {
		word = "yes"
	}
	prompt := "Type " + word + " to go on, "
	if len(found.Questions) > 0 {
		prompt += "a word and = (such as " + found.Questions[0].Key + "=) to change an answer, "
	}
	prompt += "or nothing to stop: "
	for {
		w.forgetWhatWasTyped()
		typed, err := w.hear(prompt)
		if err != nil || typed == "" {
			return nil, w.goOn(errNothingChanged)
		}
		if typed != word && (!hasName || strings.Contains(typed, "=")) {
			now, isUnderstood, err := w.changeAnswer(found, typed)
			if isUnderstood {
				return now, err
			}
			continue
		}
		sent := pressing{Answers: w.Answers, Seen: found.Seen}
		if hasName {
			sent.Typed = typed
		}
		w.line("Saving…")
		now, err := w.send(sent)
		var refused *obstacle
		if hasName && typed != word && errors.As(err, &refused) && !refused.Silent {
			w.lines(refused.Error())
			continue
		}
		return now, err
	}
}

func (w *walk) send(sent pressing) (*preparation, error) {
	var answer pressAnswer
	if err := w.post(w.address("press"), sent, &answer); err != nil {
		if errors.As(err, &notSent{}) {
			return nil, w.goOn(fmt.Errorf("%w.\n%w", errNothingChanged, err))
		}
		if isSilent(err) {
			return nil, w.lost()
		}
		return nil, w.goOn(err)
	}
	switch {
	case answer.Outcome == "saved" && answer.Run != "":
		w.saved = answer.Run
		return nil, nil
	case answer.Outcome == "look-again" && answer.Preparation != nil && answer.Preparation.isWhole():
		w.line("")
		w.line("Something changed since you looked. Nothing of yours was saved. Look at it again.")
		return answer.Preparation, nil
	case answer.Outcome == "confirm":
		return nil, fmt.Errorf("Nothing changed. This needs your passkey, and only a browser can use it. Press there:\n%s", w.page(w.url))
	case answer.Outcome == "refused" && answer.Obstacle != nil:
		return nil, w.goOn(answer.Obstacle)
	}
	return nil, w.lost()
}

func (w *walk) lost() error {
	return w.goOn(errors.New("Atrium does not answer. It may be saved already. Look before you press again: atrium changes"))
}
