#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
lock="${TOOLS_LOCK:-$root/scripts/tools.lock}"
bin="${TOOLS_BIN:-$root/.bin}"

os="$(uname -s | tr '[:upper:]' '[:lower:]')"
case "$(uname -m)" in
	x86_64 | amd64) arch=amd64 ;;
	arm64 | aarch64) arch=arm64 ;;
	*) arch="$(uname -m)" ;;
esac

sha256() {
	if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$bin"

install_tool() {
	local name="$1" version url want got archive found target
	read -r version url want < <(awk -v n="$name" -v o="$os" -v a="$arch" \
		'$1 == n && $3 == o && $4 == a { print $2, $5, $6 }' "$lock") || {
		echo "install-tools: $name has no entry for $os/$arch in $lock" >&2
		return 1
	}
	target="$bin/$name-$version-${want:0:12}"
	if [ ! -x "$target" ]; then
		mkdir "$work/$name"
		archive="$work/$name/download"
		curl --proto '=https' --tlsv1.2 -fsSL --retry 3 --max-time 300 -o "$archive" "$url"
		got="$(sha256 "$archive")"
		if [ "$got" != "$want" ]; then
			echo "install-tools: checksum mismatch for $name $version: want $want, got $got" >&2
			return 1
		fi
		mkdir "$work/$name/out"
		case "$url" in
			*.tar.gz) tar -xzf "$archive" -C "$work/$name/out" ;;
			*.zip) unzip -q "$archive" -d "$work/$name/out" ;;
			*) cp "$archive" "$work/$name/out/$name" ;;
		esac
		found="$(find "$work/$name/out" -type f -name "$name" | head -n 1)"
		if [ -z "$found" ]; then
			echo "install-tools: $name $version: no file named $name in the download" >&2
			return 1
		fi
		chmod 0755 "$found"
		mv "$found" "$target"
		echo "installed $name $version"
	fi
	if [ "$(readlink "$bin/$name" || true)" != "$(basename "$target")" ]; then
		ln -s "$(basename "$target")" "$work/$name.link"
		mv -f "$work/$name.link" "$bin/$name"
	fi
}

if [ $# -eq 0 ]; then
	set -- golangci-lint actionlint zizmor shellcheck gitleaks osv-scanner trivy docker-compose
fi
for tool in "$@"; do
	install_tool "$tool"
done
