#!/bin/sh
set -eu

REPOSITORY=${CANVAS_EDITOR_REPOSITORY:-https://github.com/openjournalteam/canvas-editor.git}
COMMIT=34e88c686424d8ecb2a249d8f36b4e07ea9eccb7
SOURCE_SHA256=df4597b9a39edc180f85eaf030d01ffbcb9864c340f785fcb51c20293aeb84fc

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
web=$(CDPATH= cd -- "$here/../.." && pwd)
dest=${1:-"$web/../api/.canvas-editor"}

die() { echo "install-canvas-editor: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "missing tool: $1"; }
need git
need gzip
need bun
[ -f "$web/node_modules/vite/package.json" ] || die "run bun install in v2/web first"

sha256() {
	if command -v sha256sum >/dev/null 2>&1; then sha256sum | awk '{print $1}'; else shasum -a 256 | awk '{print $1}'; fi
}

work=$(mktemp -d "${TMPDIR:-/tmp}/canvas-editor.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM

token_file_helper='!f() { [ "$1" != get ] || printf "username=x-access-token\npassword=%s\n" "$(cat "$CANVAS_EDITOR_TOKEN_FILE")"; }; f'
access="your GitHub account"
if [ -n "${CANVAS_EDITOR_TOKEN_FILE:-}" ]; then
	[ -s "$CANVAS_EDITOR_TOKEN_FILE" ] || die "CANVAS_EDITOR_TOKEN_FILE is empty or missing"
	export CANVAS_EDITOR_TOKEN_FILE
	access="the token in CANVAS_EDITOR_TOKEN_FILE"
fi

private_git() {
	if [ -n "${CANVAS_EDITOR_TOKEN_FILE:-}" ]; then
		git -c core.hooksPath=/dev/null -c credential.helper= -c "credential.helper=$token_file_helper" "$@"
	elif command -v gh >/dev/null 2>&1; then
		git -c core.hooksPath=/dev/null -c credential.helper= -c "credential.helper=!gh auth git-credential" "$@"
	else
		git -c core.hooksPath=/dev/null "$@"
	fi
}

mkdir "$work/git" "$work/source" "$work/build"
git -C "$work/git" init --quiet --template=
echo "install-canvas-editor: fetching $COMMIT"
GIT_TERMINAL_PROMPT=0 private_git -C "$work/git" fetch --quiet --depth 1 "$REPOSITORY" "$COMMIT" 2>"$work/fetch.log" ||
	die "cannot read the editor repository with $access; ask its owner for access"
[ "$(git -C "$work/git" rev-parse FETCH_HEAD)" = "$COMMIT" ] || die "fetched another commit than $COMMIT"

git -C "$work/git" archive --format=tar --output="$work/source.tar" FETCH_HEAD package.json LICENSE tsconfig.json src
actual=$(sha256 <"$work/source.tar")
[ "$actual" = "$SOURCE_SHA256" ] || die "checksum mismatch: got $actual, want $SOURCE_SHA256"
tar -xf "$work/source.tar" -C "$work/source"
[ -z "$(find "$work/source" -type l -print -quit)" ] || die "the source contains symbolic links"

echo "install-canvas-editor: building without package scripts"
source_dir=$(CDPATH= cd -- "$work/source" && pwd -P)
(cd "$web" && CANVAS_EDITOR_SOURCE="$source_dir" CANVAS_EDITOR_OUT="$work/build" CANVAS_EDITOR_COMMIT="$COMMIT" \
	bun --bun vite build --config "$here/build.config.ts")
cp "$work/source/LICENSE" "$work/build/LICENSE"
[ -z "$(find "$work/build" -name '*.map' -print -quit)" ] || die "the build contains source maps"

find "$work/build" -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' \) | while IFS= read -r file; do
	gzip -9 -n -c "$file" >"$file.gz"
	if command -v brotli >/dev/null 2>&1; then brotli -q 11 -f -o "$file.br" "$file"; fi
done

mkdir -p "$(dirname "$dest")"
rm -rf "$dest.new"
mv "$work/build" "$dest.new"
rm -rf "$dest"
mv "$dest.new" "$dest"
echo "install-canvas-editor: installed in $(CDPATH= cd -- "$dest" && pwd)"
