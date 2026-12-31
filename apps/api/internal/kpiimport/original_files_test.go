package kpiimport

import (
	"context"
	"errors"
	"fmt"
	"io"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"
)

func TestActivityTitle(t *testing.T) {
	filler := strings.Repeat("kata ", 60)
	for _, c := range []struct {
		name, in, want string
		shortened      bool
	}{
		{"short text stays", "Membuka toko. Menyapu lantai.", "Membuka toko. Menyapu lantai.", false},
		{"first sentence", "Membuka toko lebih pagi. " + filler, "Membuka toko lebih pagi.", true},
		{"an abbreviation is not a sentence", "No. 1 membuka toko lebih pagi. " + filler, "No. 1 membuka toko lebih pagi.", true},
	} {
		got, shortened := activityTitle(c.in)
		if got != c.want || shortened != c.shortened {
			t.Errorf("%s: %q %v", c.name, got, shortened)
		}
	}
	got, shortened := activityTitle(filler)
	if !shortened || runes(got) > maxNameLen || !strings.HasSuffix(got, "kata…") {
		t.Errorf("cut at a word: %q", got)
	}
	if again, _ := activityTitle(strings.Repeat("a", maxNameLen+50)); runes(again) != maxNameLen {
		t.Errorf("one long word: %d runes", runes(again))
	}
}

func TestSplitPeopleAndTitles(t *testing.T) {
	for in, want := range map[string][]string{
		"Sari":                     {"sari"},
		"Mas Bima & Mbak Sari":     {"bima", "sari"},
		"Sari, Pak Bima dan Wulan": {"sari", "bima", "wulan"},
		"sari@example.test; Bima":  {"sari@example.test", "bima"},
		"Dandi":                    {"dandi"},
		"Masitoh & Ibun":           {"masitoh", "ibun"},
		" & , ":                    nil,
	} {
		var got []string
		for _, p := range splitPeople(in) {
			got = append(got, withoutPersonTitle(p))
		}
		if !slices.Equal(got, want) {
			t.Errorf("%q = %q, want %q", in, got, want)
		}
	}
}

func TestCodeAndNumberInFrontOfAName(t *testing.T) {
	for in, want := range map[string]struct {
		code   string
		number int
	}{
		"K03: Roti terjual":   {"k3", 3},
		"K3 Roti terjual":     {"k3", 3},
		"G1. Toko ramai":      {"g1", 1},
		"1. Roti terjual":     {"", 1},
		"240 roti terjual":    {"", 0},
		"Q1 penjualan naik":   {"", 1},
		"Roti K3 terjual":     {"", 0},
		"12 evaluasi bulanan": {"", 0},
	} {
		if code, number := codeOf(in), numberOf(in); code != want.code || number != want.number {
			t.Errorf("%q = %q %d, want %q %d", in, code, number, want.code, want.number)
		}
	}
}

func TestNamedDetailSheetsShareTheRowLimit(t *testing.T) {
	f := excelize.NewFile()
	for i, name := range []string{"KPI Detail Sari", "KPI Detail Bima", "KPI Detail Wulan"} {
		if i == 0 {
			_ = f.SetSheetName("Sheet1", name)
		} else {
			_, _ = f.NewSheet(name)
		}
		sw, err := f.NewStreamWriter(name)
		if err != nil {
			t.Fatal(err)
		}
		_ = sw.SetRow("A1", []any{"No", "Objective", "KPI"})
		for r := 2; r <= MaxRowsPerSheet/2+100; r++ {
			ax, _ := excelize.CoordinatesToCellName(1, r)
			_ = sw.SetRow(ax, []any{r, "O", name + strconv.Itoa(r)})
		}
		_ = sw.Flush()
	}
	buf, _ := f.WriteToBuffer()
	wb, err := readWorkbook(context.Background(), buf.Bytes(), SheetKPIDetail)
	if err != nil {
		t.Fatal(err)
	}
	if len(wb.namedDetails) != 2 {
		t.Errorf("read %d sheets, want to stop at the second", len(wb.namedDetails))
	}
	if m := parseFile(wb); !slices.ContainsFunc(m.issues, func(i Issue) bool { return i.Code == codeSheetTooManyRows && i.Severity == SeverityError }) {
		t.Errorf("too_many_rows not reported: %+v", m.issues)
	}
}

func TestMergedCellsAreBounded(t *testing.T) {
	file := rawXLSX(t, "x", func(w io.Writer) {
		_, _ = io.WriteString(w, `</sheetData><mergeCells>`)
		for i := range maxMergedColumnSpans + 2 {
			_, _ = fmt.Fprintf(w, `<mergeCell ref="A%d:A%d"/>`, 2*i+1, 2*i+2)
		}
		_, _ = io.WriteString(w, `</mergeCells><sheetData>`)
	})
	if _, err := readWorkbook(context.Background(), file, SheetKPIDetail); !errors.Is(err, errFileTooBig) {
		t.Fatalf("err = %v, want errFileTooBig", err)
	}
}
