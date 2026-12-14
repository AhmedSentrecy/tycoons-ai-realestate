#!/bin/sh
# Materialise the independent Next application outside the website checkout.
set -eu
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
pin=183b310aa964088da1bd8acd35d97536b38ba76f
dest=${1:?Pass a new absolute directory outside the website checkout}
case "$dest" in /*) ;; *) echo 'Absolute directory required' >&2; exit 1;; esac
mkdir -- "$dest"
cd "$dest"
git init -q
git fetch --depth=1 https://github.com/ArnasDon/wacrm.git "$pin"
git checkout -q --detach FETCH_HEAD
test "$(git rev-parse HEAD)" = "$pin"
git apply --check "$here/tycoons.patch"
git apply --index "$here/tycoons.patch"
git diff --cached --check
printf 'Tycoons CRM prepared in %s\n' "$dest"
