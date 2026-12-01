#!/usr/bin/env bash
set -euo pipefail

target=$(git rev-parse --verify HEAD)
previous=$(git describe --abbrev=0 --tags --match 'v[0-9]*' "${target}^")
temporary=$(mktemp -d)
worktree="$temporary/site"
cleanup() {
  git worktree remove --force "$worktree" 2>/dev/null || true
  rmdir "$temporary"
}
trap cleanup EXIT

git worktree add --quiet --detach "$worktree" "$previous"
test_file=src/content/posts/post-master-upgrade-test.md
mkdir -p "$worktree/src/content/posts"
printf '%s\n' '# Keep this site note' > "$worktree/$test_file"
git -C "$worktree" add -- "$test_file"
git -C "$worktree" -c user.name='Post Master CI' -c user.email='post-master@example.invalid' \
  -c commit.gpgsign=false commit --quiet -m 'Add site-specific note'

(
  cd "$worktree"
  bash "$OLDPWD/scripts/upgrade-template.sh" "$previous" "$target"
  test "$(cat .post-master-template-version)" = "$(git show "$target:.post-master-template-version")"
  git diff --cached --exit-code -- site.config.json src/content src/assets public .github
  test "$(cat "$test_file")" = '# Keep this site note'
)
