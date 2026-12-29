'use strict';

/**
 * Copy this file to cases/<area>/<use-case>.case.js and edit it.
 * Add the matching row to cases.manifest.json (status: "implemented").
 * The runner auto-discovers every cases/**/*.case.js — do not edit the runner,
 * reporter, recorder or CI scripts to add a case.
 */
const { defineCase } = require('../lib/define-case');

module.exports = defineCase({
  // kebab/dot lowercase, globally unique
  id: 'area.use-case-name',
  title: 'Human-readable use case title',
  // one of: student | president | volunteer | none
  role: 'student',
  // route from cams-h5/src/pages.json
  route: 'modules/student/pages/example',
  tags: ['ui', 'student', 'area'],
  // lower order runs first; leave gaps (10, 20, 30...) so new cases slot in
  order: 100,
  // optional: case ids that must pass first
  dependsOn: [],
  // optional: override the default 180s timeout
  // timeoutMs: 180000,
  description: 'What business outcome this verifies.',
  run: async ({ page, nav, expect, step, clickText, waitForAny }) => {
    await step('Open the page', async () => {
      await nav(page, 'modules/student/pages/example');
      await expect(page).toHaveURL(/modules\/student\/pages\/example/);
    });

    await step('Expected UI state is visible', async () => {
      await expect(page.locator('body')).toContainText('Expected text');
    });
  },
});
