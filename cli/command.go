package main

import (
	"errors"
	"maps"
	"net/url"
	"regexp"
	"slices"
	"strings"
)

var isPlain = regexp.MustCompile(`^[\w@%+=:,./-]+$`)

func quoted(text string) string {
	if isPlain.MatchString(text) {
		return text
	}
	return "'" + strings.ReplaceAll(text, "'", `'\''`) + "'"
}

func command(words ...string) verbatim {
	parts := []string{"atrium"}
	for _, word := range words {
		if word == "" || strings.ContainsFunc(word, func(sign rune) bool { return !isVisible(sign) }) {
			break
		}
		parts = append(parts, quoted(word))
	}
	return verbatim(strings.Join(parts, " "))
}

func (w way) command() verbatim {
	words := []string{"paths", w.Path}
	for _, key := range slices.Sorted(maps.Keys(w.Answers)) {
		words = append(words, key+"="+w.Answers[key].String())
	}
	return command(words...)
}

func (w way) suggestion() string { return clean(w.Text) + ": " + string(w.command()) }

func followCommand(id string) verbatim { return command("changes", id) }

func (w way) page(address string) string {
	search := url.Values{}
	for key, answer := range w.Answers {
		if !answer.isList {
			search.Set(key, answer.String())
			continue
		}
		key += "[]"
		search[key] = answer.texts
		if len(answer.texts) == 0 {
			search.Set(key, "")
		}
	}
	page := address + "/paths/" + url.PathEscape(w.Path)
	if len(search) > 0 {
		page += "?" + search.Encode()
	}
	return page
}

func answersIn(args []string) (answers, error) {
	given := answers{}
	for _, arg := range args {
		key, value, isAnswer := strings.Cut(arg, "=")
		if !isAnswer || key == "" {
			return nil, errors.New(usage)
		}
		if _, isTwice := given[key]; isTwice {
			return nil, errors.New("Answer " + key + " once. Several answers go together, with a comma between them")
		}
		given[key] = single(value)
	}
	return given, nil
}
