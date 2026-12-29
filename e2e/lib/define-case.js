'use strict';

const VALID_ROLES = new Set(['none', 'student', 'president', 'volunteer']);

/**
 * Define one E2E use case.
 *
 * Adding a new case = add one file under cases/**\/*.case.js; the runner
 * auto-discovers it. No pipeline/runner edits required.
 */
function defineCase(def) {
  if (!def || typeof def !== 'object') throw new Error('defineCase: expected an object');
  const errors = [];

  if (!def.id || typeof def.id !== 'string') errors.push('id (string) is required');
  else if (!/^[a-z0-9][a-z0-9._-]*$/.test(def.id)) {
    errors.push(`id "${def.id}" must be lowercase letters, digits, dots, dashes or underscores`);
  }
  if (!def.title || typeof def.title !== 'string') errors.push('title (string) is required');
  if (!def.role || !VALID_ROLES.has(def.role)) {
    errors.push(`role must be one of: ${[...VALID_ROLES].join(', ')}`);
  }
  if (!def.route || typeof def.route !== 'string') errors.push('route (string) is required');
  if (!Array.isArray(def.tags) || def.tags.length === 0) errors.push('tags (non-empty array) is required');
  if (typeof def.run !== 'function') errors.push('run (async function) is required');
  if (def.order !== undefined && typeof def.order !== 'number') errors.push('order must be a number when provided');
  if (def.dependsOn !== undefined && !Array.isArray(def.dependsOn)) errors.push('dependsOn must be an array when provided');
  if (def.timeoutMs !== undefined && typeof def.timeoutMs !== 'number') errors.push('timeoutMs must be a number when provided');

  if (errors.length) {
    throw new Error(`Invalid case ${JSON.stringify(def.id || def.title || '(unnamed)')}: ${errors.join('; ')}`);
  }

  return {
    id: def.id,
    title: def.title,
    role: def.role,
    route: def.route,
    tags: def.tags,
    order: def.order ?? 1000,
    dependsOn: def.dependsOn ?? [],
    timeoutMs: def.timeoutMs,
    // Optional metadata reserved for future phases.
    needsFreshSeed: def.needsFreshSeed === true,
    scope: def.scope || 'traditional-ui',
    description: def.description || '',
    run: def.run,
  };
}

module.exports = { defineCase, VALID_ROLES };
