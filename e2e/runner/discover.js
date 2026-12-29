'use strict';

const fs = require('fs');
const path = require('path');

const CASES_DIR = path.join(__dirname, '..', 'cases');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && /\.case\.js$/.test(entry.name)) out.push(full);
  }
  return out;
}

function discoverCases() {
  const files = walk(CASES_DIR).sort();
  const cases = [];
  const byId = new Map();
  const errors = [];

  for (const file of files) {
    try {
      // Fresh require each time so validation always reflects current files.
      delete require.cache[require.resolve(file)];
      const def = require(file);
      if (!def || typeof def.run !== 'function' || !def.id) {
        throw new Error('file does not export a case created with defineCase()');
      }
      if (byId.has(def.id)) {
        throw new Error(`duplicate case id "${def.id}" (also in ${path.relative(CASES_DIR, byId.get(def.id).file)})`);
      }
      const entry = { ...def, file };
      byId.set(def.id, entry);
      cases.push(entry);
    } catch (err) {
      errors.push(`${path.relative(path.join(__dirname, '..'), file)}: ${err.message}`);
    }
  }

  for (const c of cases) {
    for (const dep of c.dependsOn) {
      if (!byId.has(dep)) errors.push(`${c.id}: dependsOn unknown case "${dep}"`);
    }
  }

  cases.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return { cases, errors, files };
}

module.exports = { discoverCases, CASES_DIR };
