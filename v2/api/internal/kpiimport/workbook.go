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
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
)

// Parser limits. The request body is already capped at MaxFileBytes (413);
// these bound what a small compressed file may expand to and how much work
// and memory reading it may cost. The reader is a streaming XML reader over
// the parts it needs (workbook, relationships, shared strings, styles and
// the wanted worksheets): formulas are never evaluated (cells give their
// cached value), macros and every other part are ignored, cells right of
// maxCols are never materialised.
const (
	maxZipEntries         = 2000
	maxUnzippedBytes      = 64 << 20 // all parts together
	maxSharedStringsBytes = 16 << 20 // xl/sharedStrings.xml
	maxSheets             = 50
	maxCols               = 40     // columns read per row (A..AN); the rest is ignored
	maxScanRows           = 100000 // highest row number / row elements walked per sheet
	// maxCellBytes caps one kept cell value (no imported field allows more
	// than ~20 000 characters: 100 key activities × 200).
	maxCellBytes = 32 << 10
	// maxKeptBytes caps the sum of the kept cell values of the whole read
	// (shared strings are referenced, not copied, but a cell grid repeating
	// one long string would otherwise be unbounded for the parser's users).
	maxKeptBytes = 16 << 20
	// ctxCheckRows: the request deadline is checked every this many rows.
	ctxCheckRows = 256
)

var (
	errFileInvalid = apperr.New(apperr.ErrValidation, CodeImportFileInvalid,
		"The file is not a readable .xlsx workbook.")
	errFileEncrypted = apperr.New(apperr.ErrValidation, CodeImportFileInvalid,
		"The file is encrypted or in the old .xls format; save it as an unprotected .xlsx workbook.")
	errFileTooBig = apperr.New(apperr.ErrValidation, CodeImportFileInvalid,
		"The workbook is too large when unpacked.")
)

// cell is one cell: raw is the stored (cached) value; pct is set for a
// numeric cell whose number format shows it as a percentage (raw 0.8 shown
// "80%").
type cell struct {
	raw string
	pct bool
}

func (c cell) blank() bool { return strings.TrimSpace(c.raw) == "" }

// percentFormatted: the cell shows its number as a percentage (raw 0.8,
// shown "80.0%").
func (c cell) percentFormatted() bool {
	return c.pct && !strings.HasSuffix(strings.TrimSpace(c.raw), "%")
}

// sheet is the cell grid of one worksheet (rows[i] is Excel row i+1).
type sheet struct {
	name string
	rows [][]cell
	// overflow: more than MaxRowsPerSheet non-blank rows (the rest is not read).
	overflow bool
}

func (s *sheet) at(row, col int) cell { // 0-based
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

// workbook holds the sheets the import reads, keyed by canonical name.
type workbook struct {
	sheets map[string]*sheet
}

// precheck validates the zip container before it is read: entry count,
// total and shared-string sizes (Go's archive/zip also fails reads that
// exceed an entry's declared size), and the workbook part.
func precheck(b []byte) (*zip.Reader, error) {
	if bytes.HasPrefix(b, []byte{0xD0, 0xCF, 0x11, 0xE0}) {
		return nil, errFileEncrypted // OLE container: encrypted OOXML or legacy .xls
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

// xlsxReader reads the parts of one validated package.
type xlsxReader struct {
	files    map[string]*zip.File // lower-cased part name
	sst      []string
	pctStyle []bool // cellXfs index → percent number format
	kept     int    // bytes of kept cell values (maxKeptBytes)
}

// readWorkbook parses the sheets named in want (matched case-insensitively,
// spaces trimmed) from an .xlsx. Macro-enabled workbooks are read like any
// other (macros are never run). Errors are apperr 422 import_file_invalid,
// or ctx.Err() when the request deadline passes while reading.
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
	for _, w := range want {
		for _, sh := range sheets {
			if !strings.EqualFold(strings.TrimSpace(sh.name), w) {
				continue
			}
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
			s.name = w
			wb.sheets[w] = s
			break
		}
	}
	return wb, nil
}

// open returns a reader of part name (lower-cased), bounded by the declared
// size (archive/zip fails a part that inflates beyond it).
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

// decoder: no DTD/entity expansion beyond the XML predefined entities
// (encoding/xml never resolves external entities).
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

// sheetList reads the sheet names and relationship ids of xl/workbook.xml.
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

// relationships maps relationship id → resolved (lower-cased) part path.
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

// relPart returns the part of the relationship whose type ends in suffix,
// else the conventional fallback (when it exists), else "".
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

// textBuf accumulates character data up to maxCellBytes.
type textBuf struct{ b []byte }

func (t *textBuf) add(p []byte) {
	if room := maxCellBytes - len(t.b); room > 0 {
		t.b = append(t.b, p[:min(room, len(p))]...)
	}
}

func (t *textBuf) String() string { return capBytes(string(t.b)) }

func (t *textBuf) reset() { t.b = t.b[:0] }

// loadSharedStrings reads the shared string table (rich-text runs joined,
// phonetic runs skipped, Excel's _xHHHH_ escapes decoded).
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

// loadStyles marks the cell formats (cellXfs) whose number format is a
// percentage: built-in 9 ("0%") and 10 ("0.00%"), or a custom format whose
// first section has an unquoted, unescaped "%".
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
			i++ // escaped literal
		case c == ';':
			return false // only the first (positive) section
		case c == '%':
			return true
		}
	}
	return false
}

// colIndex returns the 1-based column of a cell reference ("AB12" → 28);
// 0 when there are no column letters.
func colIndex(ref string) int {
	n := 0
	for i := 0; i < len(ref); i++ {
		c := ref[i] | 0x20 // lower-case letters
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

// readSheet streams one worksheet: at most maxCols columns per row are kept,
// at most MaxRowsPerSheet+20 rows with content (anywhere in the row) and row
// numbers up to maxScanRows are read (overflow otherwise), and the kept
// values of the whole read are capped at maxKeptBytes.
func (r *xlsxReader) readSheet(ctx context.Context, name string) (*sheet, error) {
	rc, err := r.open(name)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rc.Close() }()
	d := decoder(rc)
	s := &sheet{}
	var (
		row          []cell // current row (kept columns)
		rowNum       int    // current Excel row number
		rowContent   bool   // current row has a value in any column
		contentRows  int
		visited      int
		inRow        bool
		col          int // current cell column (1-based)
		cellType     string
		cellPct      bool
		inValue      bool // inside <v> or <is><t> of the current cell
		inInline     bool
		phonetic     int
		val          textBuf
		cellHasValue bool
	)
	finishRow := func() bool { // false: stop reading (overflow)
		inRow = false
		if rowContent {
			contentRows++
			// Header and title rows (≤ 20) on top of the data rows.
			if contentRows > MaxRowsPerSheet+20 {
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
		tok, err := d.RawToken() // hot path: no namespace translation
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, errFileInvalid
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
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
					rowContent = true // counted, never materialised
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
	return s, nil
}

// cellValue resolves a cell's stored value: shared-string index, inline or
// formula string, boolean ("1"/"0"), date, error or number text as stored.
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
	default: // str, b, d, e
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

// capBytes cuts v to at most maxCellBytes on a rune boundary (no copy).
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

// unescapeBstr decodes Excel's _xHHHH_ escapes (e.g. _x000D_ for CR,
// _x005F_ for a literal underscore), like excelize.
func unescapeBstr(v string) string {
	if !strings.Contains(v, "_x") {
		return v
	}
	return bstrEscape.ReplaceAllStringFunc(v, func(m string) string {
		var r rune
		for _, c := range m[2:6] { // four hex digits (regexp)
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
