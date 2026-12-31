package richdoc

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
)

const (
	continuationList = 1
	listIndent       = 720
	listHanging      = 360

	documentStyles = `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>` +
		`<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
		`<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
		`<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>` +
		`<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>` +
		`<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`
	otherStyles = `<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style>` +
		`<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="29"/><w:qFormat/>` +
		`<w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="BFBFBF"/></w:pBdr><w:ind w:left="360"/></w:pPr><w:rPr><w:color w:val="595959"/></w:rPr></w:style>` +
		`<w:style w:type="paragraph" w:customStyle="1" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:line="240" w:lineRule="auto"/></w:pPr>` +
		`<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/><w:sz w:val="20"/></w:rPr></w:style>` +
		`<w:style w:type="paragraph" w:customStyle="1" w:styleId="TableHeading"><w:name w:val="Table Heading"/><w:basedOn w:val="Normal"/><w:qFormat/><w:rPr><w:b/></w:rPr></w:style>` +
		`<w:style w:type="paragraph" w:customStyle="1" w:styleId="BlockGap"><w:name w:val="Block Gap"/><w:basedOn w:val="Normal"/><w:semiHidden/><w:pPr><w:spacing w:before="0" w:after="0" w:line="160" w:lineRule="exact"/></w:pPr></w:style>` +
		`<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>` +
		`<w:style w:type="character" w:customStyle="1" w:styleId="InlineCode"><w:name w:val="Inline Code"/><w:qFormat/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/></w:rPr></w:style>` +
		`<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders>` +
		`<w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>` +
		`<w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tblBorders>` +
		`<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`
	sectionProperties = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`
	wordSettings      = `<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>`
)

var headingPoints = [maxHeadingLevel]int{20, 16, 14, 12, 11, 11}

func wordPart(root, inner string) []byte {
	return []byte(xml.Header + "<w:" + root + wordNamespaces + ">" + inner + "</w:" + root + ">")
}

func relationships(rels []string) []byte {
	return []byte(xml.Header + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` + strings.Join(rels, "") + `</Relationships>`)
}

func (x *exporter) addPart(name, content string) {
	x.files["word/"+name+".xml"] = wordPart(name, content)
	x.overrides["/word/"+name+".xml"] = wordContentBase + name + "+xml"
	x.relate(relationshipBase+name, name+".xml", false)
}

func (x *exporter) finishParts() {
	x.files["word/document.xml"] = wordPart("document", "<w:body>"+x.body()+sectionProperties+"</w:body>")
	x.overrides["/word/document.xml"] = wordContentBase + "document.main+xml"
	x.commentParts()
	x.addPart("styles", stylesXML())
	x.addPart("numbering", x.numberingXML())
	x.addPart("settings", wordSettings)
	x.files["word/_rels/document.xml.rels"] = relationships(x.rels)
	x.files["_rels/.rels"] = relationships([]string{`<Relationship Id="rId1" Type="` + relationshipBase + `officeDocument" Target="word/document.xml"/>`})
	var types strings.Builder
	types.WriteString(xml.Header + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`)
	for _, mediaType := range slices.Sorted(maps.Keys(pictureExtensions)) {
		fmt.Fprintf(&types, `<Default Extension="%s" ContentType="%s"/>`, pictureExtensions[mediaType], mediaType)
	}
	for _, part := range slices.Sorted(maps.Keys(x.overrides)) {
		fmt.Fprintf(&types, `<Override PartName="%s" ContentType="%s"/>`, part, x.overrides[part])
	}
	types.WriteString("</Types>")
	x.files["[Content_Types].xml"] = []byte(types.String())
}

func stylesXML() string {
	var out strings.Builder
	out.WriteString(documentStyles)
	for i, points := range headingPoints {
		fmt.Fprintf(&out, `<w:style w:type="paragraph" w:styleId="Heading%[1]d"><w:name w:val="heading %[1]d"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>`+
			`<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="%[2]d"/></w:pPr><w:rPr><w:b/><w:sz w:val="%[3]d"/></w:rPr></w:style>`, i+1, i, 2*points)
	}
	out.WriteString(otherStyles)
	return out.String()
}

func levelXML(out *strings.Builder, level, start int, format, text string, hanging int) {
	suffix := ""
	if hanging == 0 {
		suffix = `<w:suff w:val="nothing"/>`
	}
	fmt.Fprintf(out, `<w:lvl w:ilvl="%d"><w:start w:val="%d"/><w:numFmt w:val="%s"/>%s<w:lvlText w:val="%s"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="%d" w:hanging="%d"/></w:pPr></w:lvl>`,
		level-1, start, format, suffix, text, listIndent*level, hanging)
}

func (x *exporter) numberingXML() string {
	var abstract, numbers strings.Builder
	abstract.WriteString(`<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/><w:name w:val="` + continuesList + `"/>`)
	for level := 1; level <= maxListLevel; level++ {
		levelXML(&abstract, level, 1, "none", "", 0)
	}
	abstract.WriteString(`</w:abstractNum>`)
	numbers.WriteString(`<w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>`)
	bullets := []string{"•", "◦", "▪"}
	for i, levels := range x.lists {
		if abstract.Len() > MaxExportedXML {
			x.err = ErrExportTooLarge
			break
		}
		id := i + 1 + continuationList
		fmt.Fprintf(&abstract, `<w:abstractNum w:abstractNumId="%d"><w:multiLevelType w:val="multilevel"/>`, id)
		for _, level := range slices.Sorted(maps.Keys(levels)) {
			style := levels[level]
			if !style.ordered {
				levelXML(&abstract, level, 1, "bullet", bullets[(level-1)%len(bullets)], listHanging)
				continue
			}
			levelXML(&abstract, level, style.start, cmpOr(wordFormats[style.numbering], "decimal"), "%"+strconv.Itoa(level)+".", listHanging)
		}
		abstract.WriteString("</w:abstractNum>")
		fmt.Fprintf(&numbers, `<w:num w:numId="%[1]d"><w:abstractNumId w:val="%[1]d"/></w:num>`, id)
	}
	return abstract.String() + numbers.String()
}

func (x *exporter) zip() ([]byte, error) {
	var out bytes.Buffer
	z := zip.NewWriter(&out)
	names := slices.Sorted(maps.Keys(x.files))
	slices.SortStableFunc(names, func(a, b string) int { return strings.Compare(firstPart(a), firstPart(b)) })
	for _, name := range names {
		if err := x.ctx.Err(); err != nil {
			return nil, err
		}
		f, err := z.Create(name)
		if err != nil {
			return nil, err
		}
		if _, err := f.Write(x.files[name]); err != nil {
			return nil, err
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func firstPart(name string) string {
	if name == "[Content_Types].xml" {
		return ""
	}
	return name
}
