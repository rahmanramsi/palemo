package knowledge

import (
	"strings"
	"testing"
)

func TestTitleFromFileName(t *testing.T) {
	t.Parallel()
	for name, want := range map[string]string{
		"SOP Pengadaan.docx":                  "SOP Pengadaan",
		"  SOP \t Pengadaan  .DOCX":           "SOP Pengadaan",
		"macro.docm":                          "macro",
		"v1.2 final.docx":                     "v1.2 final",
		"report.pdf.docx":                     "report.pdf",
		"no extension":                        "no extension",
		`C:\Users\budi\Rencana.docx`:          "Rencana",
		"../../etc/passwd.docx":               "passwd",
		"a\x00b\nc.docx":                      "a b c",
		"laporan\u202excod.docx":              "laporanxcod",
		"\u2066x\u2069\u200e.docx":            "x",
		"bad\xff\xfebytes.docx":               "badbytes",
		"":                                    "",
		".docx":                               "",
		" \x01 .docx":                         "",
		"folder/":                             "",
		strings.Repeat("é", 300) + ".docx":    strings.Repeat("é", MaxTitle),
		strings.Repeat("a", 199) + " b.docx":  strings.Repeat("a", 199),
		"<script>alert(1)<\u002fscript>.docx": "script>",
	} {
		if got := TitleFromFileName(name); got != want {
			t.Errorf("TitleFromFileName(%q) = %q, want %q", name, got, want)
		}
	}
}
