#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
files=("$@"); [[ ${#files[@]} -eq 0 ]] && files=(specs/*.ts lib/*.ts)
fail=0
report() { echo "lint-goto: $1"; echo "$2" | sed 's/^/  /'; fail=1; }

hits=$(grep -nE '\.goto\(' "${files[@]}" 2>/dev/null | grep -vE "\.goto\(\s*[\"'\`]/[\"'\`]\s*[,)]")
[[ -n "$hits" ]] && report 'page.goto to something other than "/"' "$hits"

hits=$(grep -nE '(window\.|document\.|globalThis\.|[^A-Za-z_.])location\s*(\.\s*(href|assign|replace|pathname|search|hash)|=)|history\.(push|replace)State|history\.(go|back|forward)\(|window\.open\(|http-equiv' "${files[@]}" 2>/dev/null)
[[ -n "$hits" ]] && report 'URL change via location/history/window.open' "$hits"

specs=(); for f in "${files[@]}"; do [[ "$f" == specs/* ]] && specs+=("$f"); done
if [[ ${#specs[@]} -gt 0 ]]; then
  hits=$(grep -nE '\.(evaluate|evaluateHandle|evaluateAll|addInitScript|addScriptTag|setContent|route|routeFromHAR|exposeFunction|exposeBinding|newPage|newContext|setExtraHTTPHeaders|addCookies)\(|\brequest\.(get|post|put|patch|delete|fetch)\(|\bfetch\(|goForward\(|goBack\(|waitForURL\([^)]*\)\s*;\s*//\s*nav|\bj\.page\.goto|\bpage\.goto\(' "${specs[@]}" 2>/dev/null)
  [[ -n "$hits" ]] && report 'forbidden in specs (script/API/new page/goto — use j.login and UI actions)' "$hits"
fi

[[ $fail -eq 0 ]] && echo "lint-goto: ok (${#files[@]} files)"
exit $fail
