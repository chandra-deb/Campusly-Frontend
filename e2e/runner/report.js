'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function parseDurationSeconds(file) {
  try {
    const out = execFileSync('ffmpeg', ['-hide_banner', '-i', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return null;
  } catch (err) {
    // ffmpeg -i writes its banner to stderr and exits non-zero when no output is given.
    const text = `${err.stderr || ''}`;
    const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
    if (!m) return null;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
}

function fmtTime(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '';
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function escHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateReport(runDir) {
  const resultsFile = path.join(runDir, 'results.json');
  if (!fs.existsSync(resultsFile)) return;
  const results = JSON.parse(fs.readFileSync(resultsFile, 'utf8'));
  const videoFile = path.join(runDir, 'raw-window.mp4');
  let video = null;
  if (fs.existsSync(videoFile)) {
    const stat = fs.statSync(videoFile);
    const durationS = parseDurationSeconds(videoFile);
    video = {
      path: 'raw-window.mp4',
      bytes: stat.size,
      durationS,
    };
  }
  results.video = video;
  fs.writeFileSync(resultsFile, JSON.stringify(results, null, 2));

  // case-index.csv — the human jump table from case to video timestamp.
  const header = ['id', 'title', 'status', 'role', 'route', 'tags', 'started_at', 'ended_at', 'duration_s', 'video_start', 'video_end', 'video_start_ms', 'video_end_ms', 'error', 'screenshot', 'trace'];
  const rows = [header.join(',')];
  for (const c of results.cases) {
    rows.push(
      [
        c.id,
        c.title,
        c.status,
        c.role,
        c.route,
        (c.tags || []).join(';'),
        c.startedAt || '',
        c.endedAt || '',
        (c.durationMs / 1000).toFixed(2),
        fmtTime(c.videoStartMs),
        fmtTime(c.videoEndMs),
        c.videoStartMs === null || c.videoStartMs === undefined ? '' : Math.round(c.videoStartMs),
        c.videoEndMs === null || c.videoEndMs === undefined ? '' : Math.round(c.videoEndMs),
        c.error || '',
        c.screenshot || '',
        c.trace || '',
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  fs.writeFileSync(path.join(runDir, 'case-index.csv'), rows.join('\n') + '\n');

  const summary = results.summary || {};
  const official = 'http://127.0.0.1:5173';
  const videoInfo = video
    ? `<p><a href="raw-window.mp4">raw-window.mp4</a> — ${video.durationS !== null ? `${video.durationS.toFixed(1)}s` : 'duration unknown'}, ${(video.bytes / 1024 / 1024).toFixed(1)} MB${video.durationS !== null && video.durationS < 20 * 60 ? ' (short smoke run)' : ''}</p>`
    : '<p class="muted">No raw-window.mp4 recorded in this run.</p>';

  const rowsHtml = results.cases
    .map((c) => {
      const start = c.videoStartMs === null || c.videoStartMs === undefined ? null : Math.max(0, c.videoStartMs / 1000);
      const end = c.videoEndMs === null || c.videoEndMs === undefined ? null : Math.max(0, c.videoEndMs / 1000);
      const watch =
        video && start !== null
          ? `<a href="raw-window.mp4#t=${start.toFixed(1)}">${fmtTime(c.videoStartMs)}${end !== null ? `–${fmtTime(c.videoEndMs)}` : ''}</a>`
          : '—';
      const shot = c.screenshot ? `<a href="${escHtml(c.screenshot)}">screenshot</a>` : '—';
      const trace = c.trace ? `<a href="${escHtml(c.trace)}">trace</a>` : '';
      const err = c.error ? `<div class="err">${escHtml(c.error)}</div>` : '';
      const consoleErrs = (c.consoleErrors || []).length
        ? `<div class="muted" title="${escHtml((c.consoleErrors || []).join('\n'))}">${c.consoleErrors.length} console error(s)</div>`
        : '';
      return `<tr>
        <td><code>${escHtml(c.id)}</code><div class="muted">${escHtml(c.title)}</div></td>
        <td><span class="badge ${escHtml(c.status)}">${escHtml(c.status)}</span></td>
        <td>${escHtml(c.role)}<div class="muted">${escHtml(c.route)}</div></td>
        <td>${(c.durationMs / 1000).toFixed(1)}s</td>
        <td>${watch}</td>
        <td>${shot} ${trace}${consoleErrs}${err}</td>
      </tr>`;
    })
    .join('\n');

  const repos = results.repos || {};
  const repoHtml = Object.entries(repos)
    .map(([name, info]) => `<li><code>${escHtml(name)}</code>: ${info.error ? escHtml(info.error) : `${escHtml(info.branch)} @ ${escHtml(info.sha)}${info.dirty ? ' (dirty)' : ''}`}</li>`)
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Campusly UI audit — ${escHtml(results.runId)}</title>
<style>
  :root { color-scheme: light; }
  body { font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 32px; color: #17212b; }
  h1 { margin: 0 0 4px; font-size: 24px; }
  .muted { color: #708090; font-size: 12px; }
  .cards { display: flex; gap: 12px; margin: 18px 0; flex-wrap: wrap; }
  .card { border: 1px solid #dbe3ec; border-radius: 10px; padding: 10px 16px; min-width: 92px; }
  .card b { display: block; font-size: 22px; }
  table { border-collapse: collapse; width: 100%; margin-top: 14px; font-size: 14px; }
  th, td { border-bottom: 1px solid #e5eaf0; padding: 8px; text-align: left; vertical-align: top; }
  th { background: #f5f8fb; }
  .badge { padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 700; }
  .PASS { background: #dcfce7; color: #166534; }
  .FAIL { background: #fee2e2; color: #991b1b; }
  .BLOCKED { background: #fef3c7; color: #92400e; }
  .SKIPPED { background: #e2e8f0; color: #334155; }
  .err { color: #991b1b; font-size: 12px; margin-top: 4px; white-space: pre-wrap; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
  a { color: #0b6bcb; }
  ul { margin-top: 6px; }
</style>
</head>
<body>
<h1>Campusly UI audit — ${escHtml(results.runId)}</h1>
<p class="muted">scope: ${escHtml(results.scope)} · started: ${escHtml(results.startedAt)} · finished: ${escHtml(results.finishedAt || '')} · base: ${escHtml(results.baseUrl || official)}</p>
<div class="cards">
  <div class="card"><b>${summary.total || 0}</b>cases</div>
  <div class="card"><b>${summary.passed || 0}</b>passed</div>
  <div class="card"><b>${summary.failed || 0}</b>failed</div>
  <div class="card"><b>${summary.blocked || 0}</b>blocked</div>
</div>
${videoInfo}
<p><a href="case-index.csv">case-index.csv</a> · <a href="results.json">results.json</a></p>
<table>
<thead><tr><th>Case</th><th>Status</th><th>Role / route</th><th>Duration</th><th>Video timestamp</th><th>Evidence</th></tr></thead>
<tbody>
${rowsHtml}
</tbody>
</table>
<h2>Repositories</h2>
<ul>${repoHtml}</ul>
</body>
</html>
`;
  fs.writeFileSync(path.join(runDir, 'report.html'), html);
}

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Usage: node runner/report.js <run-dir>');
    process.exit(2);
  }
  generateReport(path.resolve(dir));
  console.log(`Report written: ${path.resolve(dir, 'report.html')}`);
}

module.exports = { generateReport };
