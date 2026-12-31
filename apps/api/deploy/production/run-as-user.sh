#!/bin/sh
set -eu

user=$1
shift
HOME=$(getent passwd "$user" | cut -d: -f6)
export HOME
exec setpriv --reuid="$user" --regid="$user" --init-groups -- "$@"
