package kpiimport

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"io"
	"runtime"
	"runtime/debug"
	"strings"
	"testing"
	"time"
	"uuid"
)

// rawXLSX builds a minimal workbook with one sheet "KPI Detail" whose
// sheetData rows are written by rows, one shared string sst (when not
// empty) and a percent cell style (s="1").
func rawXLSX(t *testing.T, sst string, rows func(w io.Writer)) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	put := func(name string, write func(w io.Writer)) {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		write(w)
	}
	str := func(s string) func(io.Writer) { return func(w io.Writer) { _, _ = io.WriteString(w, s) } }
	put("[Content_Types].xml", str(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`))
	put("xl/workbook.xml", str(`<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" `+
		`xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>`+
		`<sheet name="KPI Detail" sheetId="1" r:id="rId1"/></sheets></workbook>`))
	put("xl/_rels/workbook.xml.rels", str(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`+
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>`+
		`<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>`+
		`<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`+
		`</Relationships>`))
	put("xl/styles.xml", str(`<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`+
		`<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="10"/></cellXfs></styleSheet>`))
	put("xl/sharedStrings.xml", str(`<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>`+sst+`</t></si></sst>`))
	put("xl/worksheets/sheet1.xml", func(w io.Writer) {
		_, _ = io.WriteString(w, `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`)
		rows(w)
		_, _ = io.WriteString(w, `</sheetData></worksheet>`)
	})
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

// measure runs fn and returns the peak heap growth (sampled every ms) and
// the bytes allocated in total.
func measure(fn func()) (peak, total uint64) {
	defer debug.SetGCPercent(debug.SetGCPercent(10))
	runtime.GC()
	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	base, top, alloc0 := ms.HeapAlloc, ms.HeapAlloc, ms.TotalAlloc
	done, sampled := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(sampled)
		tk := time.NewTicker(time.Millisecond)
		defer tk.Stop()
		for {
			select {
			case <-done:
				return
			case <-tk.C:
				var m runtime.MemStats
				runtime.ReadMemStats(&m)
				top = max(top, m.HeapAlloc)
			}
		}
	}()
	fn()
	close(done)
	<-sampled
	runtime.ReadMemStats(&ms)
	return top - min(base, top), ms.TotalAlloc - alloc0
}

// TestReadWorkbookBoundedMemory: the review's reproductions (SEC-1: a small
// file whose grid repeats one long shared string; SEC-2/PC-2: values only
// right of the kept columns, up to the row-number cap) are rejected or read
// with bounded heap, allocation and time.
func TestReadWorkbookBoundedMemory(t *testing.T) {
	if testing.Short() {
		t.Skip("builds multi-MB workbooks")
	}
	grid := func(rows, cols int) func(io.Writer) {
		return func(w io.Writer) {
			for r := 1; r <= rows; r++ {
				fmt.Fprintf(w, `<row r="%d">`, r)
				for c := 1; c <= cols; c++ {
					fmt.Fprintf(w, `<c r="%s%d" t="s"><v>0</v></c>`, colName(c-1), r)
				}
				_, _ = io.WriteString(w, `</row>`)
			}
		}
	}
	for name, tc := range map[string]struct {
		data       []byte
		wantErr    bool
		maxElapsed time.Duration
	}{
		// SEC-1: 2020 × 40 cells, one 32 000 / 40 000-character shared
		// string (≈ 5 GB once materialised before the kept-bytes budget).
		"shared string grid 32k": {data: rawXLSX(t, strings.Repeat("x", 32000), grid(2020, 40)), wantErr: true},
		"shared string grid 40k": {data: rawXLSX(t, strings.Repeat("y", 40000), grid(2020, 40)), wantErr: true},
		// SEC-2: 100 000 rows with one number at XFD (≈ 227 GB allocated by
		// the excelize-based reader).
		"far column rows": {data: rawXLSX(t, "s", func(w io.Writer) {
			for r := 1; r <= 100000; r++ {
				fmt.Fprintf(w, `<row r="%d"><c r="XFD%d"><v>1</v></c></row>`, r, r)
			}
		})},
		// Blank cells up to the row-number cap and ~60 MB unpacked (the
		// most XML a sheet may have): walked once, nothing kept.
		"blank cells at the size cap": {data: rawXLSX(t, "s", func(w io.Writer) {
			for r := 1; r <= maxScanRows; r++ {
				fmt.Fprintf(w, `<row r="%d">`, r)
				for c := 1; c <= 30; c++ {
					_, _ = io.WriteString(w, `<c s="1"><v></v></c>`)
				}
				_, _ = io.WriteString(w, `</row>`)
			}
		})},
		// PC-2: 10 000 rows × 120 percent-formatted cells right of column 40.
		"wide percent rows": {data: rawXLSX(t, "s", func(w io.Writer) {
			for r := 1; r <= 10000; r++ {
				fmt.Fprintf(w, `<row r="%d">`, r)
				for c := maxCols + 1; c <= maxCols+120; c++ {
					fmt.Fprintf(w, `<c r="%s%d" s="1"><v>0.5</v></c>`, colName(c-1), r)
				}
				_, _ = io.WriteString(w, `</row>`)
			}
		})},
	} {
		t.Run(name, func(t *testing.T) {
			var err error
			start := time.Now()
			peak, total := measure(func() { _, err = readWorkbook(context.Background(), tc.data, SheetKPIDetail) })
			elapsed := time.Since(start)
			if tc.wantErr != isFileInvalid(err) || (!tc.wantErr && err != nil) {
				t.Fatalf("err = %v (want file invalid: %v)", err, tc.wantErr)
			}
			t.Logf("upload %d KiB: peak heap growth %d MiB, allocated %d MiB, %v", len(tc.data)>>10, peak>>20, total>>20, elapsed)
			if peak > 64<<20 {
				t.Errorf("heap grew %d MiB (> 64 MiB)", peak>>20)
			}
			if total > 2<<30 {
				t.Errorf("allocated %d MiB (> 2 GiB)", total>>20)
			}
			if elapsed > 20*time.Second { // race detector: ~10× slower
				t.Errorf("took %v", elapsed)
			}
		})
	}
}

// PC-2: the commit uses the workbook parsed by Preparse (before the
// idempotency transaction) when it gets the same bytes; other bytes are
// read again, and without a principal Preparse parses nothing.
func TestPreparsedWorkbook(t *testing.T) {
	file := rawXLSX(t, "s", func(io.Writer) {})
	want := &workbook{}
	ctx := context.WithValue(context.Background(), preparsedKey{}, &preparsed{file: bytes.Clone(file), wb: want})
	if wb, err := parsedFor(ctx, file); err != nil || wb != want {
		t.Fatalf("same bytes: wb=%p err=%v", wb, err)
	}
	if wb, err := parsedFor(ctx, []byte("not a zip")); wb == want || !isFileInvalid(err) {
		t.Fatalf("other bytes: wb=%p err=%v", wb, err)
	}
	if got := Preparse(context.Background(), uuid.UUID{1}, file); got.Value(preparsedKey{}) != nil {
		t.Fatal("parsed without a principal")
	}
}
