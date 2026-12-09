#!/bin/sh
# Project-only projection for omp's flat skill catalog. Never installs the QA runner.
set -eu
[ "$#" -eq 1 ] && [ -d "$1" ] || { echo 'usage: sh install-omp.sh <existing-project>' >&2; exit 1; }
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
root=$(CDPATH= cd -- "$1" && pwd -P)
dir=$root
for part in .agents skills shakedown-understand; do
  dir=$dir/$part
  [ ! -L "$dir" ] || { echo "refusing symlink: $dir" >&2; exit 1; }
  [ -d "$dir" ] || mkdir -- "$dir"
done
file=$dir/SKILL.md
tmp=$(mktemp "$dir/.understand.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
sed 's/^name: understand$/name: shakedown:understand/' "$source_dir/skills/understand/SKILL.md" > "$tmp"
if [ -L "$file" ]; then
  echo "refusing symlink: $file" >&2; exit 1
elif [ -e "$file" ]; then
  [ -f "$file" ] && cmp -s "$tmp" "$file" || { echo "existing skill differs; review $file before replacing it" >&2; exit 1; }
else
  ln "$tmp" "$file"
fi
printf 'omp project skill: %s\n' "$file"
