'use strict';

/**
 * Manifest / route coverage gate for the Campusly H5 UI audit.
 *
 * Ensures:
 *  - every route declared in cams-h5/src/pages.json is either mapped to at
 *    least one case in e2e/cases.manifest.json or listed in exclusions with a
 *    non-empty reason;
 *  - manifest cases are well-formed, unique, point at real pages and have
 *    valid dependsOn references;
 *  - every discovered cases/**\/*.case.js file is represented as an
 *    "implemented" manifest case (and vice versa);
 *  - scope-mandated excluded routes (chat module + account utilities) are
 *    explicitly excluded rather than silently left out.
 */
const fs = require('fs');
const path = require('path');
const { discoverCases } = require('./discover');

const E2E_DIR = path.join(__dirname, '..');
const H5_DIR = path.join(E2E_DIR, '..');
const DEFAULT_MANIFEST = path.join(E2E_DIR, 'cases.manifest.json');
const DEFAULT_PAGES = path.join(H5_DIR, 'src', 'pages.json');

const VALID_ROLES = new Set(['none', 'student', 'president', 'volunteer']);
const VALID_PRIORITIES = new Set(['P0', 'P1', 'P2']);
const VALID_STATUSES = new Set(['implemented', 'planned']);
const REQUIRED_EXCLUDED_ROUTES = new Set([
  'modules/auth/pages/register',
  'modules/auth/pages/verify-email',
  'modules/auth/pages/forgot-password',
  'modules/auth/pages/reset-password',
]);

function readJson(file, label, errors) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    errors.push(`Cannot read ${label} at ${file}: ${err.message}`);
    return null;
  }
}

function checkCoverage(opts = {}) {
  const manifestPath = opts.manifestPath || DEFAULT_MANIFEST;
  const pagesPath = opts.pagesPath || DEFAULT_PAGES;
  const casesDir = opts.casesDir || path.join(E2E_DIR, 'cases');
  const errors = [];

  const pagesJson = readJson(pagesPath, 'src/pages.json', errors);
  const manifest = readJson(manifestPath, 'cases.manifest.json', errors);
  if (!pagesJson || !manifest) {
    return { ok: false, errors, stats: null };
  }

  if (!Array.isArray(pagesJson.pages)) {
    errors.push('src/pages.json: missing "pages" array');
  }
  if (!Array.isArray(manifest.cases)) {
    errors.push('cases.manifest.json: missing "cases" array');
  }
  if (!Array.isArray(manifest.exclusions)) {
    errors.push('cases.manifest.json: missing "exclusions" array');
  }
  if (errors.length) return { ok: false, errors, stats: null };

  const pages = [];
  const pageSet = new Set();
  for (const page of pagesJson.pages) {
    if (!page || typeof page.path !== 'string' || !page.path.trim()) {
      errors.push(`src/pages.json: invalid page entry ${JSON.stringify(page)}`);
      continue;
    }
    const route = page.path.trim();
    if (pageSet.has(route)) errors.push(`src/pages.json: duplicate route "${route}"`);
    pageSet.add(route);
    pages.push(route);
  }

  // ---- Exclusions ----
  const exclusionMap = new Map();
  for (const ex of manifest.exclusions) {
    if (!ex || typeof ex.route !== 'string' || !ex.route.trim()) {
      errors.push(`exclusions: entry missing route: ${JSON.stringify(ex)}`);
      continue;
    }
    const route = ex.route.trim();
    if (typeof ex.reason !== 'string' || !ex.reason.trim()) {
      errors.push(`exclusions: "${route}" is missing a non-empty reason`);
    }
    if (exclusionMap.has(route)) errors.push(`exclusions: duplicate route "${route}"`);
    exclusionMap.set(route, ex.reason || '');
    if (!pageSet.has(route)) {
      errors.push(`exclusions: route "${route}" is not declared in src/pages.json`);
    }
  }
  for (const required of REQUIRED_EXCLUDED_ROUTES) {
    if (pageSet.has(required) && !exclusionMap.has(required)) {
      errors.push(`exclusions: required account-utility route "${required}" must be explicitly excluded with a reason`);
    }
  }
  for (const route of pages) {
    if (route.startsWith('modules/chat/pages/') && !exclusionMap.has(route)) {
      errors.push(`exclusions: chat route "${route}" must be explicitly excluded with a reason`);
    }
  }

  // ---- Cases ----
  const cases = Array.isArray(manifest.cases) ? manifest.cases : [];
  const caseById = new Map();
  const mappedRoutes = new Set();
  let implemented = 0;
  let planned = 0;

  for (const [index, c] of cases.entries()) {
    const tag = c && c.id ? `"${c.id}"` : `cases[${index}]`;
    if (!c || typeof c !== 'object') {
      errors.push(`${tag}: case must be an object`);
      continue;
    }
    if (typeof c.id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(c.id)) {
      errors.push(`${tag}: invalid or missing id (lowercase letters, digits, dots, dashes, underscores)`);
      continue;
    }
    if (caseById.has(c.id)) errors.push(`cases: duplicate id "${c.id}"`);
    caseById.set(c.id, c);

    if (typeof c.title !== 'string' || !c.title.trim()) errors.push(`${tag}: title is required`);
    if (!VALID_ROLES.has(c.role)) errors.push(`${tag}: role must be one of ${[...VALID_ROLES].join(', ')}`);
    if (typeof c.route !== 'string' || !c.route.trim()) {
      errors.push(`${tag}: route is required`);
    } else {
      const route = c.route.trim();
      if (!pageSet.has(route)) {
        errors.push(`${tag}: route "${route}" is not declared in src/pages.json`);
      }
      if (exclusionMap.has(route)) {
        errors.push(`${tag}: route "${route}" is explicitly excluded but still mapped by a case`);
      }
      mappedRoutes.add(route);
    }
    const hasSteps =
      (Array.isArray(c.steps) && c.steps.length > 0 && c.steps.every((s) => typeof s === 'string' && s.trim())) ||
      (typeof c.steps === 'string' && c.steps.trim().length > 0);
    if (!hasSteps) errors.push(`${tag}: steps summary is required (non-empty string or string array)`);
    if (typeof c.expected !== 'string' || !c.expected.trim()) errors.push(`${tag}: expected UI outcome is required`);
    if (!VALID_PRIORITIES.has(c.priority)) errors.push(`${tag}: priority must be one of P0, P1, P2`);
    if (!Array.isArray(c.tags) || c.tags.length === 0 || !c.tags.every((t) => typeof t === 'string' && t.trim())) {
      errors.push(`${tag}: tags must be a non-empty string array`);
    }
    if (!Array.isArray(c.dependsOn)) {
      errors.push(`${tag}: dependsOn must be an array`);
    }
    if (!VALID_STATUSES.has(c.status)) errors.push(`${tag}: status must be implemented or planned`);
    if (c.status === 'implemented') implemented++;
    if (c.status === 'planned') planned++;
  }

  for (const c of caseById.values()) {
    if (!Array.isArray(c.dependsOn)) continue;
    for (const dep of c.dependsOn) {
      if (typeof dep !== 'string' || !caseById.has(dep)) {
        errors.push(`"${c.id}": dependsOn unknown manifest case "${dep}"`);
      }
    }
    if (c.route && exclusionMap.has(c.route)) {
      // already reported above
    }
  }

  // ---- Discoverable case files must match manifest "implemented" cases ----
  const discovered = discoverCases();
  for (const err of discovered.errors || []) errors.push(`case discovery: ${err}`);
  const discoveredById = new Map((discovered.cases || []).map((c) => [c.id, c]));
  for (const c of discovered.cases || []) {
    const m = caseById.get(c.id);
    if (!m) {
      errors.push(`case file "${c.id}" is not listed in cases.manifest.json`);
      continue;
    }
    if (m.status !== 'implemented') {
      errors.push(`case file "${c.id}" exists but manifest status is "${m.status}" (expected implemented)`);
    }
    if (m.route !== c.route) {
      errors.push(`case file "${c.id}" route "${c.route}" does not match manifest route "${m.route}"`);
    }
    if (m.role !== c.role) {
      errors.push(`case file "${c.id}" role "${c.role}" does not match manifest role "${m.role}"`);
    }
  }
  for (const m of caseById.values()) {
    if (m.status === 'implemented' && !discoveredById.has(m.id)) {
      errors.push(`manifest case "${m.id}" is marked implemented but no cases/**/*.case.js file exists`);
    }
  }

  // ---- Route coverage ----
  let excluded = 0;
  let covered = 0;
  let uncovered = 0;
  for (const route of pages) {
    if (exclusionMap.has(route)) {
      excluded++;
      continue;
    }
    if (mappedRoutes.has(route)) {
      covered++;
      continue;
    }
    uncovered++;
    errors.push(`UNCOVERED route "${route}" from src/pages.json is mapped to no manifest case and has no explicit exclusion`);
  }

  const stats = {
    pagesTotal: pages.length,
    pagesCovered: covered,
    pagesExcluded: excluded,
    pagesUncovered: uncovered,
    exclusions: exclusionMap.size,
    casesTotal: caseById.size,
    casesImplemented: implemented,
    casesPlanned: planned,
    caseFiles: (discovered.cases || []).length,
  };

  return { ok: errors.length === 0, errors, stats };
}

if (require.main === module) {
  const { ok, errors, stats } = checkCoverage();
  if (stats) {
    console.log(`Manifest: ${stats.casesTotal} cases (${stats.casesImplemented} implemented, ${stats.casesPlanned} planned)`);
    console.log(`Pages.json: ${stats.pagesTotal} routes — ${stats.pagesCovered} covered by cases, ${stats.pagesExcluded} explicitly excluded, ${stats.pagesUncovered} uncovered`);
    console.log(`Case files: ${stats.caseFiles} discovered`);
    console.log(`Exclusions listed: ${stats.exclusions}`);
  }
  if (!ok) {
    console.error(`Coverage FAILED (${errors.length} problem${errors.length === 1 ? '' : 's'}):`);
    for (const err of errors) console.error(` - ${err}`);
    process.exit(1);
  }
  console.log('Coverage OK: every non-excluded route from src/pages.json is mapped to manifest cases.');
}

module.exports = { checkCoverage };
