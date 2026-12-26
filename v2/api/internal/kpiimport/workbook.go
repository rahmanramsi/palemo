package kpiimport

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"io"
	"path"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

const (
	maxZipEntries         = 2000
	maxUnzippedBytes      = 64 << 20
	maxSharedStringsBytes = 16 << 20
	maxSheets             = 50
	maxCols               = 40
	maxScanRows           = 100000
	maxCellBytes          = 32 << 10
	maxKeptBytes          = 16 << 20
	ctxCheckRows          = 256
	maxHeaderAndTitleRows = 20
	maxMergedColumnSpans  = MaxRowsPerSheet * maxCols
	maxSheetNameLen       = 64
)

var encryptedOrLegacyXLSMagic = []byte{0xD0, 0xCF, 0x11, 0xE0}

var (
	errFileInvalid = apperr.New(apperr.ErrValidation, CodeImportFileInvalid,
		"The file is not a readable .xlsx workbook.")
	errFileEncrypted = apperr.New(apperr.ErrValidation, CodeImportFileEncrypted,
		"The file is encrypted or in the old .xls format; save it as an unprotected .xlsx workbook.")
	errFileTooBig = apperr.New(apperr.ErrValidation, CodeImportFileTooBig,
		"The workbook is too large when unpacked.")
)

type cell struct {
	raw string
	pct bool
}

func (c cell) blank() bool { return strings.TrimSpace(c.raw) == "" }

func (c cell) percentFormatted() bool {
	return c.pct && !strings.HasSuffix(strings.TrimSpace(c.raw), "%")
}

type sheet struct {
	name     string
	rows     [][]cell
	overflow bool
	merged   map[int][]rowSpan
}

type rowSpan struct{ first, last int }

func (s *sheet) mergedFrom(row, col int) (int, bool) {
	spans := s.merged[col]
	i := sort.Search(len(spans), func(i int) bool { return spans[i].last >= row })
	if i == len(spans) || row <= spans[i].first {
		return 0, false
	}
	return spans[i].first, true
}

func (s *sheet) sortMerged() {
	for _, spans := range s.merged {
		slices.SortFunc(spans, func(a, b rowSpan) int { return a.first - b.first })
	}
}

func (s *sheet) contentRows() int {
	n := 0
	for i := range s.rows {
		if !s.blankRow(i) {
			n++
		}
	}
	return n
}

func (s *sheet) atOrMerged(row, col int) cell {
	c := s.at(row, col)
	if !c.blank() {
		return c
	}
	if top, ok := s.mergedFrom(row, col); ok {
		return s.at(top, col)
	}
	return c
}

func (s *sheet) at(row, col int) cell {
	if row < 0 || row >= len(s.rows) || col < 0 || col >= len(s.rows[row]) {
		return cell{}
	}
	return s.rows[row][col]
}

func (s *sheet) blankRow(row int) bool {
	if row < 0 || row >= len(s.rows) {
		return true
	}
	for _, c := range s.rows[row] {
		if !c.blank() {
			return false
		}
	}
	return true
}

type workbook struct {
	sheets       map[string]*sheet
	namedDetails []*sheet
	ignored      []string
}

var namedDetailPrefix = strings.ToLower(SheetKPIDetail) + " "

func isNamedDetail(name string) bool {
	return strings.HasPrefix(norm(name), namedDetailPrefix)
}

func precheck(b []byte) (*zip.Reader, error) {
	if bytes.HasPrefix(b, encryptedOrLegacyXLSMagic) {
		return nil, errFileEncrypted
	}
	if !bytes.HasPrefix(b, []byte("PK\x03\x04")) {
		return nil, errFileInvalid
	}
	zr, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, errFileInvalid
	}
	if len(zr.File) > maxZipEntries {
		return nil, errFileTooBig
	}
	var total uint64
	hasWorkbook := false
	for _, f := range zr.File {
		total += f.UncompressedSize64
		name := strings.ToLower(f.Name)
		switch name {
		case "xl/workbook.xml":
			hasWorkbook = true
		case "xl/sharedstrings.xml":
			if f.UncompressedSize64 > maxSharedStringsBytes {
				return nil, errFileTooBig
			}
		}
	}
	if total > maxUnzippedBytes {
		return nil, errFileTooBig
	}
	if !hasWorkbook {
		return nil, errFileInvalid
	}
	return zr, nil
}

type xlsxReader struct {
	files    map[string]*zip.File
	sst      []string
	pctStyle []bool
	kept     int
}

func readWorkbook(ctx context.Context, b []byte, want ...string) (*workbook, error) {
	zr, err := precheck(b)
	if err != nil {
		return nil, err
	}
	r := &xlsxReader{files: make(map[string]*zip.File, len(zr.File))}
	for _, f := range zr.File {
		r.files[strings.ToLower(f.Name)] = f
	}
	sheets, err := r.sheetList()
	if err != nil {
		return nil, err
	}
	rels, err := r.relationships("xl/_rels/workbook.xml.rels")
	if err != nil {
		return nil, err
	}
	wb := &workbook{sheets: map[string]*sheet{}}
	loaded := false
	load := func(sh sheetRef, name string) (*sheet, error) {
		target, ok := rels[sh.rid]
		if !ok || r.files[target.path] == nil {
			return nil, errFileInvalid
		}
		if !loaded {
			if err := r.loadSharedStrings(rels); err != nil {
				return nil, err
			}
			if err := r.loadStyles(rels); err != nil {
				return nil, err
			}
			loaded = true
		}
		s, err := r.readSheet(ctx, target.path)
		if err != nil {
			return nil, err
		}
		s.name = name
		return s, nil
	}
	for _, w := range want {
		for _, sh := range sheets {
			if !strings.EqualFold(strings.TrimSpace(sh.name), w) {
				continue
			}
			s, err := load(sh, w)
			if err != nil {
				return nil, err
			}
			wb.sheets[w] = s
			break
		}
	}
	if !slices.Contains(want, SheetKPIDetail) {
		return wb, nil
	}
	rowsRead := 0
	for _, sh := range sheets {
		if !isNamedDetail(sh.name) {
			continue
		}
		name := cut(strings.TrimSpace(sh.name), maxSheetNameLen)
		if wb.sheets[SheetKPIDetail] != nil {
			wb.ignored = append(wb.ignored, name)
			continue
		}
		s, err := load(sh, name)
		if err != nil {
			return nil, err
		}
		wb.namedDetails = append(wb.namedDetails, s)
		rowsRead += s.contentRows()
		if s.overflow {
			break
		}
		if rowsRead > MaxRowsPerSheet+maxHeaderAndTitleRows {
			s.overflow = true
			break
		}
	}
	return wb, nil
}

func mergedColumnSpan(ref string) (col int, span rowSpan, ok bool) {
	from, to, found := strings.Cut(ref, ":")
	if !found {
		return 0, rowSpan{}, false
	}
	rowOf := func(a string) int {
		n, err := strconv.Atoi(strings.TrimLeft(strings.ToUpper(a), "ABCDEFGHIJKLMNOPQRSTUVWXYZ"))
		if err != nil {
			return 0
		}
		return n
	}
	col, first, last := colIndex(from), rowOf(from), rowOf(to)
	if col < 1 || col > maxCols || first < 1 || last <= first {
		return 0, rowSpan{}, false
	}
	return col - 1, rowSpan{first: first - 1, last: last - 1}, true
}

func (r *xlsxReader) open(name string) (io.ReadCloser, error) {
	f := r.files[name]
	if f == nil {
		return nil, errFileInvalid
	}
	rc, err := f.Open()
	if err != nil {
		return nil, errFileInvalid
	}
	return rc, nil
}

func decoder(rd io.Reader) *xml.Decoder {
	d := xml.NewDecoder(rd)
	d.Strict = true
	return d
}

func attr(se xml.StartElement, local string) (string, bool) {
	for _, a := range se.Attr {
		if a.Name.Local == local {
			return a.Value, true
		}
	}
	return "", false
}

type sheetRef struct{ name, rid string }

func (r *xlsxReader) sheetList() ([]sheetRef, error) {
	rc, err := r.open("xl/workbook.xml")
	if err != nil {
		return nil, err
	}
	defer func() { _ = rc.Close() }()
	var out []sheetRef
	d := decoder(rc)
	for {
		tok, err := d.Token()
		if errors.Is(err, io.EOF) {
			return out, nil
		}
		if err != nil {
			return nil, errFileInvalid
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "sheet" {
			continue
		}
		if len(out) >= maxSheets {
			return nil, errFileTooBig
		}
		name, _ := attr(se, "name")
		var rid string
		for _, a := range se.Attr {
			if a.Name.Local == "id" && a.Name.Space != "" {
				rid = a.Value
			}
		}
		out = append(out, sheetRef{name: name, rid: rid})
	}
}

type relTarget struct{ path, typ string }

func (r *xlsxReader) relationships(name string) (map[string]relTarget, error) {
	out := map[string]relTarget{}
	if r.files[name] == nil {
		return out, nil
	}
	rc, err := r.open(name)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rc.Close() }()
	d := decoder(rc)
	for {
		tok, err := d.Token()
		if errors.Is(err, io.EOF) {
			return out, nil
		}
		if err != nil {
			return nil, errFileInvalid
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "Relationship" {
			continue
		}
		if mode, _ := attr(se, "TargetMode"); strings.EqualFold(mode, "External") {
			continue
		}
		id, _ := attr(se, "Id")
		target, _ := attr(se, "Target")
		typ, _ := attr(se, "Type")
		var p string
		if strings.HasPrefix(target, "/") {
			p = path.Clean(strings.TrimPrefix(target, "/"))
		} else {
			p = path.Clean(path.Join("xl", target))
		}
		out[id] = relTarget{path: strings.ToLower(p), typ: typ}
		if len(out) > maxZipEntries {
			return nil, errFileTooBig
		}
	}
}

func (r *xlsxReader) relPart(rels map[string]relTarget, suffix, fallback string) string {
	for _, t := range rels {
		if strings.HasSuffix(t.typ, suffix) && r.files[t.path] != nil {
			return t.path
		}
	}
	if r.files[fallback] != nil {
		return fallback
	}
	return ""
}

type textBuf struct{ b []byte }

func (t *textBuf) add(p []byte) {
	if room := maxCellBytes - len(t.b); room > 0 {
		t.b = append(t.b, p[:min(room, len(p))]...)
	}
}

func (t *textBuf) String() string { return capBytes(string(t.b)) }

func (t *textBuf) reset() { t.b = t.b[:0] }

func (r *xlsxReader) loadSharedStrings(rels map[string]relTarget) error {
	name := r.relPart(rels, "/sharedStrings", "xl/sharedstrings.xml")
	if name == "" {
		return nil
	}
	if f := r.files[name]; f.UncompressedSize64 > maxSharedStringsBytes {
		return errFileTooBig
	}
	rc, err := r.open(name)
	if err != nil {
		return err
	}
	defer func() { _ = rc.Close() }()
	d := decoder(rc)
	var buf textBuf
	inSI, inT, phonetic := false, false, 0
	for {
		tok, err := d.Token()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return errFileInvalid
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "si":
				inSI, phonetic = true, 0
				buf.reset()
			case "rPh":
				phonetic++
			case "t":
				inT = inSI && phonetic == 0
			}
		case xml.EndElement:
			switch t.Name.Local {
			case "si":
				r.sst = append(r.sst, unescapeBstr(buf.String()))
				inSI = false
			case "rPh":
				phonetic--
			case "t":
				inT = false
			}
		case xml.CharData:
			if inT {
				buf.add(t)
			}
		}
	}
}

func (r *xlsxReader) loadStyles(rels map[string]relTarget) error {
	name := r.relPart(rels, "/styles", "xl/styles.xml")
	if name == "" {
		return nil
	}
	rc, err := r.open(name)
	if err != nil {
		return err
	}
	defer func() { _ = rc.Close() }()
	d := decoder(rc)
	custom := map[int]bool{}
	var xfIDs []int
	inXfs := false
	for {
		tok, err := d.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return errFileInvalid
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "numFmt":
				idS, _ := attr(t, "numFmtId")
				code, _ := attr(t, "formatCode")
				if id, err := strconv.Atoi(idS); err == nil {
					custom[id] = percentCode(code)
				}
			case "cellXfs":
				inXfs = true
			case "xf":
				if inXfs {
					idS, _ := attr(t, "numFmtId")
					id, _ := strconv.Atoi(idS)
					if len(xfIDs) >= 1<<16 {
						return errFileTooBig
					}
					xfIDs = append(xfIDs, id)
				}
			}
		case xml.EndElement:
			if t.Name.Local == "cellXfs" {
				inXfs = false
			}
		}
	}
	r.pctStyle = make([]bool, len(xfIDs))
	for i, id := range xfIDs {
		r.pctStyle[i] = id == 9 || id == 10 || custom[id]
	}
	return nil
}

func percentCode(code string) bool {
	quoted := false
	for i := 0; i < len(code); i++ {
		switch c := code[i]; {
		case c == '"':
			quoted = !quoted
		case quoted:
		case c == '\\':
			i++
		case c == ';':
			return false
		case c == '%':
			return true
		}
	}
	return false
}

func colIndex(ref string) int {
	n := 0
	for i := 0; i < len(ref); i++ {
		c := ref[i] | 0x20
		if c < 'a' || c > 'z' {
			break
		}
		n = n*26 + int(c-'a') + 1
		if n > 1<<20 {
			return 1 << 20
		}
	}
	return n
}

func (r *xlsxReader) readSheet(ctx context.Context, name string) (*sheet, error) {
	rc, err := r.open(name)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rc.Close() }()
	d := decoder(rc)
	s := &sheet{}
	var (
		row          []cell
		rowNum       int
		rowContent   bool
		contentRows  int
		visited      int
		inRow        bool
		col          int
		cellType     string
		cellPct      bool
		inValue      bool
		inInline     bool
		phonetic     int
		val          textBuf
		cellHasValue bool
		merges       int
	)
	finishRow := func() bool {
		inRow = false
		if rowContent {
			contentRows++
			if contentRows > MaxRowsPerSheet+maxHeaderAndTitleRows {
				s.overflow = true
				return false
			}
		}
		for len(s.rows) < rowNum-1 {
			s.rows = append(s.rows, nil)
		}
		if len(s.rows) == rowNum-1 {
			s.rows = append(s.rows, row)
		}
		return true
	}
	for {
		tok, err := d.RawToken()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, errFileInvalid
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "mergeCell":
				ref, _ := attr(t, "ref")
				mergedCol, span, ok := mergedColumnSpan(ref)
				if !ok {
					continue
				}
				merges++
				if merges > maxMergedColumnSpans {
					return nil, errFileTooBig
				}
				if s.merged == nil {
					s.merged = map[int][]rowSpan{}
				}
				s.merged[mergedCol] = append(s.merged[mergedCol], span)
			case "row":
				visited++
				if visited%ctxCheckRows == 0 {
					if err := ctx.Err(); err != nil {
						return nil, err
					}
				}
				n := rowNum + 1
				if v, ok := attr(t, "r"); ok {
					if p, err := strconv.Atoi(v); err == nil && p > rowNum {
						n = p
					}
				}
				if n > maxScanRows || visited > maxScanRows {
					s.overflow = true
					trimTrailingBlank(s)
					return s, nil
				}
				rowNum, row, rowContent, inRow, col = n, nil, false, true, 0
			case "c":
				if !inRow {
					continue
				}
				c := col + 1
				if v, ok := attr(t, "r"); ok {
					if p := colIndex(v); p > 0 {
						c = p
					}
				}
				col = c
				cellType, _ = attr(t, "t")
				cellPct = false
				if v, ok := attr(t, "s"); ok {
					if i, err := strconv.Atoi(v); err == nil && i >= 0 && i < len(r.pctStyle) {
						cellPct = r.pctStyle[i]
					}
				}
				val.reset()
				cellHasValue, inInline, phonetic = false, false, 0
			case "v":
				inValue = inRow && col > 0
			case "is":
				inInline = true
			case "rPh":
				phonetic++
			case "t":
				inValue = inInline && phonetic == 0
			}
		case xml.CharData:
			if inValue && len(t) > 0 {
				cellHasValue = true
				if col <= maxCols {
					val.add(t)
				}
			}
		case xml.EndElement:
			switch t.Name.Local {
			case "v", "t":
				inValue = false
			case "rPh":
				phonetic--
			case "is":
				inInline = false
			case "c":
				if !inRow || col == 0 || !cellHasValue {
					continue
				}
				if col > maxCols {
					rowContent = true
					continue
				}
				c, err := r.cellValue(cellType, val.String(), cellPct)
				if err != nil {
					return nil, err
				}
				if c.blank() {
					continue
				}
				rowContent = true
				for len(row) < col-1 {
					row = append(row, cell{})
				}
				if len(row) == col-1 {
					row = append(row, c)
				} else {
					row[col-1] = c
				}
			case "row":
				if inRow && !finishRow() {
					trimTrailingBlank(s)
					return s, nil
				}
			}
		}
	}
	trimTrailingBlank(s)
	s.sortMerged()
	return s, nil
}

func (r *xlsxReader) cellValue(typ, v string, pct bool) (cell, error) {
	var out cell
	switch typ {
	case "s":
		i, err := strconv.Atoi(strings.TrimSpace(v))
		if err != nil || i < 0 || i >= len(r.sst) {
			return cell{}, errFileInvalid
		}
		out.raw = r.sst[i]
	case "inlineStr":
		out.raw = unescapeBstr(v)
	case "", "n":
		out.raw, out.pct = v, pct
	default:
		out.raw = v
	}
	r.kept += len(out.raw)
	if r.kept > maxKeptBytes {
		return cell{}, errFileTooBig
	}
	return out, nil
}

func trimTrailingBlank(s *sheet) {
	for len(s.rows) > 0 && s.blankRow(len(s.rows)-1) {
		s.rows = s.rows[:len(s.rows)-1]
	}
}

func capBytes(v string) string {
	if len(v) <= maxCellBytes {
		return v
	}
	n := maxCellBytes
	for n > 0 && !utf8.RuneStart(v[n]) {
		n--
	}
	return v[:n]
}

var bstrEscape = regexp.MustCompile(`_x[0-9A-Fa-f]{4}_`)

func unescapeBstr(v string) string {
	if !strings.Contains(v, "_x") {
		return v
	}
	return bstrEscape.ReplaceAllStringFunc(v, func(m string) string {
		var r rune
		for _, c := range m[2:6] {
			switch {
			case c >= '0' && c <= '9':
				r = r<<4 | (c - '0')
			case c >= 'a' && c <= 'f':
				r = r<<4 | (c - 'a' + 10)
			default:
				r = r<<4 | (c - 'A' + 10)
			}
		}
		return string(r)
	})
}
