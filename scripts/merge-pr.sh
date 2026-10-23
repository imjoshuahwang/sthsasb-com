#!/usr/bin/env bash
# Merge a PR while GitHub Actions is down: rebase on main in a temp worktree,
# run local CI (which posts the `local-ci` status), squash-merge on green.
# Usage: scripts/merge-pr.sh <pr-number>
set -uo pipefail

if [ $# -ne 1 ] || ! [[ $1 =~ ^[0-9]+$ ]]; then
  echo "usage: scripts/merge-pr.sh <pr-number>" >&2
  exit 2
fi
PR=$1
REPO=$(git rev-parse --show-toplevel) || exit 2
cd "$REPO" || exit 2
HERE=$(cd "$(dirname "$0")" && pwd)

TMPD=$(mktemp -d "${TMPDIR:-/tmp}/merge-pr-$PR.XXXXXX") || exit 2
WTS=()
cleanup() {
  local rc=$?
  trap - EXIT
  for w in "${WTS[@]:-}"; do
    [ -n "$w" ] && git -C "$REPO" worktree remove --force "$w" >/dev/null 2>&1
  done
  git -C "$REPO" worktree prune >/dev/null 2>&1
  rm -rf "$TMPD"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

git fetch origin --quiet || { echo "git fetch failed" >&2; exit 1; }

INFO=$(gh pr view "$PR" --json headRefName,state,baseRefName -q '[.headRefName,.state,.baseRefName] | @tsv') \
  || { echo "cannot read PR #$PR" >&2; exit 1; }
IFS=$'\t' read -r HEAD_BRANCH STATE BASE_BRANCH <<<"$INFO"
[ "$STATE" = OPEN ] || { echo "PR #$PR is $STATE, not OPEN" >&2; exit 1; }
[ "$BASE_BRANCH" = main ] || { echo "PR #$PR targets '$BASE_BRANCH', not main" >&2; exit 1; }

# Rebase the PR branch onto origin/main in a throwaway worktree and push it.
# Sets NEW_SHA and BASE.
rebase_and_push() {
  local wt="$TMPD/rebase-$1"
  git fetch origin --quiet "$HEAD_BRANCH" main || return 1
  git worktree add --detach "$wt" "origin/$HEAD_BRANCH" >/dev/null || return 1
  WTS+=("$wt")
  BASE=$(git rev-parse origin/main)
  if ! git -C "$wt" rebase "$BASE"; then
    git -C "$wt" rebase --abort >/dev/null 2>&1
    echo "REBASE CONFLICT: PR #$PR does not rebase cleanly onto main. Resolve it by hand." >&2
    return 2
  fi
  NEW_SHA=$(git -C "$wt" rev-parse HEAD)
  git -C "$wt" push --force-with-lease="$HEAD_BRANCH:$(git rev-parse "origin/$HEAD_BRANCH")" origin "HEAD:refs/heads/$HEAD_BRANCH" || return 1
}

attempt=1
while :; do
  rebase_and_push "$attempt"; rc=$?
  [ $rc -eq 0 ] || exit 1
  echo "PR #$PR rebased onto ${BASE:0:12}; head ${NEW_SHA:0:12}"

  "$HERE/ci-local.sh" "$NEW_SHA" || { echo "local CI FAILED for ${NEW_SHA:0:12}; not merging." >&2; exit 1; }

  git fetch origin --quiet || exit 1
  if [ "$(git rev-parse origin/main)" = "$BASE" ]; then break; fi
  echo "main moved during CI (was ${BASE:0:12})."
  if [ $attempt -ge 2 ]; then echo "main moved again; giving up." >&2; exit 1; fi
  attempt=$((attempt+1))
  echo "rebasing again (retry once)."
done

if ! gh pr merge "$PR" --squash --match-head-commit "$NEW_SHA"; then
  if [ "$(gh pr view "$PR" --json state -q .state 2>/dev/null)" != MERGED ]; then
    echo "gh pr merge failed (head changed or checks required?)" >&2; exit 1
  fi
  echo "gh pr merge reported an error, but PR #$PR is MERGED; carrying on." >&2
fi
echo "PR #$PR merged."
git push origin --delete "$HEAD_BRANCH" >/dev/null 2>&1 || echo "note: could not delete remote branch $HEAD_BRANCH (best effort)" >&2

# Fresh main check: origin/main must contain the PR's merge commit first.
MERGE_OID=""
for try in 1 2 3 4 5; do
  MERGE_OID=$(gh pr view "$PR" --json mergeCommit -q .mergeCommit.oid 2>/dev/null)
  [ -n "$MERGE_OID" ] && [ "$MERGE_OID" != null ] && break
  sleep 3
done
if [ -z "$MERGE_OID" ] || [ "$MERGE_OID" = null ]; then echo "cannot read PR #$PR merge commit" >&2; exit 1; fi
for try in 1 2 3 4 5; do
  git fetch origin --quiet || exit 1
  git merge-base --is-ancestor "$MERGE_OID" origin/main 2>/dev/null && break
  [ $try -eq 5 ] && { echo "origin/main does not contain merge commit ${MERGE_OID:0:12}; not testing a stale main." >&2; exit 1; }
  sleep 3
done
MAIN_SHA=$(git rev-parse origin/main)
MAIN_WT="$TMPD/main"
git worktree add --detach "$MAIN_WT" "$MAIN_SHA" >/dev/null || exit 1
WTS+=("$MAIN_WT")
if [ -f "$REPO/node_modules/.package-lock.json" ] && cmp -s "$REPO/package-lock.json" "$MAIN_WT/package-lock.json" \
   && [ ! "$REPO/package-lock.json" -nt "$REPO/node_modules/.package-lock.json" ] \
   && cp -c -R "$REPO/node_modules" "$MAIN_WT/node_modules" 2>/dev/null; then
  :
else
  rm -rf "$MAIN_WT/node_modules"
  (cd "$MAIN_WT" && npm ci) || { echo "RED MAIN: npm ci failed on ${MAIN_SHA:0:12}" >&2; exit 2; }
fi
if ! (cd "$MAIN_WT" && DATA_BACKEND=mock npm test); then
  printf '\n!!!!!!!! RED MAIN !!!!!!!!\nnpm test fails on origin/main (%s) after merging PR #%s. Fix or revert now.\n' "${MAIN_SHA:0:12}" "$PR" >&2
  exit 2
fi
echo "main ${MAIN_SHA:0:12} is green."
