package main

import (
	"fmt"
	"io"
	"strings"
	"text/tabwriter"
	"unicode"
)

type screen struct {
	out io.Writer
	err error
}

func printable(text string) string {
	return strings.Map(func(sign rune) rune {
		if unicode.IsPrint(sign) {
			return sign
		}
		return '?'
	}, text)
}

func (s *screen) write(text string) {
	if s.err == nil {
		_, s.err = io.WriteString(s.out, text)
	}
}

func (s *screen) line(format string, args ...any) {
	s.write(printable(fmt.Sprintf(format, args...)) + "\n")
}

func (s *screen) lines(text string) {
	for line := range strings.SplitSeq(text, "\n") {
		s.line("%s", line)
	}
}

func (s *screen) table(indent string, rows [][]string) {
	var text strings.Builder
	table := tabwriter.NewWriter(&text, 0, 0, 2, ' ', 0)
	for _, cells := range rows {
		for index, cell := range cells {
			cells[index] = printable(cell)
		}
		_, _ = fmt.Fprintln(table, indent+strings.Join(cells, "\t"))
	}
	_ = table.Flush()
	s.write(text.String())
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
	if strings.HasSuffix(label, "?") {
		return label + " " + text
	}
	return label + ": " + text
}
