#!/usr/bin/env bash
# Local CI: replicates .github/workflows/release-gate.yml (quality) and
# contract-db.yml (smoke, contract-db) in a clean detached worktree of REF.
# Usage: scripts/ci-local.sh [ref] [--no-status]
# Posts the `local-ci` commit status (pending, then success/failure) unless --no-status.
set -uo pipefail

REF=HEAD
POST_STATUS=1
for a in "$@"; do
  case "$a" in
    --no-status) POST_STATUS=0 ;;
    -h|--help) sed -n '2,5p' "$0"; exit 0 ;;
    -*) echo "unknown flag: $a" >&2; exit 2 ;;
    *) REF=$a ;;
  esac
done

REPO=$(git rev-parse --show-toplevel) || exit 2
SHA=$(git -C "$REPO" rev-parse --verify "$REF^{commit}") || { echo "cannot resolve ref: $REF" >&2; exit 2; }
SHORT=${SHA:0:12}
TMPD=$(mktemp -d "${TMPDIR:-/tmp}/ci-local-$SHORT.XXXXXX") || exit 2
WT=$TMPD/wt
LOG=$TMPD/ci-local.log
STARTED_SUPABASE=0
PENDING_POSTED=0
FINAL_POSTED=0
T0=$(date +%s)

exec > >(tee "$LOG") 2>&1

cleanup() {
  local rc=$?
  trap - EXIT
  if [ "$PENDING_POSTED" = 1 ] && [ "$FINAL_POSTED" = 0 ]; then
    post_status error "interrupted before finishing"
  fi
  if [ "$STARTED_SUPABASE" = 1 ] && [ -d "$WT" ]; then
    (cd "$WT" && supabase stop --no-backup >/dev/null 2>&1)
  fi
  git -C "$REPO" worktree remove --force "$WT" >/dev/null 2>&1
  git -C "$REPO" worktree prune >/dev/null 2>&1
  echo "log: $LOG"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

NAMES=(); RESULTS=(); SECS=(); NOTES=(); BLOCKING=()

record() { # name result secs blocking note
  NAMES+=("$1"); RESULTS+=("$2"); SECS+=("$3"); BLOCKING+=("$4"); NOTES+=("${5:-}")
}

run_step() { # name blocking cmd...
  local name=$1 blocking=$2; shift 2
  echo; echo "=== $name ==="
  local s rc d
  s=$(date +%s)
  (cd "$WT" && eval "$*")
  rc=$?
  d=$(( $(date +%s) - s ))
  if [ $rc -eq 0 ]; then record "$name" PASS "$d" "$blocking"; else record "$name" FAIL "$d" "$blocking" "exit $rc"; fi
  return $rc
}

skip_step() { # name blocking reason
  echo; echo "=== $1 === SKIPPED: $3"
  record "$1" SKIPPED 0 "$2" "$3"
}

post_status() { # state description
  [ "$POST_STATUS" = 1 ] && [ "${STATUS_OK:-1}" = 1 ] || return 0
  local desc=${2:0:140}
  if ! (cd "$REPO" && gh api "repos/{owner}/{repo}/statuses/$SHA" -f state="$1" -f context=local-ci -f description="$desc" >/dev/null 2>&1); then
    echo "WARN: could not post local-ci status '$1' (is $SHORT pushed to the remote? is gh authed?)" >&2
    STATUS_OK=0
    return 1
  fi
}

echo "local CI for $SHA ($REF)"
git -C "$REPO" worktree add --detach "$WT" "$SHA" >/dev/null || { echo "worktree add failed" >&2; exit 2; }
post_status pending "local CI running" && PENDING_POSTED=1

# Dependencies: APFS-clone the main checkout's node_modules when its lockfile is
# identical and node_modules is not older than it; otherwise a real npm ci.
install_deps() {
  if [ -f "$REPO/node_modules/.package-lock.json" ] \
     && cmp -s "$REPO/package-lock.json" "$WT/package-lock.json" \
     && [ ! "$REPO/package-lock.json" -nt "$REPO/node_modules/.package-lock.json" ] \
     && cp -c -R "$REPO/node_modules" "$WT/node_modules" 2>/dev/null; then
    echo "node_modules cloned from $REPO (lockfile identical)"
    return 0
  fi
  rm -rf "$WT/node_modules"
  npm ci
}
run_step "install" 1 install_deps
INSTALL_RC=$?

export DATA_BACKEND=mock
DOCKER_OK=0; docker info >/dev/null 2>&1 && DOCKER_OK=1
HAVE_SUPABASE=0; command -v supabase >/dev/null 2>&1 && HAVE_SUPABASE=1
HAVE_PSQL=0; command -v psql >/dev/null 2>&1 && HAVE_PSQL=1

if [ $INSTALL_RC -eq 0 ]; then
  # quality (release-gate.yml)
  run_step "lint" 1 "npm run lint"
  run_step "typecheck" 1 "npm run typecheck"
  run_step "schema:check" 1 "npm run schema:check"
  if [ $DOCKER_OK = 1 ] && [ $HAVE_SUPABASE = 1 ]; then
    run_step "schema:types:check" 1 "SCHEMA_TYPES_OUT='$TMPD/database.types.ts' npm run schema:types:check"
  elif [ $DOCKER_OK = 0 ]; then
    skip_step "schema:types:check" 1 "no Docker runtime"
  else
    skip_step "schema:types:check" 1 "supabase CLI not installed"
  fi
  run_step "test" 1 "npm test"
  run_step "build" 1 "npm run build"

  # smoke (contract-db.yml)
  PORT=
  for p in $(seq 3177 3199); do
    if ! lsof -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then PORT=$p; break; fi
  done
  if run_step "playwright-install" 1 "npx playwright install chromium"; then
    if [ -n "$PORT" ]; then
      run_step "smoke" 1 "PORT=$PORT npm run smoke"
    else
      skip_step "smoke" 1 "no free port in 3177-3199"
    fi
  else
    skip_step "smoke" 1 "playwright install failed"
  fi

  # contract-db (non-blocking; last and sequential so ports and the DB are ours)
  CDB_REASON=
  if [ $DOCKER_OK = 0 ]; then CDB_REASON="no Docker runtime"
  elif [ $HAVE_SUPABASE = 0 ]; then CDB_REASON="supabase CLI not installed"
  elif [ $HAVE_PSQL = 0 ]; then CDB_REASON="psql not installed"
  elif (cd "$WT" && supabase status >/dev/null 2>&1); then
    CDB_REASON="local Supabase (asb-signup) already running; db reset would wipe it"
  fi
  if [ -n "$CDB_REASON" ]; then
    for s in supabase-start supabase-test-db test:contract-db db-integrity; do skip_step "contract-db:$s" 0 "$CDB_REASON"; done
  else
    STARTED_SUPABASE=1 # even a partial start may leave containers behind
    if run_step "contract-db:supabase-start" 0 "supabase start"; then
      run_step "contract-db:supabase-test-db" 0 "supabase test db"
      run_step "contract-db:test:contract-db" 0 "npm run test:contract-db"
      run_step "contract-db:db-integrity" 0 "DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres node --test tests/db-integrity.test.mjs"
    else
      for s in supabase-test-db test:contract-db db-integrity; do skip_step "contract-db:$s" 0 "supabase start failed"; done
    fi
    (cd "$WT" && supabase stop --no-backup >/dev/null 2>&1) && STARTED_SUPABASE=0
  fi
fi

# Summary
TOTAL=$(( $(date +%s) - T0 ))
fmt() { printf '%dm%02ds' $(( $1 / 60 )) $(( $1 % 60 )); }
echo; echo "================ local CI summary ($SHORT) ================"
printf '%-38s %-8s %7s  %s\n' STEP RESULT TIME NOTE
npass=0; nran=0; blocking_fail=(); nb_fail=(); skipped=(); blocking_skipped=()
for i in "${!NAMES[@]}"; do
  label=${NAMES[$i]}; r=${RESULTS[$i]}; note=${NOTES[$i]}
  [ "${BLOCKING[$i]}" = 0 ] && label="$label (non-blocking)"
  [ "$r" = SKIPPED ] && note="SKIPPED: $note"
  printf '%-38s %-8s %7s  %s\n' "$label" "$r" "$(fmt "${SECS[$i]}")" "$note"
  case "$r" in
    PASS) npass=$((npass+1)); nran=$((nran+1)) ;;
    FAIL) nran=$((nran+1)); if [ "${BLOCKING[$i]}" = 1 ]; then blocking_fail+=("${NAMES[$i]}"); else nb_fail+=("${NAMES[$i]}"); fi ;;
    SKIPPED) skipped+=("${NAMES[$i]}"); [ "${BLOCKING[$i]}" = 1 ] && blocking_skipped+=("${NAMES[$i]}") ;;
  esac
done
echo "total wall time: $(fmt "$TOTAL")"

if [ ${#blocking_fail[@]} -gt 0 ] || [ ${#blocking_skipped[@]} -gt 0 ]; then STATE=failure; else STATE=success; fi
SKIP_TXT=
if [ ${#skipped[@]} -gt 0 ]; then
  SKIP_TXT="SKIPPED: $(printf '%s\n' "${skipped[@]}" | sed 's/^contract-db:.*/contract-db/' | sort -u | paste -sd, -)"
  echo "WARNING: ${#skipped[@]} step(s) SKIPPED, not verified."
fi
if [ $STATE = success ]; then DESC="pass $npass/$nran"; else DESC="FAIL: ${blocking_fail[*]:-} ${blocking_skipped[*]:-}"; DESC=${DESC% }; fi
[ ${#nb_fail[@]} -gt 0 ] && DESC="$DESC; non-blocking FAIL: ${nb_fail[*]}"
[ -n "$SKIP_TXT" ] && DESC="$DESC; $SKIP_TXT"
DESC="$DESC; $(fmt "$TOTAL")"
echo "RESULT: $STATE ($DESC)"
post_status "$STATE" "$DESC"
FINAL_POSTED=1
[ $STATE = success ] && exit 0 || exit 1
