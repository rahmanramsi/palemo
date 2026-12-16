package files

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/binary"
	"io"
	"net"
	"strings"
	"testing"
	"unicode/utf8"
	"uuid"
)

func TestSanitizeName(t *testing.T) {
	t.Parallel()
	for in, want := range map[string]string{
		"report.pdf":             "report.pdf",
		`C:\Users\x\Laporan.pdf`: "Laporan.pdf",
		"../../etc/passwd.png":   "passwd.png",
		"..hidden.png":           "hidden.png",
		"a\x00b\u202ec.png":      "abc.png",
		"  spaced.csv  ":         "spaced.csv",
		"bad\xffutf8.pdf":        "badutf8.pdf",
		"x/..":                   "",
	} {
		if got := SanitizeName(in); got != want {
			t.Errorf("SanitizeName(%q) = %q, want %q", in, got, want)
		}
	}
	long := SanitizeName(strings.Repeat("é", 400) + ".docx")
	if utf8.RuneCountInString(long) != MaxNameRunes || !strings.HasSuffix(long, ".docx") {
		t.Fatalf("long name = %d runes %q", utf8.RuneCountInString(long), long[len(long)-8:])
	}
}

func TestSniffMatchesExtension(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name string
		head string
		ok   bool
	}{
		{"a.jpg", "\xFF\xD8\xFF\xE0", true},
		{"a.jpeg", "\x89PNG\r\n\x1a\n", false},
		{"a.png", "\x89PNG\r\n\x1a\n", true},
		{"a.webp", "RIFF\x00\x00\x00\x00WEBPVP8 ", true},
		{"a.webp", "RIFF\x00\x00\x00\x00AVI ", false},
		{"a.pdf", "%PDF-1.7", true},
		{"a.pdf", "<html>", false},
		{"a.docx", "PK\x03\x04", true},
		{"a.xlsx", "%PDF-", false},
		{"a.csv", "a,b\n1,2\n", true},
		{"a.csv", "\xEF\xBB\xBFnama,nilai\n", true},
		{"a.csv", "  <svg onload=x>", false},
		{"a.csv", "a,b\n<!DOCTYPE html>", false},
		{"a.csv", "a,\x00b", false},
	}
	for _, c := range cases {
		f, ok := formatOf(c.name)
		if !ok {
			t.Fatalf("no format for %s", c.name)
		}
		if got := sniff(f, []byte(c.head)); got != c.ok {
			t.Errorf("sniff(%s, %q) = %v, want %v", c.name, c.head, got, c.ok)
		}
	}
	for _, name := range []string{"a.html", "a.svg", "a.zip", "a.exe", "a.js", "a", "a.docm"} {
		if _, ok := formatOf(name); ok {
			t.Errorf("%s accepted", name)
		}
	}
}

func TestTextGuardAcrossChunks(t *testing.T) {
	t.Parallel()
	write := func(chunks ...string) bool {
		g := &textGuard{}
		for _, c := range chunks {
			_, _ = g.Write([]byte(c))
		}
		return g.ok()
	}
	if !write("nama,kota\n", "Budi,Medan ", "\xc3", "\xa9\n") {
		t.Fatal("split UTF-8 rune rejected")
	}
	if write("a,b\n1,<scr", "ipt>alert(1)</script>\n") {
		t.Fatal("split script tag accepted")
	}
	if write("a,b\n", "\xff\xfe") {
		t.Fatal("invalid UTF-8 accepted")
	}
	if write("a,b\n", "\xc3") {
		t.Fatal("truncated rune at EOF accepted")
	}
	if write("a,b\n", "1\x002") {
		t.Fatal("NUL accepted")
	}
}

func pkg(t *testing.T, parts map[string]string) (*bytes.Reader, int64) {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range parts {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.WriteString(w, body)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return bytes.NewReader(buf.Bytes()), int64(buf.Len())
}

func TestCheckPackage(t *testing.T) {
	t.Parallel()
	xlsx := byExtension[".xlsx"]
	types := func(part, typ string) string {
		return `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="` + part + `" ContentType="` + typ + `"/></Types>`
	}
	ok := types("/xl/workbook.xml", xlsx.mainType)
	cases := map[string]struct {
		parts map[string]string
		ok    bool
	}{
		"valid":            {map[string]string{"[Content_Types].xml": ok, "xl/workbook.xml": "<workbook/>"}, true},
		"no content types": {map[string]string{"xl/workbook.xml": "<workbook/>"}, false},
		"no main part":     {map[string]string{"[Content_Types].xml": ok}, false},
		"wrong main type":  {map[string]string{"[Content_Types].xml": types("/xl/workbook.xml", "application/xml"), "xl/workbook.xml": "x"}, false},
		"macro":            {map[string]string{"[Content_Types].xml": ok, "xl/workbook.xml": "x", "xl/vbaProject.bin": "x"}, false},
		"embedded exe":     {map[string]string{"[Content_Types].xml": ok, "xl/workbook.xml": "x", "xl/embeddings/a.exe": "MZ"}, false},
		"doctype":          {map[string]string{"[Content_Types].xml": `<!DOCTYPE x [<!ENTITY a "b">]>` + ok, "xl/workbook.xml": "x"}, false},
	}
	for name, c := range cases {
		ra, size := pkg(t, c.parts)
		if got := checkPackage(xlsx, ra, size) == nil; got != c.ok {
			t.Errorf("%s: ok = %v, want %v", name, got, c.ok)
		}
	}
	if err := checkPackage(xlsx, bytes.NewReader([]byte("PK\x03\x04garbage")), 12); err == nil {
		t.Error("corrupt zip accepted")
	}
}

func TestObjectKeyRoundTrip(t *testing.T) {
	t.Parallel()
	tenant, id := uuid.NewV7(), uuid.NewV7()
	gt, gi, ok := ParseObjectKey(ObjectKey(tenant, id))
	if !ok || gt != tenant || gi != id {
		t.Fatalf("round trip = %v %v %v", gt, gi, ok)
	}
	for _, k := range []string{"files/x/y", "other/" + tenant.String() + "/" + id.String(), "files/" + tenant.String(), "files/" + tenant.String() + "/" + id.String() + "/z"} {
		if _, _, ok := ParseObjectKey(k); ok {
			t.Errorf("%q parsed", k)
		}
	}
}

func TestParseClamdReply(t *testing.T) {
	t.Parallel()
	for reply, want := range map[string]bool{"stream: OK\x00": false, "stream: Eicar-Signature FOUND\x00": true} {
		got, err := parseClamdReply(reply)
		if err != nil || got != want {
			t.Errorf("%q = %v %v", reply, got, err)
		}
	}
	for _, reply := range []string{"", "INSTREAM size limit exceeded. ERROR\x00", "stream: OKAY"} {
		if _, err := parseClamdReply(reply); err == nil {
			t.Errorf("%q accepted", reply)
		}
	}
}

func fakeClamd(t *testing.T, verdict func(body []byte) string) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func(c net.Conn) {
				defer c.Close()
				cmd := make([]byte, len("zINSTREAM\x00"))
				if _, err := io.ReadFull(c, cmd); err != nil || string(cmd) != "zINSTREAM\x00" {
					return
				}
				var body []byte
				for {
					var size [4]byte
					if _, err := io.ReadFull(c, size[:]); err != nil {
						return
					}
					n := binary.BigEndian.Uint32(size[:])
					if n == 0 {
						break
					}
					chunk := make([]byte, n)
					if _, err := io.ReadFull(c, chunk); err != nil {
						return
					}
					body = append(body, chunk...)
				}
				_, _ = c.Write([]byte(verdict(body) + "\x00"))
			}(conn)
		}
	}()
	return ln.Addr().String()
}

func TestClamdScan(t *testing.T) {
	t.Parallel()
	addr := fakeClamd(t, func(body []byte) string {
		if bytes.Contains(body, []byte("EICAR")) {
			return "stream: Eicar-Signature FOUND"
		}
		return "stream: OK"
	})
	ctx := context.Background()
	big := bytes.Repeat([]byte("a"), 3*clamdChunk+7)
	if infected, err := clamdScan(ctx, addr, bytes.NewReader(big)); err != nil || infected {
		t.Fatalf("clean = %v %v", infected, err)
	}
	if infected, err := clamdScan(ctx, addr, strings.NewReader(string(big)+"EICAR")); err != nil || !infected {
		t.Fatalf("infected = %v %v", infected, err)
	}
	if _, err := clamdScan(ctx, "127.0.0.1:1", strings.NewReader("x")); err == nil {
		t.Fatal("unreachable clamd reported clean")
	}
}
