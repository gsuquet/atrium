package main

import (
	"fmt"
	"io"
	"strings"
	"text/tabwriter"
	"unicode"
)

const (
	longestText = 600
	mostRows    = 1000
	blankSign   = '\u2800'
)

type screen struct {
	out io.Writer
	err error
}

type verbatim string

func isVisible(sign rune) bool {
	return unicode.IsPrint(sign) && sign != blankSign &&
		!unicode.In(sign, unicode.Other_Default_Ignorable_Code_Point, unicode.Variation_Selector)
}

func printable(text string) string {
	return strings.Map(func(sign rune) rune {
		if isVisible(sign) {
			return sign
		}
		return '?'
	}, text)
}

func clean(text string) string {
	signs := []rune(strings.Join(strings.Fields(printable(text)), " "))
	if len(signs) > longestText {
		return string(signs[:longestText]) + "…"
	}
	return string(signs)
}

func (s *screen) write(text string) {
	if s.err == nil {
		_, s.err = io.WriteString(s.out, text)
	}
}

func (s *screen) line(format string, args ...any) {
	for index, arg := range args {
		if text, isText := arg.(string); isText {
			args[index] = clean(text)
		}
	}
	s.write(fmt.Sprintf(format, args...) + "\n")
}

func (s *screen) lines(text string) {
	for line := range strings.SplitSeq(text, "\n") {
		s.write(printable(line) + "\n")
	}
}

func (s *screen) table(indent string, rows [][]string) {
	var text strings.Builder
	table := tabwriter.NewWriter(&text, 0, 0, 2, ' ', 0)
	for _, cells := range rows[:min(len(rows), mostRows)] {
		for index, cell := range cells {
			cells[index] = clean(cell)
		}
		_, _ = fmt.Fprintln(table, indent+strings.Join(cells, "\t"))
	}
	_ = table.Flush()
	for line := range strings.Lines(text.String()) {
		s.write(strings.TrimRight(line, " \n") + "\n")
	}
	if len(rows) > mostRows {
		s.line("%s%d more", verbatim(indent), len(rows)-mostRows)
	}
}

func (s *screen) facts(all []row) {
	var rows [][]string
	for _, one := range all {
		rows = append(rows, []string{one.Name, one.Value})
	}
	s.table("  ", rows)
}

func sentence(text string) string {
	if text == "" || strings.ContainsAny(text[len(text)-1:], ".!?") {
		return text
	}
	return text + "."
}

func sentences(texts ...string) string {
	var found []string
	for _, text := range texts {
		if text != "" {
			found = append(found, sentence(text))
		}
	}
	return strings.Join(found, " ")
}

func labelled(label, text string) string {
	if text == "" || strings.HasSuffix(label, "?") {
		return strings.TrimSpace(label + " " + text)
	}
	return label + ": " + text
}
