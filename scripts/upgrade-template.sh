#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 ]]; then
  printf 'Usage: bash scripts/upgrade-template.sh <installed-ref> <target-ref>\n' >&2
  exit 2
fi

cd "$(git rev-parse --show-toplevel)"
if [[ ! -f site.config.json || ! -d src/content ]]; then
  printf 'Run this from a Post Master website repository.\n' >&2
  exit 2
fi
if [[ -n "$(git status --porcelain)" ]]; then
  printf 'Commit or stash local changes before applying a template update.\n' >&2
  exit 2
fi

installed=$(git rev-parse --verify --end-of-options "$1^{commit}")
target=$(git rev-parse --verify --end-of-options "$2^{commit}")
patch_file=$(mktemp)
trap 'rm -f -- "$patch_file"' EXIT

git diff --binary --full-index --no-ext-diff "$installed" "$target" -- \
  .post-master-template-version astro.config.mjs package.json package-lock.json tsconfig.json \
  scripts src/components src/layouts src/pages src/plugins src/styles src/utils \
  src/content.config.ts src/i18n.ts src/site.config.ts > "$patch_file"

if [[ ! -s "$patch_file" ]]; then
  printf 'The selected releases have no changes in the template files.\n'
  exit 0
fi

if ! git apply --3way --index "$patch_file"; then
  printf 'Review the affected files with git status and resolve conflicts before committing.\n' >&2
  exit 1
fi

printf 'Template files are staged. Review with git diff --cached, then build and test before committing.\n'
