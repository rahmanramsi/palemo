package richdoc_test

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"slices"
	"strings"
	"testing"
)

var wordOrder = map[string]string{
	"pPr":  "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs spacing ind contextualSpacing jc outlineLvl rPr sectPr",
	"rPr":  "rStyle rFonts b bCs i iCs caps smallCaps strike dstrike noProof vanish color spacing position sz szCs highlight u effect bdr shd vertAlign",
	"tcPr": "cnfStyle tcW gridSpan vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign", "numPr": "ilvl numId",
	"tblPr": "tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook",
	"style": "name aliases basedOn next link autoRedefine hidden uiPriority semiHidden unhideWhenUsed qFormat locked pPr rPr tblPr trPr tcPr tblStylePr",
	"lvl":   "start numFmt lvlRestart pStyle isLgl suff lvlText lvlJc pPr rPr", "abstractNum": "nsid multiLevelType tmpl name styleLink numStyleLink lvl",
	"tbl": "tblPr tblGrid tr", "numbering": "abstractNum num", "sectPr": "headerReference footerReference type pgSz pgMar cols",
	"inline": "extent effectExtent docPr cNvGraphicFramePr graphic", "pic": "nvPicPr blipFill spPr", "docDefaults": "rPrDefault pPrDefault",
	"tblBorders": "top left bottom right insideH insideV", "tblCellMar": "top left bottom right", "tr": "tblPrEx trPr tc", "num": "abstractNumId lvlOverride",
}

func checkWordFile(t testing.TB, data []byte) {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range archive.File {
		if strings.HasSuffix(f.Name, ".xml") || strings.HasSuffix(f.Name, ".rels") {
			body, err := f.Open()
			if err != nil {
				t.Fatal(err)
			}
			if err := checkOrder(body); err != nil {
				t.Fatalf("%s: %v", f.Name, err)
			}
			_ = body.Close()
		}
	}
}

func checkOrder(body io.Reader) error {
	type open struct {
		name string
		at   int
		last string
	}
	stack := []open{{}}
	d := xml.NewDecoder(body)
	for {
		tok, err := d.Token()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		switch t := tok.(type) {
		case xml.StartElement:
			parent, name := &stack[len(stack)-1], t.Name.Local
			if parent.name == "tc" && name == "p" || name == "p" {
				parent.last = "p"
			} else {
				parent.last = name
			}
			if order := strings.Fields(wordOrder[parent.name]); len(order) > 0 {
				at := slices.Index(order, name)
				repeats := name == "tr" || name == "tc" || name == "lvl" || name == "abstractNum" || name == "num"
				if at < 0 || at < parent.at || at == parent.at && !repeats && parent.at > 0 {
					return errors.New(name + " is out of order in " + parent.name)
				}
				parent.at = at
			}
			stack = append(stack, open{name: name})
		case xml.EndElement:
			if last := stack[len(stack)-1]; last.name == "tc" && last.last != "p" && last.last != "bookmarkEnd" {
				return errors.New("a cell does not end with a paragraph")
			}
			stack = stack[:len(stack)-1]
		}
	}
}
