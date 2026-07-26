#!/usr/bin/env bash
#
# End-to-end smoke for the Collection (Coleta) slice, against a REAL running stack.
#
#   docker compose up -d
#   pnpm --filter @coleta/api migrate
#   pnpm --filter @coleta/api seed "Laticinio Smoke" +55 11987654321 "Ana Smoke"
#   pnpm --filter @coleta/api dev          # in another terminal
#   apps/api/scripts/smoke-collection.sh
#
# It walks the whole ledger story with curl and asserts the numbers at every step: start, measure,
# idempotency, a loose collection, a link, finalisation, a late entry, a conflict between two runs, the
# dairy's resolution, and a correction to zero. It ends in the database: `collection_events` grew by
# EXACTLY the ten rows the walk writes, and the superseded row is still there with its original litres.
#
# It writes to whatever database the API points at, so run it against a DEV stack. Everything it CREATES
# is named with the RUN_TAG below, so its rows are identifiable afterwards. It also MODIFIES one existing
# row: the logged-in user's own membership, to add the `driver` role — the existing roles are preserved,
# and no other member is touched.
#
# Requires: bash 4+, curl, jq, `od` and GNU `date` (for `date +%s%3N`, the uuidv7 millisecond prefix).
# The two ledger assertions additionally shell out to `docker compose exec postgres psql`, which needs
# the repo ROOT as the working directory; they are skipped, with a warning, when psql is unreachable.
#
# Env overrides: BASE_URL, PHONE_CC, PHONE_NUMBER, OTP_CODE.

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
PHONE_CC="${PHONE_CC:-+55}"
PHONE_NUMBER="${PHONE_NUMBER:-11987654321}"
# The dev master code. `devAuthModule` only mounts outside production (ADR-0006), so this script cannot
# work against a production API — by construction, not by discipline.
OTP_CODE="${OTP_CODE:-000000}"
RUN_TAG="smoke-$(date +%H%M%S)"
TODAY="$(date +%F)"

for tool in curl jq; do
  command -v "$tool" >/dev/null || {
    echo "missing required tool: $tool" >&2
    exit 1
  }
done

RESP_FILE="$(mktemp)"
trap 'rm -f "$RESP_FILE"' EXIT

passed=0
step() { printf '\n\033[1m▸ %s\033[0m\n' "$*"; }
ok() {
  passed=$((passed + 1))
  printf '  \033[32m✓\033[0m %s\n' "$*"
}
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die() {
  printf '  \033[31m✗ %s\033[0m\n' "$*" >&2
  exit 1
}
expect() { # expect <label> <actual> <expected>
  [ "$2" = "$3" ] || die "$1: expected '$3', got '$2' — body: $(head -c 400 "$RESP_FILE")"
  ok "$1 = $3"
}

# --- HTTP -----------------------------------------------------------------------------------------
# `call` prints the STATUS and leaves the body in $RESP_FILE. A command substitution runs in a subshell,
# so a global set inside one would never reach the caller — the file is what crosses that boundary.
#
# A request with NO body deliberately sends no content-type: Fastify rejects `application/json` with an
# empty body with a 400 before any handler runs (the bug that bit the SDK in this slice).
call() { # call <METHOD> <path> <json-body|''> [extra curl args...]
  # The body is POSITIONAL and mandatory — pass '' for a request that has none. Letting curl flags slide
  # into $3 would send the flag as the body and the header as the URL.
  local method="$1" path="$2" body="${3-}"
  shift 2
  if [ $# -gt 0 ]; then shift; fi
  if [ -n "$body" ]; then
    curl -sS -X "$method" "$BASE_URL$path" -H 'content-type: application/json' \
      --data "$body" -o "$RESP_FILE" -w '%{http_code}' "$@"
  else
    curl -sS -X "$method" "$BASE_URL$path" -o "$RESP_FILE" -w '%{http_code}' "$@"
  fi
}
auth() { call "$1" "$2" "${3-}" -H "authorization: Bearer $ACCESS_TOKEN" "${@:4}"; }
field() { jq -r "$1" "$RESP_FILE"; }
raw() { jq "$1" "$RESP_FILE"; }

# A uuidv7 in pure bash: 48-bit millisecond prefix, version nibble 7, variant nibble 8..b. The client
# mints every id in this system and the id IS the resource id, which is what makes a retry idempotent.
# The timestamp prefix also means lexical order is chronological — the rule the projection relies on.
uuidv7() {
  local ts rnd hex variants
  ts=$(printf '%012x' "$(date +%s%3N)")
  rnd=$(od -An -tx1 -N10 /dev/urandom | tr -d ' \n')
  hex="${ts}${rnd}"
  variants=(8 9 a b)
  hex="${hex:0:12}7${hex:13:3}${variants[$((RANDOM % 4))]}${hex:17:15}"
  printf '%s-%s-%s-%s-%s' "${hex:0:8}" "${hex:8:4}" "${hex:12:4}" "${hex:16:4}" "${hex:20:12}"
}

# The ledger assertions read the table DIRECTLY, because the whole point is to check something the API
# will never show: that the superseded row is still there, unchanged. Needs the repo root as cwd.
psql_scalar() {
  docker compose exec -T postgres \
    psql -U "${POSTGRES_USER:-coleta}" -d "${POSTGRES_DB:-coleta}" -tAc "$1" 2>/dev/null |
    tr -d '[:space:]'
}
ledger_count() { psql_scalar 'select count(*) from collection_events'; }

# --- 0. the stack answers ---------------------------------------------------------------------------
step "0. GET /health"
call GET /health '' >/dev/null
[ "$(field .status)" = "ok" ] || die "the API is not answering at $BASE_URL"
ok "the API is up"
LEDGER_BEFORE="$(ledger_count || true)"

# --- 1. login: OTP -> session ------------------------------------------------------------------------
step "1. POST /v1/auth/otp + POST /v1/auth/otp/confirm"
OTP_STATUS=$(call POST /v1/auth/otp "{\"phone\":{\"country_code\":\"$PHONE_CC\",\"number\":\"$PHONE_NUMBER\"}}")
# The 60-second anti-abuse cooldown is real and applies to this script too — the most likely reason a
# re-run fails on its first request. Say so, instead of leaving a bare 429.
if [ "$OTP_STATUS" = "429" ]; then
  # Two different limits (packages/core/src/auth/otp.ts, applied per PHONE *and* per IP in
  # auth/service.ts): a 60s cooldown between sends, and 5 sends per hour. A bare 429 here reads like a
  # broken script, and the per-IP half is the one that surprises — changing PHONE_NUMBER does not help,
  # because every run of this script comes from the same address.
  case "$(field .code)" in
  cooldown) die "OTP cooldown: at most one send per 60s — wait a minute and re-run" ;;
  hourly-cap) die "OTP hourly-cap: 5 sends/hour, per phone AND per IP. Roughly the sixth run of this
     script within an hour from one machine. Wait it out, or clear the window on a DEV database:
     docker compose exec -T postgres psql -U \${POSTGRES_USER:-coleta} -d \${POSTGRES_DB:-coleta} \\
       -c \"delete from otp_codes where created_at > now() - interval '1 hour'\"" ;;
  *) die "OTP refused with 429 / $(field .code)" ;;
  esac
fi
expect "otp status" "$OTP_STATUS" "202"

# `x-client-type: native` is LOAD-BEARING: without it the API treats the caller as the web, puts the
# session in an httpOnly cookie scoped to /v1/auth and omits `session_token` from the body (ADR-0005).
expect "otp/confirm status" \
  "$(call POST /v1/auth/otp/confirm \
    "{\"phone\":{\"country_code\":\"$PHONE_CC\",\"number\":\"$PHONE_NUMBER\"},\"code\":\"$OTP_CODE\"}" \
    -H 'x-client-type: native')" \
  "201"
SESSION_TOKEN=$(field '.session_token // empty')
COMPANY_ID=$(field '.companies[0].company_id // empty')
[ -n "$SESSION_TOKEN" ] && [ -n "$COMPANY_ID" ] || die "no session/company — is this phone seeded?"
ok "session opened on company $COMPANY_ID"

mint_access_token() {
  call POST /v1/auth/access-tokens "{\"company_id\":\"$COMPANY_ID\"}" \
    -H "authorization: Bearer $SESSION_TOKEN" >/dev/null
  ACCESS_TOKEN=$(field '.access_token // empty')
  [ -n "$ACCESS_TOKEN" ] || die "could not mint an access token: $(head -c 400 "$RESP_FILE")"
}

# --- 2/3. an access token, the driver role, then a FRESH access token ---------------------------------
step "2. POST /v1/auth/access-tokens"
mint_access_token
ok "admin access token minted"

step "3. PUT /v1/access/members/{id}/roles — the same person drives and administers"
# WHOSE membership: the logged-in user's, resolved from the token, never "the first row of the list".
# The list is ordered invites-first then memberships A-Z, so [0] is somebody ELSE in any real dairy —
# and this endpoint REPLACES the whole role set, so guessing here would strip a colleague's roles and
# still leave this script's token without `driver`.
call GET /v1/auth/me '' -H "authorization: Bearer $SESSION_TOKEN" >/dev/null
USER_ID=$(field '.user_id // empty')
[ -n "$USER_ID" ] || die "GET /v1/auth/me did not answer with a user_id"

auth GET '/v1/access/members?limit=200' >/dev/null
MINE=$(jq --arg u "$USER_ID" -c \
  '[.items[] | select(.type=="membership" and .user_id == $u)][0] // empty' "$RESP_FILE")
[ -n "$MINE" ] || die "no membership for user $USER_ID on the first page of /v1/access/members"
MEMBERSHIP_ID=$(jq -r .membership_id <<<"$MINE")
# The roles are REPLACED wholesale, so the union is built here — adding `driver` must not cost `admin`,
# nor any other role this membership already holds.
ROLES=$(jq -c '{ roles: (.roles + ["driver"] | unique) }' <<<"$MINE")
expect "set roles status" "$(auth PUT "/v1/access/members/$MEMBERSHIP_ID/roles" "$ROLES")" "200"
# The roles live IN the access token, so the one already in hand still says admin-only.
mint_access_token
ok "access token re-issued, now carrying $(jq -c .roles <<<"$ROLES")"

# --- 4. the catalog the run needs ----------------------------------------------------------------------
step "4. localities, producers and a route"
LOC_A=$(uuidv7)
LOC_B=$(uuidv7)
PROD_A=$(uuidv7)
PROD_B=$(uuidv7)
PROD_C=$(uuidv7)
ROUTE=$(uuidv7)

expect "create locality A" \
  "$(auth POST /v1/catalog/localities "{\"id\":\"$LOC_A\",\"name\":\"Sede $RUN_TAG\"}")" "201"
expect "create locality B" \
  "$(auth POST /v1/catalog/localities "{\"id\":\"$LOC_B\",\"name\":\"Fora da rota $RUN_TAG\"}")" "201"
expect "create producer A" \
  "$(auth POST /v1/catalog/producers \
    "{\"id\":\"$PROD_A\",\"name\":\"Produtor A $RUN_TAG\",\"locality_id\":\"$LOC_A\"}")" "201"
expect "create producer B" \
  "$(auth POST /v1/catalog/producers \
    "{\"id\":\"$PROD_B\",\"name\":\"Produtor B $RUN_TAG\",\"locality_id\":\"$LOC_A\"}")" "201"
# C lives OUTSIDE the route on purpose: linking a loose collection to a producer the run's snapshot
# already carries is refused, because the litres would then be counted twice.
expect "create producer C (outside the route)" \
  "$(auth POST /v1/catalog/producers \
    "{\"id\":\"$PROD_C\",\"name\":\"Produtor C $RUN_TAG\",\"locality_id\":\"$LOC_B\"}")" "201"
expect "create route" \
  "$(auth POST /v1/routes "{\"id\":\"$ROUTE\",\"name\":\"Rota $RUN_TAG\",\"weekday\":\"monday\",
    \"driver_id\":\"$USER_ID\",\"locality_ids\":[\"$LOC_A\"],\"quality\":{\"tests\":[]}}")" "201"

# --- 5. the run freezes the roster ----------------------------------------------------------------------
step "5. POST /v1/collection/runs — the roster is frozen at start"
RUN1=$(uuidv7)
expect "start run status" \
  "$(auth POST /v1/collection/runs \
    "{\"id\":\"$RUN1\",\"route_id\":\"$ROUTE\",\"collection_date\":\"$TODAY\"}")" "201"
expect "the snapshot already carries both producers" "$(raw '[.localities[].producers[]] | length')" "2"
expect "and both read null, not 0" \
  "$(raw '[.localities[].producers[] | select(.liters == null)] | length')" "2"
expect "pending_count" "$(field .pending_count)" "2"

# --- 6. measurements, and the idempotency of a retry ------------------------------------------------------
step "6. POST /runs/{id}/entries — a measurement, then the very same one again"
ENTRY_A1=$(uuidv7)
expect "first entry status" \
  "$(auth POST "/v1/collection/runs/$RUN1/entries" \
    "{\"id\":\"$ENTRY_A1\",\"producer_id\":\"$PROD_A\",\"liters\":100}")" "201"
expect "total after A=100" "$(field .total_liters)" "100"

expect "the replay answers 200, not 409" \
  "$(auth POST "/v1/collection/runs/$RUN1/entries" \
    "{\"id\":\"$ENTRY_A1\",\"producer_id\":\"$PROD_A\",\"liters\":100}")" "200"
expect "and the total is untouched" "$(field .total_liters)" "100"

ENTRY_B1=$(uuidv7)
expect "second entry status" \
  "$(auth POST "/v1/collection/runs/$RUN1/entries" \
    "{\"id\":\"$ENTRY_B1\",\"producer_id\":\"$PROD_B\",\"liters\":50}")" "201"
expect "total after B=50" "$(field .total_liters)" "150"

# --- 7. a loose collection stays out of the total ------------------------------------------------------------
step "7. POST /runs/{id}/loose-entries — 90 L nobody has attributed yet"
LOOSE=$(uuidv7)
expect "loose entry status" \
  "$(auth POST "/v1/collection/runs/$RUN1/loose-entries" \
    "{\"id\":\"$LOOSE\",\"liters\":90,\"note\":\"leite na estrada $RUN_TAG\"}")" "201"
expect "the total does NOT grow" "$(field .total_liters)" "150"
expect "but the run lists it, unattributed" \
  "$(raw '[.loose_entries[] | select(.producer_id == null)] | length')" "1"

auth GET /v1/collection/loose-entries >/dev/null
expect "the loose queue carries it" \
  "$(jq --arg id "$LOOSE" '[.items[] | select(.entry_id == $id)] | length' "$RESP_FILE")" "1"
PENDING_LITERS=$(field .pending_liters)
[ "$PENDING_LITERS" -ge 90 ] || die "pending_liters ($PENDING_LITERS) should include the 90 L"
ok "pending_liters = $PENDING_LITERS (≥ 90; older pending rows may add to it)"

# --- 8. linking it is what makes the litres count ---------------------------------------------------------------
step "8. POST /loose-entries/{id}/resolution — link"
expect "link status" \
  "$(auth POST "/v1/collection/loose-entries/$LOOSE/resolution" \
    "{\"id\":\"$(uuidv7)\",\"action\":\"link\",\"producer_id\":\"$PROD_C\"}")" "201"
expect "it left the queue" \
  "$(jq --arg id "$LOOSE" '[.items[] | select(.entry_id == $id)] | length' "$RESP_FILE")" "0"
auth GET "/v1/collection/runs/$RUN1" >/dev/null
expect "and the total grew by 90" "$(field .total_liters)" "240"

# Linking to a producer the snapshot ALREADY carries is refused — the litres would count twice.
LOOSE2=$(uuidv7)
auth POST "/v1/collection/runs/$RUN1/loose-entries" "{\"id\":\"$LOOSE2\",\"liters\":7}" >/dev/null
expect "linking into the snapshot is refused" \
  "$(auth POST "/v1/collection/loose-entries/$LOOSE2/resolution" \
    "{\"id\":\"$(uuidv7)\",\"action\":\"link\",\"producer_id\":\"$PROD_A\"}")" "409"
expect "with the stable code" "$(field .code)" "producer already in run snapshot"
expect "discarding it instead" \
  "$(auth POST "/v1/collection/loose-entries/$LOOSE2/resolution" \
    "{\"id\":\"$(uuidv7)\",\"action\":\"discard\"}")" "201"

# --- 9. finalising is hard for the app, never for the server -------------------------------------------------------
step "9. POST /runs/{id}/finalization, then a LATE entry"
expect "finalization status" "$(auth POST "/v1/collection/runs/$RUN1/finalization")" "200"
expect "run status" "$(field .status)" "finalized"

ENTRY_A2=$(uuidv7)
expect "a late entry is ACCEPTED, not refused" \
  "$(auth POST "/v1/collection/runs/$RUN1/entries" \
    "{\"id\":\"$ENTRY_A2\",\"producer_id\":\"$PROD_A\",\"liters\":120}")" "201"
expect "and it becomes the run's answer for A" \
  "$(jq --arg p "$PROD_A" '[.localities[].producers[] | select(.producer_id==$p)][0].liters' "$RESP_FILE")" "120"
expect "total re-stated" "$(field .total_liters)" "260"

# --- 10. a second run on the same route and day IS the conflict ---------------------------------------------------
step "10. a second run, same route, same day"
RUN2=$(uuidv7)
expect "the second run is accepted (no unique index on the tuple)" \
  "$(auth POST /v1/collection/runs \
    "{\"id\":\"$RUN2\",\"route_id\":\"$ROUTE\",\"collection_date\":\"$TODAY\"}")" "201"
expect "the other driver's value for A" \
  "$(auth POST "/v1/collection/runs/$RUN2/entries" \
    "{\"id\":\"$(uuidv7)\",\"producer_id\":\"$PROD_A\",\"liters\":95}")" "201"

auth GET /v1/collection/conflicts >/dev/null
ITEM=$(jq --arg p "$PROD_A" '[.items[] | select(.producer.id == $p)][0]' "$RESP_FILE")
[ "$ITEM" != "null" ] || die "producer A should be in the conflicts queue"
expect "two current parts, not three events" "$(jq '.measurements | length' <<<"$ITEM")" "2"
expect "the two competing values" "$(jq -c '[.measurements[].liters] | sort' <<<"$ITEM")" "[95,120]"

# --- 11. the dairy decides, and the decision sticks ------------------------------------------------------------------
step "11. POST /resolutions — the dairy types its own value"
expect "resolution status" \
  "$(auth POST /v1/collection/resolutions \
    "{\"id\":\"$(uuidv7)\",\"producer_id\":\"$PROD_A\",\"collection_date\":\"$TODAY\",\"liters\":110}")" "201"
expect "the pair left the queue" \
  "$(jq --arg p "$PROD_A" '[.items[] | select(.producer.id == $p)] | length' "$RESP_FILE")" "0"

for run in "$RUN1" "$RUN2"; do
  auth GET "/v1/collection/runs/$run" >/dev/null
  ROW=$(jq --arg p "$PROD_A" '[.localities[].producers[] | select(.producer_id==$p)][0]' "$RESP_FILE")
  expect "run ${run:0:13} reads the dairy value" "$(jq -r .liters <<<"$ROW")" "110"
  expect "run ${run:0:13} flags it replaced" "$(jq -r .replaced <<<"$ROW")" "true"
  RESOLVED_ENTRY=$(jq -r .entry_id <<<"$ROW")
done

# A resolution belongs to NO run, so correcting it is refused BEFORE anything is written.
expect "correcting a resolution is refused" \
  "$(auth POST "/v1/collection/entries/$RESOLVED_ENTRY/corrections" \
    "{\"id\":\"$(uuidv7)\",\"liters\":1}")" "409"
expect "with the stable code" "$(field .code)" "entry is not a run measurement"

# --- 12. a correction to zero IS this system's delete -------------------------------------------------------------------
step "12. POST /entries/{id}/corrections — liters: 0"
expect "correction status" \
  "$(auth POST "/v1/collection/entries/$ENTRY_B1/corrections" "{\"id\":\"$(uuidv7)\",\"liters\":0}")" "201"
expect "B now reads 0 L" \
  "$(jq --arg p "$PROD_B" '[.localities[].producers[] | select(.producer_id==$p)][0].liters' "$RESP_FILE")" "0"
# 0 is a VALUE, not an absence: B is still "recorded", and its locality still counts as visited.
expect "recorded_count still counts B" "$(field .recorded_count)" "2"
expect "pending_count did not grow" "$(field .pending_count)" "0"
expect "the total lost B's 50 L" "$(field .total_liters)" "200"

# --- 13. the ledger is append-only, checked where the API cannot lie about it ---------------------------------------------
step "13. the ledger is append-only"
# The walk writes EXACTLY these ten rows, and the 409s above write none:
#   A=100 · B=50 · loose 90 · link · loose 7 · discard · A=120 late · A=95 (run 2) · resolution · B→0
# `-gt` is NOT enough: if a correction ever became an UPDATE, the count would still grow (by 9), and a
# "greater than" check would report green while the central invariant of the domain was broken.
EXPECTED_INSERTS=10
LEDGER_AFTER="$(ledger_count || true)"
if [ -n "$LEDGER_BEFORE" ] && [ -n "$LEDGER_AFTER" ]; then
  expect "collection_events grew by exactly $EXPECTED_INSERTS (from $LEDGER_BEFORE)" \
    "$LEDGER_AFTER" "$((LEDGER_BEFORE + EXPECTED_INSERTS))"
  # And the superseded row itself: still there, still carrying the ORIGINAL 50 L. This is the one fact
  # no endpoint will ever show — the projection only ever answers with the current value.
  expect "the superseded event still reads its original litres" \
    "$(psql_scalar "select liters from collection_events where id = '$ENTRY_B1'")" "50"
  expect "and the correction points at it" \
    "$(psql_scalar "select count(*) from collection_events
        where supersedes_ids @> ARRAY['$ENTRY_B1']::uuid[]")" "1"
else
  warn "psql unreachable — skipped the append-only assertions (exact delta and superseded row)"
fi

printf '\n\033[32m%d assertions passed\033[0m — %s, company %s, runs %s / %s\n' \
  "$passed" "$RUN_TAG" "$COMPANY_ID" "${RUN1:0:8}" "${RUN2:0:8}"
