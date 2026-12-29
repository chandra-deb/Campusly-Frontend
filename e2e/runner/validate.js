'use strict';

const { discoverCases } = require('./discover');

const { cases, errors } = discoverCases();
if (errors.length) {
  console.error('Validation FAILED:');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
if (!cases.length) {
  console.error('Validation FAILED: no cases found under e2e/cases/**/*.case.js');
  process.exit(1);
}
const ids = new Set();
let problems = 0;
for (const c of cases) {
  if (ids.has(c.id)) problems++;
  ids.add(c.id);
  for (const dep of c.dependsOn) {
    if (!cases.some((x) => x.id === dep)) {
      console.error(` - ${c.id}: dependsOn unknown case "${dep}"`);
      problems++;
    }
  }
}
if (problems) process.exit(1);
console.log(`Validated ${cases.length} case(s):`);
for (const c of cases) {
  console.log(`  ${String(c.order).padStart(4)}  ${c.id.padEnd(42)} role=${c.role.padEnd(9)} route=${c.route}`);
}
