package collab_test

import (
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/palemo/palemo/api/internal/collab"
)

func TestNoteExcerptIsOnePlainLine(t *testing.T) {
	t.Parallel()
	for name, c := range map[string]struct{ in, want string }{
		"plain":           {"Angka bulan Mei belum cocok.", "Angka bulan Mei belum cocok."},
		"empty":           {"", ""},
		"only marks":      {"---\n\n```\n```\n", ""},
		"only delimiters": {"****", ""},
		"empty items":     {"-\n1.\n- [ ]", ""},
		"empty code":      {"` `", ""},
		"escaped marks":   {`\*\*`, "**"},
		"lines":           {"# Judul\n\n- satu\n- [x] dua\n1. tiga\n> kutip", "Judul satu dua tiga kutip"},
		"nested block":    {"> - ## isi", "isi"},
		"emphasis":        {"**tebal** *miring* _garis_ ~~coret~~ ***semua***", "tebal miring garis coret semua"},
		"intraword":       {"file_name_final dan 3 * 4 * 5", "file_name_final dan 3 * 4 * 5"},
		"link and image":  {"Lihat [laporan](https://x.test/a_(b)) ![grafik](g.png)", "Lihat laporan grafik"},
		"autolink":        {"<https://x.test/a_b_c>", "https://x.test/a_b_c"},
		"code":            {"Jalankan `a_b * c`", "Jalankan a_b * c"},
		"fence":           {"```sql\nselect *\n```\nselesai", "select * selesai"},
		"escapes":         {`\*bukan miring\* dan \# bukan judul`, "*bukan miring* dan # bukan judul"},
		"html":            {"a<br>b <b>c</b> &amp; 1 < 2", "a b c & 1 < 2"},
		"entity tag":      {"&lt;b&gt;", "<b>"},
		"table":           {"| A | B |\n|---|---|\n| 1 | 2 |", "A B 1 2"},
		"windows newline": {"satu\r\ndua", "satu dua"},
		"bidi control":    {"a\u202eb\u0007c", "abc"},
		"private marks":   {"a\ue000b", "ab"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			if got := collab.NoteExcerpt(c.in); got != c.want {
				t.Errorf("NoteExcerpt(%q) = %q, want %q", c.in, got, c.want)
			}
		})
	}
}

func TestNoteExcerptIsBounded(t *testing.T) {
	t.Parallel()
	exact := strings.Repeat("é", collab.MaxNoteExcerpt)
	if got := collab.NoteExcerpt(exact); got != exact {
		t.Errorf("a note of exactly the limit was cut to %d characters", utf8.RuneCountInString(got))
	}
	got := collab.NoteExcerpt(exact + "é")
	if utf8.RuneCountInString(got) != collab.MaxNoteExcerpt || !strings.HasSuffix(got, "é…") {
		t.Errorf("cut note = %d characters, ends %q", utf8.RuneCountInString(got), got[len(got)-5:])
	}
	for _, hostile := range []string{strings.Repeat("[", 4000), strings.Repeat("*a", 2000), strings.Repeat("> ", 2000), strings.Repeat("_", 4000)} {
		if n := utf8.RuneCountInString(collab.NoteExcerpt(hostile)); n > collab.MaxNoteExcerpt {
			t.Errorf("excerpt has %d characters", n)
		}
	}
}
