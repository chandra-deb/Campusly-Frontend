import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

const h = pageHarness('src/modules/student/pages/attendance-entry.vue');
const { buildCreateActivityPayload } = h.load('src/modules/president/utils/create-activity-payload');

const form = {
  orgId: 2,
  title: '  Saturday match  ',
  description: '  Bring a friend  ',
  category: 'Sports',
  type: 'GENERAL',
  requiredPlatformForCompetition: 'HACKERRANK',
  maxParticipants: '40',
  hasWaitlist: true,
  waitlistMax: '10',
  registrationOpen: '2026-11-29T10:00:00.000Z',
  registrationClose: '2026-11-29T12:00:00.000Z',
  priorityDepartments: ['CST'],
  priorityAcademicLevels: ['BACHELOR'],
  requiresApproval: true,
  questionnaireSchema: { questions: [{ id: 'q1', type: 'text', label: 'Name?', required: true }] },
  reviewerEmails: ['reviewer@example.edu'],
};

test('walk-in payload sends only fields the backend accepts for open entry', () => {
  const payload = buildCreateActivityPayload({
    ...form,
    registrationOpen: '',
    registrationClose: '',
  }, 'WALK_IN');
  assert.deepEqual(payload, {
    org_id: 2,
    title: 'Saturday match',
    description: 'Bring a friend',
    category: 'Sports',
    type: 'GENERAL',
    entry_mode: 'WALK_IN',
  });
});

test('registered payload keeps the existing advance-registration fields', () => {
  const payload = buildCreateActivityPayload(form, 'REGISTERED');
  assert.equal(payload.entry_mode, 'REGISTERED');
  assert.equal(payload.max_participants, 40);
  assert.equal(payload.has_waitlist, true);
  assert.equal(payload.waitlist_max, 10);
  assert.equal(payload.registration_open, '2026-11-29T10:00:00.000Z');
  assert.equal(payload.registration_close, '2026-11-29T12:00:00.000Z');
  assert.deepEqual(payload.priority_departments, ['CST']);
  assert.deepEqual(payload.priority_academic_levels, ['BACHELOR']);
  assert.equal(payload.requires_approval, true);
  assert.deepEqual(payload.questionnaire_schema, form.questionnaireSchema);
  assert.deepEqual(payload.reviewer_emails, ['reviewer@example.edu']);
});
