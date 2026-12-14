#!/bin/sh
# Downloads the pinned Wordcraft web release (storytold/wordcraft, MIT/Apache-2.0),
# verifies its SHA-256 against BOTH the release's SHA256SUMS.txt and the hash
# pinned below, extracts it into a gitignored directory and writes .br/.gz
# siblings that the API serves at /editor/ (internal/web/editor.go).
#
# Usage (from v2/api):  ./scripts/fetch-wordcraft.sh [dest-dir]
#   dest-dir default: .wordcraft/<version>  (= web.DefaultEditorDir; override
#   at runtime with WORDCRAFT_DIR). Re-running replaces the directory.
# Env: WORDCRAFT_BROTLI_QUALITY (default 11; lower is much faster on the
#      ~127 MB wasm, e.g. 9), WORDCRAFT_KEEP_ZIP=1 keeps the download.
# Needs: curl, unzip, gzip, brotli (optional: skipped with a warning),
#        sha256sum or shasum.
set -eu

VERSION=0.21.0
ZIP="wordcraft-web-${VERSION}.zip"
# Pinned from SHA256SUMS.txt of the v0.21.0 release (2026-12-09).
PINNED_SHA256=56bb1f196094694004d5439115df44375d40f852d810f1506e2b443fa4451b3f
BASE="https://github.com/storytold/wordcraft/releases/download/v${VERSION}"

here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
dest=${1:-"$here/.wordcraft/$VERSION"}
quality=${WORDCRAFT_BROTLI_QUALITY:-11}

die() { echo "fetch-wordcraft: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "missing tool: $1"; }
need curl
need unzip
need gzip

sha256() {
	if command -v sha256sum >/dev/null 2>&1; then
		sha256sum "$1" | awk '{print $1}'
	elif command -v shasum >/dev/null 2>&1; then
		shasum -a 256 "$1" | awk '{print $1}'
	else
		die "missing tool: sha256sum or shasum"
	fi
}

work=$(mktemp -d "${TMPDIR:-/tmp}/wordcraft.XXXXXX")
cleanup() { rm -rf "$work"; }
trap cleanup EXIT INT TERM

fetch() {
	curl --fail --location --silent --show-error --proto '=https' --tlsv1.2 \
		--retry 3 --connect-timeout 20 -o "$2" "$1"
}

echo "fetch-wordcraft: downloading $ZIP and SHA256SUMS.txt (v$VERSION)"
fetch "$BASE/SHA256SUMS.txt" "$work/SHA256SUMS.txt"
fetch "$BASE/$ZIP" "$work/$ZIP"

listed=$(awk -v f="$ZIP" '$2 == f || $2 == "*" f {print $1}' "$work/SHA256SUMS.txt")
actual=$(sha256 "$work/$ZIP")
[ -n "$listed" ] || die "$ZIP is not listed in SHA256SUMS.txt"
[ "$listed" = "$PINNED_SHA256" ] || die "SHA256SUMS.txt lists $listed, pinned $PINNED_SHA256"
[ "$actual" = "$PINNED_SHA256" ] || die "checksum mismatch: got $actual, want $PINNED_SHA256"
echo "fetch-wordcraft: sha256 ok ($actual)"

# Untrusted archive: extract into an empty directory; unzip refuses absolute
# paths and strips "../" components. Reject symlinks afterwards.
mkdir "$work/x"
unzip -q "$work/$ZIP" -d "$work/x"
if [ -n "$(find "$work/x" -type l -print -quit)" ]; then
	die "archive contains symbolic links"
fi
root="$work/x/wordcraft-web-$VERSION"
[ -f "$root/index.html" ] || die "index.html not found in $ZIP"

# Precompress text and wasm assets (served with Content-Encoding by the API).
# A sibling is kept only when it is smaller than the original.
have_brotli=1
command -v brotli >/dev/null 2>&1 || { have_brotli=0; echo "fetch-wordcraft: brotli not found, writing .gz only" >&2; }
find "$root" -type f \( -name '*.wasm' -o -name '*.js' -o -name '*.html' -o -name '*.css' \
	-o -name '*.json' -o -name '*.svg' -o -name '*.ico' -o -name '*.md' -o -name '*.txt' \) |
while IFS= read -r f; do
	size=$(wc -c <"$f")
	gzip -9 -n -c "$f" >"$f.gz"
	[ "$(wc -c <"$f.gz")" -lt "$size" ] || rm -f "$f.gz"
	if [ "$have_brotli" = 1 ]; then
		brotli -q "$quality" -f -o "$f.br" "$f"
		[ "$(wc -c <"$f.br")" -lt "$size" ] || rm -f "$f.br"
	fi
done

printf '%s  %s\n' "$PINNED_SHA256" "$ZIP" >"$root/.wordcraft-release"

mkdir -p "$(dirname "$dest")"
rm -rf "$dest.new"
mv "$root" "$dest.new"
rm -rf "$dest"
mv "$dest.new" "$dest"
if [ "${WORDCRAFT_KEEP_ZIP:-0}" = 1 ]; then
	cp "$work/$ZIP" "$(dirname "$dest")/$ZIP"
fi
echo "fetch-wordcraft: installed in $dest"
du -sh "$dest" 2>/dev/null || true
