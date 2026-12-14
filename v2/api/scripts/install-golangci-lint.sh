#!/usr/bin/env sh
# Installs a pinned golangci-lint release binary into ./.bin (gitignored).
# golangci-lint recommends binary installs over `go install`/`go tool`
# (https://golangci-lint.run/docs/welcome/install/local/). The archive is
# verified against the release's published SHA-256 checksums file.
set -eu

VERSION="${GOLANGCI_LINT_VERSION:-2.16.0}"
BIN_DIR="${BIN_DIR:-$(cd "$(dirname "$0")/.." && pwd)/.bin}"

if [ -x "$BIN_DIR/golangci-lint" ] && "$BIN_DIR/golangci-lint" version 2>/dev/null | grep -q "version $VERSION "; then
  echo "golangci-lint $VERSION already installed in $BIN_DIR"
  exit 0
fi

os="$(uname -s | tr '[:upper:]' '[:lower:]')"
case "$(uname -m)" in
  x86_64|amd64) arch=amd64 ;;
  arm64|aarch64) arch=arm64 ;;
  *) echo "unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac

name="golangci-lint-${VERSION}-${os}-${arch}"
base="https://github.com/golangci/golangci-lint/releases/download/v${VERSION}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

curl -sSfL -o "$tmp/$name.tar.gz" "$base/$name.tar.gz"
curl -sSfL -o "$tmp/checksums.txt" "$base/golangci-lint-${VERSION}-checksums.txt"

expected="$(grep " $name.tar.gz\$" "$tmp/checksums.txt" | awk '{print $1}')"
if [ -z "$expected" ]; then echo "checksum for $name.tar.gz not found" >&2; exit 1; fi
if command -v sha256sum >/dev/null 2>&1; then
  actual="$(sha256sum "$tmp/$name.tar.gz" | awk '{print $1}')"
else
  actual="$(shasum -a 256 "$tmp/$name.tar.gz" | awk '{print $1}')"
fi
if [ "$expected" != "$actual" ]; then echo "checksum mismatch for $name.tar.gz" >&2; exit 1; fi

mkdir -p "$BIN_DIR"
tar -xzf "$tmp/$name.tar.gz" -C "$tmp"
mv "$tmp/$name/golangci-lint" "$BIN_DIR/golangci-lint"
chmod +x "$BIN_DIR/golangci-lint"
"$BIN_DIR/golangci-lint" version
