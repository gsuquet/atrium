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

func (w way) command() string {
	parts := []string{"atrium", "paths", quoted(w.Path)}
	for _, key := range slices.Sorted(maps.Keys(w.Answers)) {
		parts = append(parts, quoted(key+"="+w.Answers[key].String()))
	}
	return strings.Join(parts, " ")
}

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
		given[key] = one(value)
	}
	return given, nil
}
