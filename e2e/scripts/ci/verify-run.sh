#!/usr/bin/env bash
# Verify a Campusly H5 UI audit run.
#
# Exits 0 only if the selected (or latest) run has:
#   - required artifacts: results.json, report.html, case-index.csv, raw-window.mp4
#   - a playable raw-window.mp4 (fully decodable by ffmpeg, duration > 0)
#   - results.json / case-index.csv / report.html consistency
#   - full audit completeness: every manifest case is implemented and has
#     exactly one verdict in results.json (any PASS/FAIL/BLOCKED verdict is
#     accepted; product bugs may fail)
#   - wall-clock start/end and video timestamps for every case,
#     within the video timeline and non-overlapping, covering the full run
#   - evidence for every case (PASS screenshot; FAIL screenshot + trace + error)
#   - inspectable logs directory
#   - manifest coverage gate passing (runner/coverage.js)
#
# Usage:
#   bash scripts/ci/verify-run.sh [run-id|run-dir]
#   bash scripts/ci/verify-run.sh --run <run-id|run-dir>
#   bash scripts/ci/verify-run.sh --run-id <run-id>
# With no argument, the most recently modified run under artifacts/runs/ is used.
set -uo pipefail

E2E_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RUNS_DIR="$E2E_DIR/artifacts/runs"
RUN_ARG=""

usage() {
  cat <<'EOF'
Usage: scripts/ci/verify-run.sh [options] [run-id|run-dir]

Options:
  --run <id|path>       Verify a specific run folder (id under artifacts/runs or a path)
  --run-id <id>         Same as --run
  -h, --help            Show this help

With no run argument, verifies the latest run under e2e/artifacts/runs/.
EOF
}

while (($# > 0)); do
  case "$1" in
    --run|--run-id)
      [[ $# -ge 2 ]] || { usage >&2; exit 2; }
      RUN_ARG="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      if [[ -z "$RUN_ARG" ]]; then
        RUN_ARG="$1"
        shift
      else
        echo "Unknown argument: $1" >&2
        usage >&2
        exit 2
      fi
      ;;
  esac
done

ERRORS=()
fail() { ERRORS+=("$*"); printf '  FAIL: %s\n' "$*" >&2; }
ok() { printf '  OK: %s\n' "$*"; }

if [[ -n "$RUN_ARG" ]]; then
  if [[ -d "$RUN_ARG" ]]; then
    RUN_DIR="$(cd "$RUN_ARG" && pwd)"
  elif [[ -d "$RUNS_DIR/$RUN_ARG" ]]; then
    RUN_DIR="$RUNS_DIR/$RUN_ARG"
  else
    echo "Run not found: $RUN_ARG" >&2
    echo "Checked: $RUN_ARG and $RUNS_DIR/$RUN_ARG" >&2
    exit 1
  fi
else
  RUN_DIR="$(ls -1dt "$RUNS_DIR"/*/ 2>/dev/null | head -n 1 || true)"
  RUN_DIR="${RUN_DIR%/}"
  if [[ -z "$RUN_DIR" ]]; then
    echo "No runs found under $RUNS_DIR" >&2
    exit 1
  fi
fi

echo "Verifying run: $RUN_DIR"
echo

# ---- Required artifacts ----
for f in results.json report.html case-index.csv raw-window.mp4; do
  if [[ -s "$RUN_DIR/$f" ]]; then
    ok "$f exists ($(stat -c%s "$RUN_DIR/$f") bytes)"
  else
    fail "missing or empty required artifact: $f"
  fi
done

if [[ -d "$RUN_DIR/logs" ]] && [[ -n "$(ls -A "$RUN_DIR/logs" 2>/dev/null || true)" ]]; then
  ok "logs directory present ($(find "$RUN_DIR/logs" -maxdepth 1 -type f | wc -l | tr -d ' ') files)"
else
  fail "logs directory missing or empty"
fi

# ---- raw-window.mp4 playable check ----
VIDEO="$RUN_DIR/raw-window.mp4"
VIDEO_DURATION_S=""
if [[ -s "$VIDEO" ]]; then
  if command -v ffmpeg >/dev/null 2>&1; then
    VIDEO_INFO="$(ffmpeg -hide_banner -nostdin -i "$VIDEO" 2>&1 || true)"
    if [[ "$VIDEO_INFO" =~ Duration:\ ([0-9]+):([0-9]+):([0-9]+(\.[0-9]+)?) ]]; then
      VIDEO_DURATION_S="$(awk -v h="${BASH_REMATCH[1]}" -v m="${BASH_REMATCH[2]}" -v s="${BASH_REMATCH[3]}" 'BEGIN{printf "%.3f", h*3600+m*60+s}')"
    fi
    if [[ -n "$VIDEO_DURATION_S" ]] && awk -v d="$VIDEO_DURATION_S" 'BEGIN{exit !(d > 0)}'; then
      ok "raw-window.mp4 duration ${VIDEO_DURATION_S}s"
    else
      fail "could not determine a positive duration for raw-window.mp4"
    fi

    TMP_DECODE_ERR="$(mktemp)"
    if ffmpeg -hide_banner -loglevel error -nostdin -i "$VIDEO" -f null - >/dev/null 2>"$TMP_DECODE_ERR"; then
      if [[ -s "$TMP_DECODE_ERR" ]]; then
        fail "ffmpeg reported errors while decoding raw-window.mp4: $(head -n 3 "$TMP_DECODE_ERR" | tr '\n' ' ')"
      else
        ok "raw-window.mp4 fully decodes with ffmpeg"
      fi
    else
      fail "raw-window.mp4 failed ffmpeg decode: $(head -n 3 "$TMP_DECODE_ERR" | tr '\n' ' ')"
    fi
    rm -f "$TMP_DECODE_ERR"
  else
    fail "ffmpeg not found; cannot verify raw-window.mp4"
  fi
fi

# ---- results.json / case-index.csv / report.html / timestamps / evidence / smoke cases ----
if [[ -s "$RUN_DIR/results.json" && -s "$RUN_DIR/case-index.csv" && -s "$RUN_DIR/report.html" ]]; then
  if node - "$RUN_DIR" "$VIDEO_DURATION_S" "$E2E_DIR" <<'NODE'
'use strict';
const fs = require('fs');
const path = require('path');

const runDir = process.argv[2];
const videoDurationS = process.argv[3] ? Number(process.argv[3]) : NaN;
const e2eDir = process.argv[4];
const errors = [];
const pass = (m) => console.log(`  OK: ${m}`);
const fail = (m) => errors.push(m);

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    fail(`cannot parse ${label}: ${err.message}`);
    return null;
  }
}

function existsNonEmpty(relPath) {
  if (typeof relPath !== 'string' || !relPath.trim()) return false;
  const abs = path.isAbsolute(relPath) ? relPath : path.join(runDir, relPath);
  try {
    return fs.statSync(abs).isFile() && fs.statSync(abs).size > 0;
  } catch (_) {
    return false;
  }
}

const results = readJson(path.join(runDir, 'results.json'), 'results.json');
const manifest = readJson(path.join(e2eDir, 'cases.manifest.json'), 'cases.manifest.json');
if (!results || !manifest) {
  for (const e of errors) console.error(`  FAIL: ${e}`);
  process.exit(1);
}

if (!Array.isArray(results.cases) || results.cases.length === 0) {
  fail('results.json has no cases');
}
if (!Number.isFinite(results.recordingStartMs) || results.recordingStartMs <= 0) {
  fail('results.json is missing recordingStartMs');
}
if (results.runId && results.runId !== path.basename(runDir)) {
  fail(`results.runId "${results.runId}" does not match run folder "${path.basename(runDir)}"`);
}
if (results.video) {
  if (results.video.path !== 'raw-window.mp4') fail('results.video.path is not raw-window.mp4');
  const stat = fs.statSync(path.join(runDir, 'raw-window.mp4'));
  if (!results.video.bytes || Math.abs(results.video.bytes - stat.size) > 4096) {
    fail(`results.video.bytes (${results.video.bytes}) does not match raw-window.mp4 (${stat.size})`);
  }
  if (!Number.isFinite(results.video.durationS) || results.video.durationS <= 0) {
    fail('results.video.durationS is missing or not positive');
  } else if (Number.isFinite(videoDurationS) && Math.abs(results.video.durationS - videoDurationS) > 1.5) {
    fail(`results.video.durationS (${results.video.durationS}) differs from ffmpeg duration (${videoDurationS})`);
  } else {
    pass(`results.video matches raw-window.mp4 (${results.video.durationS}s, ${results.video.bytes} bytes)`);
  }
} else {
  fail('results.json has no video metadata (report.js was not finalized)');
}

const cases = Array.isArray(results.cases) ? results.cases : [];
const videoDurationMs = Number.isFinite(videoDurationS) ? videoDurationS * 1000 : null;
const statuses = new Set(['PASS', 'FAIL', 'BLOCKED', 'SKIPPED']);
const seenIds = new Set();
let prevEnd = null;

cases.forEach((c, index) => {
  const label = c && c.id ? `case "${c.id}"` : `case[${index}]`;
  if (!c || typeof c !== 'object') {
    fail(`${label}: not an object`);
    return;
  }
  if (!c.id || typeof c.id !== 'string') fail(`${label}: missing id`);
  else if (seenIds.has(c.id)) fail(`${label}: duplicate id in results`);
  else seenIds.add(c.id);
  if (!c.title || typeof c.title !== 'string') fail(`${label}: missing title`);
  if (!c.role || typeof c.role !== 'string') fail(`${label}: missing role`);
  if (!c.route || typeof c.route !== 'string') fail(`${label}: missing route`);
  if (!statuses.has(c.status)) fail(`${label}: invalid status "${c.status}"`);

  const started = Date.parse(c.startedAt);
  const ended = Date.parse(c.endedAt);
  if (!Number.isFinite(started)) fail(`${label}: missing/invalid startedAt`);
  if (!Number.isFinite(ended)) fail(`${label}: missing/invalid endedAt`);
  if (Number.isFinite(started) && Number.isFinite(ended)) {
    if (ended < started) fail(`${label}: endedAt precedes startedAt`);
    if (typeof c.durationMs !== 'number' || !Number.isFinite(c.durationMs) || c.durationMs < 0) {
      fail(`${label}: missing/invalid durationMs`);
    } else if (Math.abs((ended - started) - c.durationMs) > 100) {
      fail(`${label}: durationMs (${c.durationMs}) does not match startedAt/endedAt (${ended - started})`);
    }
    if (Number.isFinite(results.recordingStartMs)) {
      const expectedStart = started - results.recordingStartMs;
      if (typeof c.videoStartMs !== 'number' || Math.abs(expectedStart - c.videoStartMs) > 250) {
        fail(`${label}: videoStartMs does not map to startedAt relative to recordingStartMs`);
      }
      const expectedEnd = ended - results.recordingStartMs;
      if (typeof c.videoEndMs !== 'number' || Math.abs(expectedEnd - c.videoEndMs) > 250) {
        fail(`${label}: videoEndMs does not map to endedAt relative to recordingStartMs`);
      }
    }
  }
  if (typeof c.videoStartMs !== 'number' || !Number.isFinite(c.videoStartMs) || c.videoStartMs < 0) {
    fail(`${label}: missing/invalid videoStartMs`);
  }
  if (typeof c.videoEndMs !== 'number' || !Number.isFinite(c.videoEndMs) || c.videoEndMs < 0) {
    fail(`${label}: missing/invalid videoEndMs`);
  }
  if (typeof c.videoStartMs === 'number' && typeof c.videoEndMs === 'number') {
    if (c.videoEndMs < c.videoStartMs) fail(`${label}: videoEndMs precedes videoStartMs`);
    if (videoDurationMs !== null) {
      if (c.videoStartMs > videoDurationMs + 2500) {
        fail(`${label}: videoStartMs (${c.videoStartMs}) is beyond video duration (${Math.round(videoDurationMs)}ms)`);
      }
      if (c.videoEndMs > videoDurationMs + 2500) {
        fail(`${label}: videoEndMs (${c.videoEndMs}) is beyond video duration (${Math.round(videoDurationMs)}ms)`);
      }
    }
    if (prevEnd !== null && c.videoStartMs < prevEnd - 250) {
      fail(`${label}: videoStartMs (${c.videoStartMs}) overlaps previous case end (${prevEnd})`);
    }
    prevEnd = c.videoEndMs;
  }

  if (c.screenshot && !existsNonEmpty(c.screenshot)) fail(`${label}: screenshot file missing or empty: ${c.screenshot}`);
  if (c.trace && !existsNonEmpty(c.trace)) fail(`${label}: trace file missing or empty: ${c.trace}`);

  if (c.status === 'PASS') {
    if (!existsNonEmpty(c.screenshot)) fail(`${label}: PASS case has no screenshot evidence`);
  } else if (c.status === 'FAIL') {
    if (!c.error || typeof c.error !== 'string') fail(`${label}: FAIL case has no error message`);
    if (!existsNonEmpty(c.screenshot)) fail(`${label}: FAIL case has no failure screenshot`);
    if (!existsNonEmpty(c.trace)) fail(`${label}: FAIL case has no failure trace`);
  } else if (c.status === 'BLOCKED') {
    if (!c.error || typeof c.error !== 'string') fail(`${label}: BLOCKED case has no reason/error evidence`);
  } else if (c.status === 'SKIPPED') {
    if (!c.error || typeof c.error !== 'string') fail(`${label}: SKIPPED case has no reason evidence`);
  }
});

if (cases.length) {
  pass(`${cases.length} cases: timestamps, video mapping, evidence and statuses checked`);
}

// Summary consistency
const actualSummary = {
  total: cases.length,
  passed: cases.filter((c) => c.status === 'PASS').length,
  failed: cases.filter((c) => c.status === 'FAIL').length,
  blocked: cases.filter((c) => c.status === 'BLOCKED').length,
  skipped: cases.filter((c) => c.status === 'SKIPPED').length,
};
const s = results.summary || {};
for (const key of Object.keys(actualSummary)) {
  if (s[key] !== actualSummary[key]) {
    fail(`results.summary.${key} (${s[key]}) does not match actual (${actualSummary[key]})`);
  }
}

// Full audit completeness: every manifest case is implemented and has a verdict.
const manifestCases = Array.isArray(manifest.cases) ? manifest.cases : [];
if (manifestCases.length === 0) {
  fail('manifest declares no cases');
} else {
  const planned = manifestCases.filter((c) => c.status !== 'implemented');
  if (planned.length) {
    fail(`manifest has ${planned.length} non-implemented case(s): ${planned.map((c) => `${c.id}(${c.status})`).join(', ')}`);
  }
  const manifestIds = manifestCases.map((c) => c.id);
  const missing = manifestIds.filter((id) => !seenIds.has(id));
  const extra = [...seenIds].filter((id) => !manifestIds.includes(id));
  if (missing.length) fail(`manifest case(s) missing from results.json: ${missing.join(', ')}`);
  if (extra.length) fail(`results.json contains case(s) not in manifest: ${extra.join(', ')}`);
  if (cases.length !== manifestCases.length) {
    fail(`results.json has ${cases.length} cases but manifest has ${manifestCases.length}`);
  }
  if (cases.map((c) => c.id).join(',') !== manifestIds.join(',')) {
    fail('results.json case order does not match manifest order');
  }
  if (Number.isFinite(videoDurationMs) && cases.length) {
    const lastEnd = Math.max(...cases.map((c) => Number(c.videoEndMs) || 0));
    if (videoDurationMs + 2500 < lastEnd) {
      fail(`raw-window.mp4 (${Math.round(videoDurationMs)}ms) does not cover last case end (${Math.round(lastEnd)}ms)`);
    } else {
      pass(`raw-window.mp4 covers the complete case timeline (last case ends at ${Math.round(lastEnd)}ms)`);
    }
  }
  if (!errors.some((e) => e.includes('manifest') || e.includes('results.json'))) {
    pass(`all ${manifestCases.length} manifest cases are implemented and present in results.json in order`);
  }
}

// ---- case-index.csv consistency ----
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((v) => v !== '')) rows.push(row);
  }
  return rows;
}

try {
  const csvRows = parseCsv(fs.readFileSync(path.join(runDir, 'case-index.csv'), 'utf8'));
  if (csvRows.length < 1) {
    fail('case-index.csv is empty');
  } else {
    const header = csvRows[0];
    const requiredCols = ['id', 'status', 'started_at', 'ended_at', 'video_start', 'video_end', 'video_start_ms', 'video_end_ms', 'screenshot', 'trace'];
    const idx = {};
    for (const col of requiredCols) {
      idx[col] = header.indexOf(col);
      if (idx[col] < 0) fail(`case-index.csv missing column "${col}"`);
    }
    const dataRows = csvRows.slice(1);
    if (dataRows.length !== cases.length) {
      fail(`case-index.csv has ${dataRows.length} data rows for ${cases.length} result cases`);
    } else if (requiredCols.every((col) => idx[col] >= 0)) {
      for (let i = 0; i < cases.length; i++) {
        const c = cases[i];
        const row = dataRows[i];
        const get = (col) => row[idx[col]] ?? '';
        if (get('id') !== c.id) fail(`case-index.csv row ${i + 1} id "${get('id')}" != results "${c.id}"`);
        if (get('status') !== c.status) fail(`case-index.csv row ${i + 1} status "${get('status')}" != "${c.status}"`);
        if (get('started_at') !== (c.startedAt || '')) fail(`case-index.csv row ${i + 1} started_at mismatch`);
        if (get('ended_at') !== (c.endedAt || '')) fail(`case-index.csv row ${i + 1} ended_at mismatch`);
        if (!get('video_start') || !get('video_end')) fail(`case-index.csv row ${i + 1} missing video_start/video_end`);
        const startMs = Number(get('video_start_ms'));
        const endMs = Number(get('video_end_ms'));
        if (!Number.isFinite(startMs) || startMs !== Math.round(c.videoStartMs)) {
          fail(`case-index.csv row ${i + 1} video_start_ms "${get('video_start_ms')}" != results ${Math.round(c.videoStartMs)}`);
        }
        if (!Number.isFinite(endMs) || endMs !== Math.round(c.videoEndMs)) {
          fail(`case-index.csv row ${i + 1} video_end_ms "${get('video_end_ms')}" != results ${Math.round(c.videoEndMs)}`);
        }
        if (get('screenshot') !== (c.screenshot || '')) fail(`case-index.csv row ${i + 1} screenshot mismatch`);
        if (get('trace') !== (c.trace || '')) fail(`case-index.csv row ${i + 1} trace mismatch`);
      }
      if (!errors.some((e) => e.startsWith('case-index.csv'))) {
        pass('case-index.csv matches results.json (ids, statuses, timestamps, evidence paths)');
      }
    }
  }
} catch (err) {
  fail(`cannot read case-index.csv: ${err.message}`);
}

// ---- report.html consistency ----
try {
  const html = fs.readFileSync(path.join(runDir, 'report.html'), 'utf8');
  if (!html.includes('raw-window.mp4')) fail('report.html does not reference raw-window.mp4');
  if (results.runId && !html.includes(results.runId)) fail('report.html does not include runId');
  if (cases.some((c) => c.id && !html.includes(c.id))) fail('report.html does not include every case id');
  if (!errors.some((e) => e.startsWith('report.html'))) pass('report.html includes all cases and video reference');
} catch (err) {
  fail(`cannot read report.html: ${err.message}`);
}

for (const e of errors) console.error(`  FAIL: ${e}`);
if (errors.length === 0) {
  process.exit(0);
}
process.exit(1);
NODE
  then
    ok "results.json, case-index.csv, report.html integrity passed"
  else
    fail "results/evidence/video timestamp integrity checks failed"
  fi
else
  fail "skipped results/index/report integrity because a required artifact is missing"
fi

# ---- Manifest coverage gate ----
echo
echo "Manifest coverage check:"
COVERAGE_OUT="$(node "$E2E_DIR/runner/coverage.js" 2>&1)"
COVERAGE_STATUS=$?
printf '%s\n' "$COVERAGE_OUT" | sed 's/^/  /'
if [[ "$COVERAGE_STATUS" -eq 0 ]]; then
  ok "manifest coverage gate passed"
else
  fail "manifest coverage gate failed (node runner/coverage.js exited $COVERAGE_STATUS)"
fi

echo
if [[ "${#ERRORS[@]}" -eq 0 ]]; then
  echo "VERIFY OK: $RUN_DIR"
  exit 0
fi
echo "VERIFY FAILED (${#ERRORS[@]} problem${ERRORS[0]:+s}):" >&2
for e in "${ERRORS[@]}"; do printf '  - %s\n' "$e" >&2; done
exit 1
