#!/usr/bin/env bash
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
hooks="$(cd "$root" && git rev-parse --path-format=absolute --git-path hooks)"
marker="palemo-check-hook"

hook_body() {
	cat <<HOOK
#!/bin/sh
hook_id=$marker
root="\$(git rev-parse --show-toplevel)"
[ -f "\$root/scripts/checks/run.ts" ] || exit 0
unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX
exec make --no-print-directory -C "\$root" $1
HOOK
}

ours() { grep -q "^hook_id=$marker\$" "$1"; }

case "${1:-}" in
	install)
		for hook in pre-commit pre-push; do
			if [ -e "$hooks/$hook" ] && ! ours "$hooks/$hook"; then
				echo "hooks: $hooks/$hook belongs to something else; nothing was changed" >&2
				exit 1
			fi
		done
		mkdir -p "$hooks"
		hook_body check-fast >"$hooks/pre-commit"
		hook_body check >"$hooks/pre-push"
		chmod +x "$hooks/pre-commit" "$hooks/pre-push"
		echo "hooks: installed in $hooks (shared by every worktree of this repository)"
		;;
	remove)
		for hook in pre-commit pre-push; do
			if [ -e "$hooks/$hook" ] && ours "$hooks/$hook"; then
				rm "$hooks/$hook"
				echo "hooks: removed $hook"
			fi
		done
		;;
	*)
		echo "usage: scripts/hooks.sh install|remove" >&2
		exit 2
		;;
esac
