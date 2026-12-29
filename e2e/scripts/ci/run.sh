#!/usr/bin/env bash
# Campusly UI audit CI entrypoint.
#   - Kills any previously running local demo stack and boots the full real stack fresh
#   - Starts H5 dev server and resets/seeds deterministic demo data
#   - Records the whole headed Chrome window continuously (Xvfb + ffmpeg, crash-safe segments)
#   - Runs every auto-discovered Playwright case serially, marks PASS/FAIL/BLOCKED
#   - Produces raw-window.mp4, results.json, case-index.csv, report.html
#
# Usage:
#   scripts/ci/run.sh [--only <id[,id...]>] [--no-boot] [--strict] [--run-id <id>]
set -euo pipefail

E2E_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEMO_DIR="/home/chandra/Projects/campusly-ai-engine/.local/demo-deploy"
H5_DIR="$(cd "$E2E_DIR/.." && pwd)"

ONLY=""
BOOT=1
STRICT=0
RUN_ID="${RUN_ID:-$(date +%Y%m%d-%H%M%S)}"
SCREEN_W="${SCREEN_W:-600}"
SCREEN_H="${SCREEN_H:-1100}"

usage() {
  cat <<'EOF'
Usage: scripts/ci/run.sh [options]

Options:
  --only <id[,id...]>   Run only these case IDs (auto-discovered as usual; fresh stack still boots unless --no-boot)
  --no-boot             Skip killing/booting the stack, H5 server and seeding (assumes stack + H5 already running)
  --strict              Exit non-zero if any case is FAIL or BLOCKED
  --run-id <id>         Use a specific run folder name under e2e/artifacts/runs/
  -h, --help            Show this help
EOF
}

while (($# > 0)); do
  case "$1" in
    --only)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      ONLY="$2"
      shift 2
      ;;
    --no-boot)
      BOOT=0
      shift
      ;;
    --strict)
      STRICT=1
      shift
      ;;
    --run-id)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      RUN_ID="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

# Avoid colliding with an existing run folder.
BASE_RUN_ID="$RUN_ID"
n=2
while [[ -e "$E2E_DIR/artifacts/runs/$RUN_ID" ]]; do
  RUN_ID="${BASE_RUN_ID}-${n}"
  n=$((n + 1))
done

RUN_DIR="$E2E_DIR/artifacts/runs/$RUN_ID"
LOG_DIR="$RUN_DIR/logs"
VIDEO_DIR="$RUN_DIR/video"
mkdir -p "$LOG_DIR" "$VIDEO_DIR" "$RUN_DIR/screenshots" "$RUN_DIR/traces"
RUNNER_LOG="$LOG_DIR/runner.log"
exec > >(tee -a "$RUNNER_LOG") 2>&1

log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

port_pid_owner() {
  local port="$1"
  ss -ltnpH "sport = :$port" 2>/dev/null | grep -oP 'pid=\K[0-9]+' | head -1 || true
}

wait_http_ok() {
  local url="$1" timeout="${2:-60}"
  for _ in $(seq 1 "$timeout"); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "Timed out waiting for $url" >&2
  return 1
}

wait_http_any() {
  local url="$1" timeout="${2:-60}"
  for _ in $(seq 1 "$timeout"); do
    if curl -s -o /dev/null --max-time 2 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  echo "Timed out waiting for any HTTP response from $url" >&2
  return 1
}

stop_old_stack() {
  log "Stopping previously running Campusly stacks / stale containers..."
  bash "$DEMO_DIR/down.sh" >"$LOG_DIR/stack-down.log" 2>&1 || true

  local stale
  stale="$(docker ps --format '{{.Names}}' 2>/dev/null | grep -E '^(cams|cams-|campusly|campusly-)' | grep -v 'tailscale' || true)"
  if [[ -n "$stale" ]]; then
    echo "$stale" | xargs -r docker stop >/dev/null 2>&1 || true
  fi

  # Stop a previously running H5 dev server on 5173 (owned by this user).
  local pid
  pid="$(port_pid_owner 5173)"
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    sleep 1
    kill -9 "$pid" 2>/dev/null || true
  fi
  sleep 1
}

boot_stack() {
  stop_old_stack

  log "Starting full local stack (up.sh)..."
  if ! bash "$DEMO_DIR/up.sh" >"$LOG_DIR/stack-up.log" 2>&1; then
    tail -60 "$LOG_DIR/stack-up.log" >&2 || true
    echo "up.sh failed; see $LOG_DIR/stack-up.log" >&2
    return 1
  fi

  log "Starting H5 dev server on 127.0.0.1:5173..."
  (
    cd "$H5_DIR"
    exec setsid npm run dev:h5 -- --host 127.0.0.1 --port 5173 --strictPort
  ) >"$LOG_DIR/h5-dev.log" 2>&1 &
  H5_PID=$!
  if ! wait_http_ok "http://127.0.0.1:5173/" 90; then
    tail -40 "$LOG_DIR/h5-dev.log" >&2 || true
    return 1
  fi

  log "Resetting & seeding demo data..."
  # Clear residual runtime tables that the seed script cannot delete via FK cascade,
  # so --reset always starts from a deterministic demo database.
  docker exec -i campusly-demo-core-db-1 psql -U chandra -d camps_db -v ON_ERROR_STOP=1 -q -c \
    "TRUNCATE TABLE activity_team_memberships, activity_teams, team_registration_events, team_registration_requests, block_batch_activity_serves, block_batches, student_blocks, certificates, collection_posts, collections, comments, post_activities, post_likes, post_reads, posts, reports, competition_profiles, competition_results, organization_power_grants, scheduled_action_events, scheduled_actions, special_check_windows, special_checks, special_qr_keys, stamp_rules, stamps, admin_audit_log RESTART IDENTITY CASCADE;" \
    >/dev/null 2>&1 || true
  if ! bash "$DEMO_DIR/reset-demo.sh" --reset --mode now >"$LOG_DIR/seed.log" 2>&1; then
    tail -60 "$LOG_DIR/seed.log" >&2 || true
    echo "reset-demo.sh failed; see $LOG_DIR/seed.log" >&2
    return 1
  fi
  # Deterministic cache reset even if the seeder skipped host Redis; harmless if already flushed.
  docker exec campusly-demo-core-redis-1 redis-cli -n 0 FLUSHDB >/dev/null 2>&1 || true

  # The demo up.sh starts db/redis/backend but not the async registration worker;
  # start it in the backend container so Redis-stream registrations persist to Postgres.
  docker exec campusly-demo-core-backend-1 sh -c 'pkill -f registration_worker >/dev/null 2>&1 || true' >/dev/null 2>&1 || true
  docker exec -d campusly-demo-core-backend-1 sh -c 'python -m app.workers.registration_worker > /tmp/registration-worker.log 2>&1' || true
  sleep 2

  log "Health gate: H5 5173, Core 8001, AI 8095, Messaging 28094..."
  wait_http_ok "http://127.0.0.1:5173/" 60
  wait_http_ok "http://127.0.0.1:8001/docs" 60
  wait_http_ok "http://127.0.0.1:8095/readyz" 60
  wait_http_ok "http://127.0.0.1:28094/readyz" 60
  log "Health gate OK: H5 5173, Core 8001, AI 8095, Messaging 28094."
  log "Stack is ready."
}

DISPLAY_NUM=""
XVFB_PID=""
FFPID=""
H5_PID=""

stop_recorder() {
  if [[ -n "$FFPID" ]] && kill -0 "$FFPID" 2>/dev/null; then
    kill -INT "$FFPID" 2>/dev/null || true
    # Give ffmpeg time to finalize the current segment, then force it down.
    for _ in $(seq 1 50); do
      if ! kill -0 "$FFPID" 2>/dev/null; then break; fi
      sleep 0.1
    done
    if kill -0 "$FFPID" 2>/dev/null; then
      kill -TERM "$FFPID" 2>/dev/null || true
      sleep 1
    fi
    if kill -0 "$FFPID" 2>/dev/null; then
      kill -KILL "$FFPID" 2>/dev/null || true
    fi
    wait "$FFPID" 2>/dev/null || true
  fi
  FFPID=""
}

cleanup() {
  set +e
  stop_recorder
  if [[ -n "$XVFB_PID" ]] && kill -0 "$XVFB_PID" 2>/dev/null; then
    kill "$XVFB_PID" 2>/dev/null || true
  fi
  # Stop the H5 dev server we started (process group if possible, then port owner).
  if [[ -n "$H5_PID" ]]; then
    kill -TERM -- "-$H5_PID" 2>/dev/null || true
    sleep 0.5
  fi
  local pid; pid="$(port_pid_owner 5173)"
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
}
trap cleanup EXIT

if [[ "$BOOT" -eq 1 ]]; then
  boot_stack
else
  log "Skipping stack boot (--no-boot)."
  wait_http_ok "http://127.0.0.1:5173/" 30
fi

# Pick a free X display and start Xvfb.
for d in $(seq 90 120); do
  if [[ ! -e "/tmp/.X${d}-lock" && ! -e "/tmp/.X11-unix/X${d}" ]]; then
    DISPLAY_NUM=":${d}"
    break
  fi
done
if [[ -z "$DISPLAY_NUM" ]]; then
  echo "No free X display found (tried :90-:120)" >&2
  exit 1
fi
log "Starting Xvfb on $DISPLAY_NUM (${SCREEN_W}x${SCREEN_H})..."
Xvfb "$DISPLAY_NUM" -screen 0 "${SCREEN_W}x${SCREEN_H}x24" -nolisten tcp -ac >"$LOG_DIR/xvfb.log" 2>&1 &
XVFB_PID=$!
for _ in $(seq 1 30); do
  if xdpyinfo -display "$DISPLAY_NUM" >/dev/null 2>&1; then break; fi
  sleep 0.3
done
xdpyinfo -display "$DISPLAY_NUM" >/dev/null 2>&1 || { echo "Xvfb failed to start; see $LOG_DIR/xvfb.log" >&2; exit 1; }

log "Starting continuous browser-window recorder (ffmpeg x11grab, 5-min segments)..."
RECORD_START_MS="$(date +%s%3N)"
ffmpeg -hide_banner -loglevel warning -nostdin -y \
  -f x11grab -framerate 25 -video_size "${SCREEN_W}x${SCREEN_H}" -i "${DISPLAY_NUM}+0,0" \
  -c:v libx264 -preset ultrafast -crf 23 -pix_fmt yuv420p -g 50 \
  -f segment -segment_time 300 -reset_timestamps 1 -segment_format mp4 \
  "$VIDEO_DIR/seg-%03d.mp4" >"$LOG_DIR/ffmpeg.log" 2>&1 &
FFPID=$!
sleep 1
kill -0 "$FFPID" 2>/dev/null || { echo "ffmpeg recorder failed to start; see $LOG_DIR/ffmpeg.log" >&2; exit 1; }

RUNNER_ARGS=()
[[ -n "$ONLY" ]] && RUNNER_ARGS+=(--only "$ONLY")
[[ "$STRICT" -eq 1 ]] && RUNNER_ARGS+=(--strict)

log "Running Playwright cases (${ONLY:-all})..."
set +e
env -u WAYLAND_DISPLAY \
  RUN_DIR="$RUN_DIR" \
  RECORD_START_MS="$RECORD_START_MS" \
  E2E_HEADED=1 \
  E2E_OZONE_X11=1 \
  DISPLAY="$DISPLAY_NUM" \
  CHROME_WINDOW_SIZE="${SCREEN_W},${SCREEN_H}" \
  node "$E2E_DIR/runner/run.js" "${RUNNER_ARGS[@]}"
RUN_STATUS=$?
set -e

log "Stopping recorder and finalizing raw video..."
stop_recorder

mapfile -t ALL_SEGS < <(ls "$VIDEO_DIR"/seg-*.mp4 2>/dev/null | sort || true)
SEGS=()
for f in "${ALL_SEGS[@]}"; do
  if [[ -s "$f" ]]; then SEGS+=("$f"); fi
done
if [[ ${#SEGS[@]} -gt 0 ]]; then
  if [[ ${#SEGS[@]} -eq 1 ]]; then
    cp "${SEGS[0]}" "$RUN_DIR/raw-window.mp4"
  else
    : >"$VIDEO_DIR/segments.txt"
    for f in "${SEGS[@]}"; do
      printf "file '%s'\n" "$(basename "$f")" >>"$VIDEO_DIR/segments.txt"
    done
    if ! ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "$VIDEO_DIR/segments.txt" \
      -c copy -movflags +faststart "$RUN_DIR/raw-window.mp4" 2>"$LOG_DIR/ffmpeg-concat.log"; then
      log "Stream-copy concat failed; re-encoding segments as a fallback..."
      ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "$VIDEO_DIR/segments.txt" \
        -c:v libx264 -preset ultrafast -crf 23 -pix_fmt yuv420p -movflags +faststart \
        "$RUN_DIR/raw-window.mp4" 2>>"$LOG_DIR/ffmpeg-concat.log"
    fi
  fi
fi

if command -v node >/dev/null 2>&1; then
  node "$E2E_DIR/runner/report.js" "$RUN_DIR" >/dev/null 2>&1 || true
fi

log "Done. Artifacts: $RUN_DIR"
log "  Report : $RUN_DIR/report.html"
log "  Video  : $RUN_DIR/raw-window.mp4"
log "  Index  : $RUN_DIR/case-index.csv"
log "  Results: $RUN_DIR/results.json"
exit "$RUN_STATUS"
