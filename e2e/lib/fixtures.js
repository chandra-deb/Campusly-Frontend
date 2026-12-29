'use strict';

/**
 * Synthetic demo fixtures created through the real Core API.
 *
 * Every fixture is deterministic in behaviour but uses a per-process token in
 * its title so repeated local iterations never confuse one another. A single
 * audit run caches each fixture so every case sees the same synthetic data.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const api = require('./api');

const RUN_TOKEN = `AUD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const cache = new Map();

function once(key, fn) {
  if (cache.has(key)) return cache.get(key);
  const promise = Promise.resolve()
    .then(fn)
    .catch((err) => {
      cache.delete(key);
      throw err;
    });
  cache.set(key, promise);
  return promise;
}

const iso = (ms) => new Date(ms).toISOString();
// The H5 browser runs in Asia/Shanghai; session_date must match the local
// calendar day of start_time so edit-session flows see a consistent date.
const day = (ms) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(ms));
const longBody = (tag) =>
  `${tag} — ${'This synthetic audit reflection describes campus life, engineering bootcamps, attendance, and collaborative learning. '.repeat(8)}`;

function title(label) {
  return `Audit ${label} ${RUN_TOKEN}`;
}

async function addSession(activityId, startMs, endMs, location) {
  return api.post(`/activities/${activityId}/sessions`, 'president', {
    session_date: day(startMs),
    start_time: iso(startMs),
    end_time: iso(endMs),
    location: location || 'Audit Hall 101',
  });
}

async function createPublishedActivity(spec) {
  const now = Date.now();
  const startMs = spec.startMs ?? now + 36 * 3600e3;
  const endMs = spec.endMs ?? startMs + 2 * 3600e3;
  const registrationOpenMs = spec.registrationOpenMs ?? now - 2 * 86400e3;
  const registrationCloseMs =
    spec.registrationCloseMs ?? Math.min(startMs - 3600e3, now + 6 * 3600e3);

  const body = {
    org_id: 1,
    title: spec.title || title(spec.label || 'Activity'),
    description: spec.description || 'Synthetic demo fixture created for the traditional-UI audit.',
    category: spec.category || 'Technology',
    type: spec.type || 'GENERAL',
    entry_mode: spec.entryMode || 'REGISTERED',
  };

  if (body.entry_mode !== 'WALK_IN') {
    Object.assign(body, {
      registration_mode: spec.registrationMode || 'INDIVIDUAL',
      has_waitlist: spec.hasWaitlist ?? false,
      requires_approval: spec.requiresApproval ?? false,
      questionnaire_schema: spec.questionnaireSchema || {},
      reviewer_emails: spec.reviewerEmails || [],
      registration_open: iso(registrationOpenMs),
      registration_close: iso(registrationCloseMs),
      priority_departments: spec.priorityDepartments || [],
      priority_academic_levels: spec.priorityAcademicLevels || [],
    });
    if (spec.registrationMode === 'TEAM') {
      delete body.max_participants;
      delete body.waitlist_max;
      Object.assign(body, {
        team_size_min: spec.teamSizeMin ?? 2,
        team_size_max: spec.teamSizeMax ?? 4,
        max_teams: spec.maxTeams ?? 5,
        has_waitlist: spec.hasWaitlist ?? true,
        ...((spec.hasWaitlist ?? true) ? { max_waitlisted_teams: spec.maxWaitlistedTeams ?? 2 } : {}),
        priority_departments: [],
        priority_academic_levels: [],
        requires_approval: false,
        questionnaire_schema: {},
        reviewer_emails: [],
      });
    } else {
      if (spec.maxParticipants !== undefined) body.max_participants = spec.maxParticipants;
      if (spec.hasWaitlist && spec.waitlistMax !== undefined) body.waitlist_max = spec.waitlistMax;
    }
  }
  if (spec.platform) body.required_platform_for_competition = spec.platform;

  const activity = await api.post('/activities', 'president', body);
  const session = await addSession(activity.id, startMs, endMs, spec.location);

  if (spec.stampRules && spec.stampRules.length) {
    for (const rule of spec.stampRules) {
      await api.post(`/activities/${activity.id}/stamp-rules`, 'president', rule);
    }
  }

  if (spec.extraSessions && spec.extraSessions.length) {
    for (const s of spec.extraSessions) {
      await addSession(activity.id, s.startMs, s.endMs, s.location);
    }
  }

  const published =
    spec.publish === false
      ? activity
      : await api.post(
          `/activities/${activity.id}/publish?publish_children=${spec.publishChildren ? 'true' : 'false'}&notify_students=false`,
          'president',
          {},
        );

  const fixture = {
    id: activity.id,
    title: activity.title,
    sessionId: session.id,
    status: published.status || activity.status,
    sessionStartMs: startMs,
    sessionEndMs: endMs,
    registrationOpenMs,
    registrationCloseMs,
    raw: activity,
  };
  return fixture;
}

async function register(account, activityId, body = {}, opts = {}) {
  const result = await api.post(`/activities/${activityId}/register`, account, body);
  if (opts.wait === false) return result;
  // Registration is accepted in Redis and persisted by the registration worker.
  // Wait until the DB-backed registrations endpoint reflects the row so later
  // cases and competition-result imports observe the same state as real UI.
  const uid = api.ACCOUNTS[account] || account;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const data = await api.get(`/activities/${activityId}/registrations`, 'president');
      const regs = data.registrations || [];
      const waits = data.waitlist_entries || [];
      if (
        regs.some((r) => String(r.student_university_id) === String(uid)) ||
        waits.some((w) => String(w.student_university_id) === String(uid))
      ) {
        return result;
      }
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return result;
}

async function ensureBootcamp() {
  return once('bootcamp', async () => {
    const list = await api.get('/activities?status=ACTIVE&org_id=1&limit=100', 'president');
    const found = (Array.isArray(list) ? list : []).find((a) => a.title === 'AI & Python Bootcamp');
    if (!found) throw new Error('Seeded AI & Python Bootcamp activity not found');
    const detail = await api.get(`/activities/${found.id}`, 'president');
    const sessions = detail.sessions || [];
    const session2 = sessions.find((s) => s.session_number === 2) || sessions[sessions.length - 1];
    const session1 = sessions.find((s) => s.session_number === 1) || sessions[0];
    return {
      id: found.id,
      title: found.title,
      session1Id: session1.id,
      session2Id: session2.id,
      sessions,
    };
  });
}

async function ensureInstantActivity() {
  return once('instant', () =>
    createPublishedActivity({
      key: 'instant',
      label: 'Instant Registration',
      maxParticipants: 8,
      hasWaitlist: true,
      waitlistMax: 4,
    }),
  );
}

async function ensureApplicationActivity() {
  return once('application', async () => {
    const fx = await createPublishedActivity({
      key: 'application',
      label: 'Application Workshop',
      maxParticipants: 6,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'motivation',
            type: 'text',
            label: 'Why do you want to join?',
            required: true,
            max_length: 240,
          },
          {
            id: 'experience',
            type: 'single_choice',
            label: 'Experience level',
            required: true,
            options: ['Beginner', 'Intermediate', 'Advanced'],
          },
        ],
      },
    });
    return fx;
  });
}

async function ensurePriorityActivity(key = 'priority', label = 'Priority Allocation') {
  return once(key, () =>
    createPublishedActivity({
      key,
      label,
      maxParticipants: 2,
      hasWaitlist: true,
      waitlistMax: 2,
      priorityDepartments: ['CST'],
      priorityAcademicLevels: ['BACHELOR'],
    }),
  );
}

async function ensurePriorityPendingActivity() {
  return once('priorityPending', async () => {
    const fx = await createPublishedActivity({
      key: 'priorityPending',
      label: 'Priority Pending',
      maxParticipants: 2,
      hasWaitlist: true,
      waitlistMax: 2,
      priorityDepartments: ['CST'],
      priorityAcademicLevels: ['BACHELOR'],
    });
    await register('ganesh', fx.id);
    await register('lakshmi', fx.id);
    return fx;
  });
}

async function ensureWaitlistActivity() {
  return once('waitlist', async () => {
    const fx = await createPublishedActivity({
      key: 'waitlist',
      label: 'Full Waitlist Event',
      maxParticipants: 1,
      hasWaitlist: true,
      waitlistMax: 3,
    });
    await register('ganesh', fx.id);
    return fx;
  });
}

async function ensureWithdrawActivity() {
  return once('withdraw', async () => {
    const fx = await createPublishedActivity({
      key: 'withdraw',
      label: 'Withdraw Target',
      maxParticipants: 6,
    });
    await register('student', fx.id);
    return fx;
  });
}

async function ensureTeamActivity(key = 'team', label = 'Team Challenge') {
  return once(`team:${key}`, () =>
    createPublishedActivity({
      key,
      label,
      registrationMode: 'TEAM',
      teamSizeMin: 2,
      teamSizeMax: 4,
      maxTeams: 4,
      maxWaitlistedTeams: 2,
    }),
  );
}

async function createTeam(activityId, leaderAccount, teamName, memberUniversityIds) {
  const leaderId = await api.internalStudentId(api.ACCOUNTS[leaderAccount] || leaderAccount);
  const ids = [leaderId];
  for (const uid of memberUniversityIds) ids.push(await api.internalStudentId(uid));
  const r = await api.post(
    `/activities/${activityId}/teams`,
    leaderAccount,
    { name: teamName, member_student_ids: ids },
    { headers: { 'Idempotency-Key': `${RUN_TOKEN}-${activityId}-${teamName}`.replace(/\s+/g, '-') } },
  );
  return r;
}

async function ensureTeamManageActivity() {
  return once('teamManage', async () => {
    const fx = await createPublishedActivity({
      key: 'teamManage',
      label: 'Team Manage Event',
      registrationMode: 'TEAM',
      teamSizeMin: 2,
      teamSizeMax: 4,
      maxTeams: 4,
      maxWaitlistedTeams: 2,
    });
    fx.team = await createTeam(fx.id, 'student', `Audit Squad ${RUN_TOKEN}`, ['202383000003']);
    fx.otherTeam = await createTeam(fx.id, 'lakshmi', `Other Squad ${RUN_TOKEN}`, ['202383000012']);
    return fx;
  });
}

async function ensureTeamWithdrawActivity() {
  return once('teamWithdraw', async () => {
    const fx = await createPublishedActivity({
      key: 'teamWithdraw',
      label: 'Team Withdraw Event',
      registrationMode: 'TEAM',
      teamSizeMin: 2,
      teamSizeMax: 4,
      maxTeams: 4,
      maxWaitlistedTeams: 2,
    });
    fx.team = await createTeam(fx.id, 'student', `Audit Withdraw ${RUN_TOKEN}`, ['202383000003']);
    return fx;
  });
}

async function ensureBlockedActivity() {
  return once('blocked', async () => {
    const fx = await createPublishedActivity({
      key: 'blocked',
      label: 'Blocked Registration Event',
      maxParticipants: 10,
    });
    const studentInternal = await api.internalStudentId('202383000002');
    const expiry = iso(Date.now() + 2 * 86400e3);
    const block = await api.post('/organizations/1/blocks', 'president', {
      student_ids: [studentInternal],
      reason: `Audit block ${RUN_TOKEN}`,
      expires_at: expiry,
    });
    fx.blockBatchId = block.batch_id;
    return fx;
  });
}

async function unblockCurrentStudent() {
  const studentInternal = await api.internalStudentId('202383000002');
  await api.post('/organizations/1/blocks/unblock', 'president', { student_ids: [studentInternal] }).catch(() => {});
}

async function ensureWalkInActivity() {
  return once('walkIn', () =>
    createPublishedActivity({
      key: 'walkIn',
      label: 'Walk-in Check-In Event',
      entryMode: 'WALK_IN',
      location: 'Audit Atrium',
      // Keep this walk-in fixture on the next day so it never becomes the
      // President dashboard's "today" priority activity ahead of an ongoing case.
      startMs: Date.now() + 24 * 3600e3,
      endMs: Date.now() + 26 * 3600e3,
    }),
  );
}

async function ensureShareActivity() {
  return once('share', () =>
    createPublishedActivity({ key: 'share', label: 'Share Link Event', maxParticipants: 20 }),
  );
}

async function ensureOngoingActivity() {
  return once('ongoing', () =>
    createPublishedActivity({
      key: 'ongoing',
      label: 'Ongoing Session Event',
      maxParticipants: 10,
      startMs: Date.now() - 30 * 60e3,
      endMs: Date.now() + 4 * 3600e3,
      registrationOpenMs: Date.now() - 4 * 86400e3,
      registrationCloseMs: Date.now() - 2 * 3600e3,
    }),
  );
}

async function ensureStampsActivity() {
  return once('stamps', () =>
    createPublishedActivity({
      key: 'stamps',
      label: 'Stamp Rules Event',
      maxParticipants: 15,
      stampRules: [
        {
          rule_type: 'ALL_SESSIONS',
          name: 'Perfect Attendance',
          description: 'Attend every session to earn the Perfect Attendance stamp.',
        },
      ],
    }),
  );
}

async function ensureCompetitionActivity() {
  return once('competition', async () => {
    const fx = await createPublishedActivity({
      key: 'competition',
      label: 'Coding Leaderboard Cup',
      type: 'COMPETITION',
      platform: 'HACKERRANK',
      maxParticipants: 20,
    });
    const profiles = [
      ['ganesh', 'tourist'],
      ['student', 'Petr'],
      ['lakshmi', 'rng_58'],
    ];
    for (const [account, handle] of profiles) {
      await api.post('/me/competition-profiles', account, { platform: 'HACKERRANK', handle });
      await register(account, fx.id);
    }
    const nowSec = Math.floor(Date.now() / 1000);
    await api.post('/competitions/import-results', 'president', {
      activity_id: fx.id,
      platform: 'HACKERRANK',
      results: [
        { rank: 1, score: 980, time_taken: 95.5, index: 0, hacker: 'tourist', timestamp: nowSec },
        { rank: 2, score: 850, time_taken: 110, index: 1, hacker: 'Petr', timestamp: nowSec },
        { rank: 3, score: 700, time_taken: 130, index: 2, hacker: 'rng_58', timestamp: nowSec },
      ],
    });
    const lb = await api.get(`/competitions/activities/${fx.id}/results`, 'student');
    fx.leaderboard = lb;
    return fx;
  });
}

async function ensureMultiRoleActivity() {
  return once('multiRole', async () => {
    const now = Date.now();
    const host = await createPublishedActivity({
      key: 'multiRoleHost',
      label: 'Multi Role Event',
      maxParticipants: 20,
    });
    const child = await api.post(`/activities/${host.id}/roles`, 'president', {
      role_label: 'Audit Crew',
      host_role_label: 'Audit Participant',
      title: `Audit Multi Role Crew ${RUN_TOKEN}`,
      description: `Synthetic role-specific details for audit ${RUN_TOKEN}.`,
      entry_mode: 'REGISTERED',
      registration_mode: 'INDIVIDUAL',
      max_participants: 10,
      has_waitlist: true,
      waitlist_max: 5,
      registration_open: iso(now - 86400e3),
      registration_close: iso(Math.min(host.sessionStartMs - 3600e3, now + 6 * 3600e3)),
      eligible_session_ids: [host.sessionId],
    });
    await api.post(`/activities/${child.id}/publish?notify_students=false`, 'president', {}).catch(() => {});
    host.childId = child.id;
    host.roles = (await api.get(`/activities/${host.id}/roles`, 'president')).roles || [];
    return host;
  });
}

async function ensureReviewApplicationActivity() {
  return once('reviewApplication', async () => {
    const fx = await createPublishedActivity({
      key: 'reviewApplication',
      label: 'Application Review Event',
      maxParticipants: 10,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'motivation',
            type: 'text',
            label: 'Why do you want to join?',
            required: true,
            max_length: 240,
          },
          {
            id: 'experience',
            type: 'single_choice',
            label: 'Experience level',
            required: true,
            options: ['Beginner', 'Intermediate', 'Advanced'],
          },
        ],
      },
    });
    const application = await api.post(`/activities/${fx.id}/register-application`, 'ganesh', {
      questionnaire_answers: {
        motivation: `I want to contribute to the audit workshop ${RUN_TOKEN}.`,
        experience: 'Intermediate',
      },
    });
    fx.application = application;
    return fx;
  });
}

async function ensureRegistrationsFilterActivity() {
  return once('registrationsFilter', async () => {
    const fx = await createPublishedActivity({
      key: 'registrationsFilter',
      label: 'Registration Filter Event',
      maxParticipants: 12,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'motivation',
            type: 'text',
            label: 'Why do you want to join?',
            required: true,
            max_length: 240,
          },
          {
            id: 'experience',
            type: 'single_choice',
            label: 'Experience level',
            required: true,
            options: ['Beginner', 'Intermediate', 'Advanced'],
          },
        ],
      },
    });
    await api.post(`/activities/${fx.id}/register-application`, 'ganesh', {
      questionnaire_answers: { motivation: 'Audit filter answer alpha', experience: 'Advanced' },
    });
    await api.post(`/activities/${fx.id}/register-application`, 'lakshmi', {
      questionnaire_answers: { motivation: 'Audit filter answer beta', experience: 'Beginner' },
    });
    return fx;
  });
}

async function ensurePresidentTeamActivity() {
  return once('presidentTeam', async () => {
    const fx = await createPublishedActivity({
      key: 'presidentTeam',
      label: 'President Team Event',
      registrationMode: 'TEAM',
      teamSizeMin: 2,
      teamSizeMax: 4,
      maxTeams: 3,
      maxWaitlistedTeams: 2,
    });
    fx.team = await createTeam(fx.id, 'ganesh', `President Audit Team ${RUN_TOKEN}`, ['202383000004']);
    return fx;
  });
}

async function ensureBlockSourceActivity() {
  return once('blockSource', async () => {
    const fx = await createPublishedActivity({
      key: 'blockSource',
      label: 'Block Source Event',
      maxParticipants: 10,
    });
    await register('ganesh', fx.id);
    await register('lakshmi', fx.id);
    return fx;
  });
}

async function ensureDraftActivity() {
  return once('draft', () =>
    createPublishedActivity({
      key: 'draft',
      label: 'Draft Publish Target',
      maxParticipants: 12,
      publish: false,
    }),
  );
}

async function ensureSettingsDraftActivity() {
  return once('settingsDraft', () =>
    createPublishedActivity({
      key: 'settingsDraft',
      label: 'Settings Draft Target',
      maxParticipants: 12,
      publish: false,
    }),
  );
}

async function ensureSessionControlsActivity() {
  return once('sessionControls', () =>
    createPublishedActivity({
      key: 'sessionControls',
      label: 'Session Controls Event',
      maxParticipants: 10,
      startMs: Date.now() + 36 * 3600e3,
      endMs: Date.now() + 38 * 3600e3,
    }),
  );
}

async function ensureLiveSessionActivity() {
  return once('liveSession', () =>
    createPublishedActivity({
      key: 'liveSession',
      label: 'Live Session Controls Event',
      maxParticipants: 10,
      startMs: Date.now() - 20 * 60e3,
      endMs: Date.now() + 4 * 3600e3,
      registrationOpenMs: Date.now() - 4 * 86400e3,
      registrationCloseMs: Date.now() - 2 * 3600e3,
    }),
  );
}

async function createSpecialCheckFixture(key, label, registerAccounts = []) {
  return once(`specialCheck:${key}`, async () => {
    const now = Date.now();
    const fx = await createPublishedActivity({
      key,
      label,
      maxParticipants: 10,
      startMs: now + 36 * 3600e3,
      endMs: now + 38 * 3600e3,
      registrationOpenMs: now - 2 * 86400e3,
      registrationCloseMs: now + 6 * 3600e3,
    });
    for (const account of registerAccounts) {
      await register(account, fx.id);
    }
    return fx;
  });
}

function ensureSpecialRotationActivity() {
  return createSpecialCheckFixture('specialRotation', 'Special Check Rotation Event', ['student']);
}

function ensureSpecialRecognitionActivity() {
  return createSpecialCheckFixture('specialRecognition', 'Special Check Recognition Event', ['student']);
}

function ensureSpecialRetryActivity() {
  return createSpecialCheckFixture('specialRetry', 'Special Check Retry Event', ['student']);
}

function ensureSpecialScannerActivity() {
  return createSpecialCheckFixture('specialScanner', 'Special Check Scanner Event', ['sita', 'ganesh']);
}

function ensureSpecialImportActivity() {
  return createSpecialCheckFixture('specialImport', 'Special Check Import Event', [
    'ganesh',
    'lakshmi',
    'sita',
    'vishnu',
    'parvati',
  ]);
}

function ensureSpecialWindowActivity() {
  return createSpecialCheckFixture('specialWindowActions', 'Special Check Window Event', []);
}

async function ensureAttendanceNotRegisteredActivity() {
  return once('attendanceNotRegistered', () => {
    const now = Date.now();
    return createPublishedActivity({
      key: 'attendanceNotRegistered',
      label: 'Attendance Not Registered Event',
      maxParticipants: 5,
      startMs: now - 20 * 60e3,
      endMs: now + 4 * 3600e3,
      registrationOpenMs: now - 2 * 86400e3,
      registrationCloseMs: now - 60 * 60e3,
    });
  });
}

function nextSafeFutureSessionStart() {
  const now = Date.now();
  const base = new Date(now + 24 * 3600e3);
  let ms = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), 4, 0, 0);
  while (ms <= now + 8 * 3600e3) ms += 24 * 3600e3;
  return ms;
}

async function ensureAttendanceRoleRestrictionActivity() {
  return once('attendanceRoleRestriction', async () => {
    const now = Date.now();
    const start1 = nextSafeFutureSessionStart();
    const start2 = start1 + 24 * 3600e3;
    const host = await createPublishedActivity({
      key: 'attendanceRoleRestriction',
      label: 'Attendance Role Restriction Event',
      maxParticipants: 20,
      startMs: start1,
      endMs: start1 + 2 * 3600e3,
      registrationOpenMs: now - 86400e3,
      registrationCloseMs: now + 6 * 3600e3,
      extraSessions: [{ startMs: start2, endMs: start2 + 2 * 3600e3, location: 'Audit Hall 202' }],
    });
    const detail = await api.get(`/activities/${host.id}`, 'president');
    const sessions = detail.sessions || [];
    const session2 = sessions.find((s) => Number(s.id) !== Number(host.sessionId));
    if (!session2) throw new Error('Role restriction fixture did not create a second session');
    const child = await api.post(`/activities/${host.id}/roles`, 'president', {
      role_label: 'Audit Restricted Crew',
      host_role_label: 'Audit Participant',
      title: `Audit Restricted Crew ${RUN_TOKEN}`,
      description: `Synthetic role-restricted activity for audit ${RUN_TOKEN}.`,
      entry_mode: 'REGISTERED',
      registration_mode: 'INDIVIDUAL',
      max_participants: 10,
      has_waitlist: true,
      waitlist_max: 5,
      registration_open: iso(now - 86400e3),
      registration_close: iso(now + 6 * 3600e3),
      eligible_session_ids: [session2.id],
    });
    await api.post(`/activities/${child.id}/publish?notify_students=false`, 'president', {});
    await register('student', child.id);
    await api.put(`/activities/${host.id}/sessions/${host.sessionId}/roles`, 'president', {
      applies_to_all_roles: false,
      activity_ids: [host.id],
    });
    return { ...host, childId: child.id };
  });
}

async function ensureAttendanceWalkInActivity() {
  return once('attendanceWalkIn', async () => {
    const now = Date.now();
    const fx = await createPublishedActivity({
      key: 'attendanceWalkIn',
      label: 'Attendance Walk-in Event',
      entryMode: 'WALK_IN',
      location: 'Audit Atrium',
      startMs: now - 15 * 60e3,
      endMs: now + 4 * 3600e3,
    });
    await api.patch(`/activities/${fx.id}`, 'president', { role_label: 'Audit Walker' });
    return { ...fx, roleLabel: 'Audit Walker' };
  });
}

async function deleteAllSessionWindows(sessionId) {
  const existing = await api.get(`/attendance/sessions/${sessionId}/windows`, 'president').catch(() => []);
  for (const win of existing || []) await deleteWindow(win.id);
}

async function ensureLinkChildDraft() {
  return once('linkChildDraft', () =>
    createPublishedActivity({
      key: 'linkChildDraft',
      label: 'Linkable Draft Activity',
      maxParticipants: 8,
      publish: false,
    }),
  );
}

async function ensureLinkHostActivity() {
  return once('linkHost', () =>
    createPublishedActivity({
      key: 'linkHost',
      label: 'Link Existing Host',
      maxParticipants: 15,
    }),
  );
}

// ---------- Attendance helpers ----------

async function createWindow(sessionId, payload) {
  return api.post(`/attendance/sessions/${sessionId}/windows`, 'president', payload);
}

async function deleteWindow(windowId) {
  return api.del(`/attendance/windows/${windowId}`, 'president').catch(() => {});
}

async function assignVolunteer(sessionId, universityId) {
  const sid = await api.internalStudentId(universityId);
  const existing = await api.get(`/sessions/${sessionId}/volunteers`, 'president');
  const list = Array.isArray(existing) ? existing : existing.volunteers || [];
  if (!list.some((v) => Number(v.student_id) === Number(sid))) {
    await api.post(`/sessions/${sessionId}/volunteers`, 'president', { student_ids: [sid] }).catch(() => {});
  }
  return sid;
}

async function removeVolunteer(sessionId, universityId) {
  const sid = await api.internalStudentId(universityId);
  await api.del(`/sessions/${sessionId}/volunteers/${sid}`, 'president').catch(() => {});
}

async function startVolunteerShift(sessionId) {
  return api.get(`/sessions/${sessionId}/volunteer/start`, 'volunteer');
}

async function endVolunteerShift(sessionId) {
  return api.post(`/sessions/${sessionId}/volunteer/end`, 'volunteer', {}).catch(() => {});
}

// ---------- Special check helpers ----------

async function openSpecialWindow(activityId) {
  const current = await api.get(`/activities/${activityId}/special-checks/window`, 'president').catch(() => null);
  if (current && current.is_open) return current;
  const r = await api.post(`/activities/${activityId}/special-checks/window/open`, 'president', {});
  return r.window || r;
}

async function closeSpecialWindow(activityId) {
  const current = await api.get(`/activities/${activityId}/special-checks/window`, 'president').catch(() => null);
  if (!current || !current.is_open) return current;
  const r = await api.post(`/activities/${activityId}/special-checks/window/close`, 'president', {});
  return r.window || r;
}

async function bulkMarkSpecial(activityId, studentNumbers) {
  return api.post(`/activities/${activityId}/special-checks/bulk-mark`, 'president', {
    student_numbers: studentNumbers,
  });
}

// ---------- Writing helpers ----------

async function createPost(account, { body, isAnonymous = false, activityIds = [], publish = true }) {
  const created = await api.post('/posts', account, {
    body,
    is_anonymous: isAnonymous,
    activity_ids: activityIds,
  });
  if (!publish) return created;
  return api.post(`/posts/${created.id}/publish`, account, { expected_version: created.version });
}

async function createComment(account, postId, body, parentId = null) {
  return api.post(`/posts/${postId}/comments`, account, { body, parent_id: parentId });
}

async function createCollection(account, name, description = '') {
  return api.post('/collections', account, { name, description });
}

async function ensureWritingFeedPosts() {
  return once('writingFeed', async () => {
    const boot = await ensureBootcamp();
    const bodyGanesh = longBody('Ganesh campus writing').slice(0, 1800);
    const ganeshPost = await createPost('ganesh', {
      body: bodyGanesh,
      activityIds: [boot.id],
      publish: true,
    });
    const vishnuPost = await createPost('durga', {
      body: longBody('Durga campus writing').slice(0, 1800),
      publish: true,
    });
    const anonPost = await createPost('parvati', {
      body: longBody('Anonymous campus writing').slice(0, 1800),
      isAnonymous: true,
      publish: true,
    });
    const ganeshCollection = await createCollection(
      'ganesh',
      `Audit Reading List ${RUN_TOKEN}`,
      'Synthetic named collection for audit coverage.',
    );
    await api.put(`/collections/${ganeshCollection.id}/posts/${ganeshPost.id}`, 'ganesh', { position: 1 });
    return { ganeshPost, vishnuPost, anonPost, ganeshCollection };
  });
}

async function ensureWritingInteractionPost() {
  return once('writingInteraction', async () => {
    const boot = await ensureBootcamp();
    const post = await createPost('sita', {
      body: longBody('Sita discussion starter').slice(0, 1800),
      activityIds: [boot.id],
      publish: true,
    });
    const comment = await createComment(
      'ganesh',
      post.id,
      'This synthetic top-level comment is long enough to meet the fifty character minimum for comments.',
    );
    return { post, comment };
  });
}

async function ensureWritingReportPost() {
  return once('writingReport', async () => {
    const post = await createPost('hanuman', {
      body: longBody('Hanuman report target post').slice(0, 1800),
      publish: true,
    });
    const comment = await createComment(
      'lakshmi',
      post.id,
      'This synthetic reportable comment is long enough to meet the fifty character minimum for comments.',
    );
    return { post, comment };
  });
}

async function ensureArjunWritingPost() {
  return once('arjunWriting', async () => {
    const post = await createPost('student', {
      body: longBody('Arjun own writing post').slice(0, 1800),
      publish: true,
    });
    const comment = await createComment(
      'ganesh',
      post.id,
      'This synthetic comment on Arjun writing is long enough to exceed the minimum fifty characters.',
    );
    return { post, comment };
  });
}

async function ensureArjunDraft() {
  return once('arjunDraft', () =>
    createPost('student', {
      body: longBody('Arjun private draft for My Writing').slice(0, 1200),
      publish: false,
    }),
  );
}

async function ensureMembershipCollection() {
  return once('membershipCollection', () =>
    createCollection(
      'student',
      `Audit Membership Collection ${RUN_TOKEN}`,
      'Synthetic collection used to exercise membership ordering.',
    ),
  );
}

async function ensureRavanDraftPost() {
  return once('ravanPost', () =>
    createPost('ravan', {
      body: longBody('Ravan own post for edit and delete').slice(0, 1800),
      publish: true,
    }),
  );
}

async function ensureChandraPublished() {
  // Not created up-front: the publish-edit-delete case publishes through the UI.
  return null;
}

async function ensureReflectionSeed() {
  return once('reflectionSeed', async () => {
    // Ganesh's feed post already links the Bootcamp activity, so reflections exist.
    const feed = await ensureWritingFeedPosts();
    return { post: feed.ganeshPost };
  });
}

// ---------- Block helpers ----------

async function createBlockBatch(universityIds, reason, extra = {}) {
  const ids = [];
  for (const uid of universityIds) ids.push(await api.internalStudentId(uid));
  const body = { student_ids: ids, reason, ...extra };
  return api.post('/organizations/1/blocks', 'president', body);
}

async function cleanupBlocksForStudents(universityIds) {
  const ids = [];
  for (const uid of universityIds) ids.push(await api.internalStudentId(uid));
  await api.post('/organizations/1/blocks/unblock', 'president', { student_ids: ids }).catch(() => {});
}

async function ensureBlocksListFixture() {
  return once('blocksList', async () => {
    const alpha = await createBlockBatch(
      ['202383000003', '202383000004', '202383000007', '202383000012', '202383000013', '202383000014', '202383000015', '202383000016'],
      'Audit block batch alpha',
      { max_activities: 3 },
    );
    const beta = await createBlockBatch(
      ['202383000017', '202383000018'],
      'Audit block batch beta',
      { max_activities: 2 },
    );
    return { alpha, beta };
  });
}

async function cleanupBlocksListFixture() {
  for (const batchId of [1]) {
    // no-op placeholder; concrete cleanup uses student ids below
  }
  await cleanupBlocksForStudents([
    '202383000003', '202383000004', '202383000007', '202383000012',
    '202383000013', '202383000014', '202383000015', '202383000016',
    '202383000017', '202383000018',
  ]);
}

async function ensureUnblockOneBlock() {
  return once('unblockOne', () =>
    createBlockBatch(['202383000009'], 'Audit block unblock one', { max_activities: 2 }),
  );
}

async function ensureBatchUnblockFixtures() {
  return once('batchUnblock', async () => {
    // Make reruns deterministic if a previous failed run left these students blocked.
    await cleanupBlocksForStudents(['202383000010', '202383000011', '202383000005', '202383000006']);
    const selected = await createBlockBatch(['202383000010', '202383000011'], 'Audit block batch selected', {
      max_activities: 2,
    });
    const all = await createBlockBatch(['202383000005', '202383000006'], 'Audit block batch all', {
      max_activities: 2,
    });
    return { selected, all };
  });
}

async function ensureOrgMemberPresent(universityId, displayTitle = 'Audit Ops') {
  const sid = await api.internalStudentId(universityId);
  const members = await api.get('/organizations/1/members', 'president');
  const existing = (members.members || []).find((m) => m.student_id === sid);
  if (existing) return existing;
  return api.post('/organizations/1/members', 'president', {
    student_id: sid,
    display_title: displayTitle,
    preset_id: 'event_ops',
    powers: null,
    expires_at: iso(Date.now() + 7 * 86400e3),
  });
}

async function removeOrgMemberIfPresent(universityId) {
  const sid = await api.internalStudentId(universityId);
  await api.del(`/organizations/1/members/${sid}`, 'president').catch(() => {});
}

// ---------- Task 1: permissions, invites, team lifecycle, org team ----------

async function revokeActingPresidentIfPresent(universityId) {
  const sid = await api.internalStudentId(universityId);
  await api.del(`/organizations/1/acting-president/${sid}`, 'president').catch(() => {});
  return sid;
}

async function ensureActingPresidentFixture(universityId = '202383000003') {
  return once(`actingPresident:${universityId}`, async () => {
    const sid = await revokeActingPresidentIfPresent(universityId);
    await removeOrgMemberIfPresent(universityId);
    await api.put('/organizations/1/acting-president', 'president', { student_id: sid });
    return { studentId: sid, universityId };
  });
}

async function ensureDelegatedMemberFixture(
  universityId = '202383000005',
  presetId = 'event_ops',
  displayTitle = 'Audit Ops',
) {
  return once(`delegatedMember:${universityId}:${presetId}`, async () => {
    const sid = await revokeActingPresidentIfPresent(universityId);
    await removeOrgMemberIfPresent(universityId);
    const member = await api.post('/organizations/1/members', 'president', {
      student_id: sid,
      display_title: displayTitle,
      preset_id: presetId,
      powers: null,
      expires_at: iso(Date.now() + 7 * 86400e3),
    });
    return { studentId: sid, universityId, displayTitle, presetId, member };
  });
}

async function ensurePlainOrgMember(universityId, displayTitle = 'Audit Member') {
  const uid = String(api.ACCOUNTS[universityId] || universityId);
  return once(`plainOrgMember:${uid}`, async () => {
    const sid = await api.internalStudentId(uid);
    const members = await api.get('/organizations/1/members', 'president');
    const existing = (members.members || []).find((m) => Number(m.student_id) === Number(sid));
    if (existing && (existing.direct_powers || []).length === 0) return existing;
    await revokeActingPresidentIfPresent(uid);
    await removeOrgMemberIfPresent(uid);
    return api.post('/organizations/1/members', 'president', {
      student_id: sid,
      display_title: displayTitle,
      preset_id: null,
      powers: [],
      expires_at: null,
    });
  });
}

async function ensureNotOrgMember(universityId) {
  await revokeActingPresidentIfPresent(universityId);
  await removeOrgMemberIfPresent(universityId);
}

async function ensureMemberInviteFixture(key, label, opts = {}) {
  return once(`memberInvite:${key}`, async () => {
    const fx = await createPublishedActivity({
      key,
      label,
      maxParticipants: opts.maxParticipants ?? 5,
      hasWaitlist: opts.hasWaitlist ?? false,
      waitlistMax: opts.waitlistMax,
      priorityDepartments: opts.priorityDepartments || [],
      priorityAcademicLevels: opts.priorityAcademicLevels || [],
    });
    if (opts.fillWith) await register(opts.fillWith, fx.id);
    if (opts.memberAccount) {
      await ensurePlainOrgMember(opts.memberAccount, `${label} Member`);
    }
    const invite = await api.post(`/activities/${fx.id}/member-invite`, 'president', {});
    return {
      ...fx,
      inviteToken: invite.invite_token,
      inviteUrl: invite.invite_url,
    };
  });
}

async function ensureInvitedReviewerActivity() {
  return once('invitedReviewer', async () => {
    const fx = await createPublishedActivity({
      key: 'invitedReviewer',
      label: 'Invited Reviewer Event',
      maxParticipants: 6,
      requiresApproval: true,
      reviewerEmails: ['202383000003@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'motivation',
            type: 'text',
            label: 'Why do you want to join?',
            required: true,
            max_length: 240,
          },
          {
            id: 'experience',
            type: 'single_choice',
            label: 'Experience level',
            required: true,
            options: ['Beginner', 'Intermediate', 'Advanced'],
          },
        ],
      },
    });
    await api.post(`/activities/${fx.id}/register-application`, 'lakshmi', {
      questionnaire_answers: {
        motivation: `Reviewer approval target ${RUN_TOKEN}.`,
        experience: 'Intermediate',
      },
    });
    await api.post(`/activities/${fx.id}/register-application`, 'parvati', {
      questionnaire_answers: {
        motivation: `Reviewer rejection target ${RUN_TOKEN}.`,
        experience: 'Beginner',
      },
    });
    return fx;
  });
}

async function ensureDelegatedPendingActivity() {
  return once('delegatedPending', async () => {
    const fx = await createPublishedActivity({
      key: 'delegatedPending',
      label: 'Delegated Review Read Event',
      maxParticipants: 8,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'motivation',
            type: 'text',
            label: 'Why do you want to join?',
            required: true,
            max_length: 240,
          },
        ],
      },
    });
    await api.post(`/activities/${fx.id}/register-application`, 'yamuna', {
      questionnaire_answers: { motivation: `Delegated pending target ${RUN_TOKEN}.` },
    });
    return fx;
  });
}

async function ensureRoleConflictActivity() {
  return once('roleConflict', async () => {
    const now = Date.now();
    const host = await createPublishedActivity({
      key: 'roleConflictHost',
      label: 'Role Conflict Event',
      maxParticipants: 20,
    });
    const child = await api.post(`/activities/${host.id}/roles`, 'president', {
      role_label: 'Audit Crew',
      host_role_label: 'Audit Participant',
      title: `Audit Role Conflict Crew ${RUN_TOKEN}`,
      description: `Synthetic role conflict details for audit ${RUN_TOKEN}.`,
      entry_mode: 'REGISTERED',
      registration_mode: 'INDIVIDUAL',
      max_participants: 10,
      has_waitlist: true,
      waitlist_max: 5,
      registration_open: iso(now - 86400e3),
      registration_close: iso(Math.min(host.sessionStartMs - 3600e3, now + 6 * 3600e3)),
      eligible_session_ids: [host.sessionId],
    });
    await api.post(`/activities/${child.id}/publish?notify_students=false`, 'president', {}).catch(() => {});
    await register('student', host.id);
    host.childId = child.id;
    host.roles = (await api.get(`/activities/${host.id}/roles`, 'student')).roles || [];
    return host;
  });
}

async function createTeamActivityFixture(key, label, opts = {}) {
  return createPublishedActivity({
    key,
    label,
    registrationMode: 'TEAM',
    teamSizeMin: opts.teamSizeMin ?? 2,
    teamSizeMax: opts.teamSizeMax ?? 4,
    maxTeams: opts.maxTeams ?? 4,
    hasWaitlist: opts.hasWaitlist ?? true,
    maxWaitlistedTeams: opts.maxWaitlistedTeams ?? 2,
  });
}

async function getTeamForAdmin(activityId, teamId) {
  return api.get(`/activities/${activityId}/teams/${teamId}`, 'president');
}

async function teamAdminAction(activityId, teamId, body, key) {
  const current = await getTeamForAdmin(activityId, teamId);
  const idempotencyKey =
    key || `${RUN_TOKEN}-admin-${activityId}-${teamId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return api.post(
    `/activities/${activityId}/teams/${teamId}/admin-actions`,
    'president',
    { ...body, expected_version: current.version },
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
}

async function getTeamEventsForAdmin(activityId, teamId, limit = 100) {
  return api.get(`/activities/${activityId}/teams/${teamId}/events?limit=${limit}`, 'president');
}

async function ensureTeamWaitlistActivity() {
  return once('teamWaitlistLifecycle', async () => {
    const fx = await createTeamActivityFixture('teamWaitlistLifecycle', 'Team Waitlist Event', {
      maxTeams: 1,
      maxWaitlistedTeams: 2,
    });
    fx.confirmedTeam = await createTeam(
      fx.id,
      'lakshmi',
      `Waitlist Confirmed ${RUN_TOKEN}`,
      ['202383000012'],
    );
    return fx;
  });
}

async function ensureTeamWaitlistFullActivity() {
  return once('teamWaitlistFull', async () => {
    const fx = await createTeamActivityFixture('teamWaitlistFull', 'Team Waitlist Full Event', {
      maxTeams: 1,
      maxWaitlistedTeams: 1,
    });
    fx.confirmedTeam = await createTeam(
      fx.id,
      'lakshmi',
      `Full Confirmed ${RUN_TOKEN}`,
      ['202383000012'],
    );
    fx.waitingTeam = await createTeam(
      fx.id,
      'parvati',
      `Full Waiting ${RUN_TOKEN}`,
      ['202383000011'],
    );
    return fx;
  });
}

async function ensureTeamPromotionActivity() {
  return once('teamPromotion', async () => {
    const fx = await createTeamActivityFixture('teamPromotion', 'Team Promotion Event', {
      maxTeams: 1,
      maxWaitlistedTeams: 2,
    });
    fx.confirmedTeam = await createTeam(
      fx.id,
      'lakshmi',
      `Promotion Confirmed ${RUN_TOKEN}`,
      ['202383000012'],
    );
    fx.waitingTeam = await createTeam(
      fx.id,
      'student',
      `Promotion Waiting ${RUN_TOKEN}`,
      ['202383000003'],
    );
    return fx;
  });
}

async function ensureTeamMemberLeaveActivity() {
  return once('teamMemberLeave', async () => {
    const fx = await createTeamActivityFixture('teamMemberLeave', 'Team Member Leave Event', {
      hasWaitlist: false,
    });
    fx.team = await createTeam(
      fx.id,
      'student',
      `Leave Team ${RUN_TOKEN}`,
      ['202383000003'],
    );
    return fx;
  });
}

async function ensureTeamGraceRepairActivity() {
  return once('teamGraceRepair', async () => {
    const fx = await createTeamActivityFixture('teamGraceRepair', 'Team Grace Repair Event', {
      hasWaitlist: false,
    });
    const team = await createTeam(
      fx.id,
      'student',
      `Grace Team ${RUN_TOKEN}`,
      ['202383000003'],
    );
    const ganeshId = await api.internalStudentId('202383000003');
    fx.team = await teamAdminAction(fx.id, team.team_id, {
      action: 'remove_member',
      reason: 'Audit fixture: create grace state',
      student_id: ganeshId,
    });
    return fx;
  });
}

async function ensureTeamManagerAddActivity() {
  return once('teamManagerAdd', async () => {
    const fx = await createTeamActivityFixture('teamManagerAdd', 'Team Manager Add Event');
    fx.team = await createTeam(fx.id, 'student', `Manager Add ${RUN_TOKEN}`, [
      '202383000003',
      '202383000004',
    ]);
    return fx;
  });
}

async function ensureTeamManagerRemoveActivity() {
  return once('teamManagerRemove', async () => {
    const fx = await createTeamActivityFixture('teamManagerRemove', 'Team Manager Remove Event');
    fx.team = await createTeam(fx.id, 'student', `Manager Remove ${RUN_TOKEN}`, [
      '202383000003',
      '202383000004',
    ]);
    return fx;
  });
}

async function ensureTeamManagerUnderMinimumActivity() {
  return once('teamManagerUnderMinimum', async () => {
    const fx = await createTeamActivityFixture(
      'teamManagerUnderMinimum',
      'Team Manager Under Minimum Event',
    );
    fx.team = await createTeam(fx.id, 'student', `Manager Minimum ${RUN_TOKEN}`, [
      '202383000003',
    ]);
    return fx;
  });
}

async function ensureTeamManagerReplaceLeaderActivity() {
  return once('teamManagerReplaceLeader', async () => {
    const fx = await createTeamActivityFixture(
      'teamManagerReplaceLeader',
      'Team Manager Replace Leader Event',
    );
    fx.team = await createTeam(fx.id, 'student', `Manager Leader ${RUN_TOKEN}`, [
      '202383000003',
      '202383000004',
    ]);
    return fx;
  });
}

async function ensureTeamManagerConfirmWaitingActivity() {
  return once('teamManagerConfirmWaiting', async () => {
    const fx = await createTeamActivityFixture(
      'teamManagerConfirmWaiting',
      'Team Manager Confirm Waiting Event',
      { maxTeams: 1, maxWaitlistedTeams: 2 },
    );
    fx.confirmedTeam = await createTeam(fx.id, 'lakshmi', `Confirm Confirmed ${RUN_TOKEN}`, [
      '202383000012',
    ]);
    fx.waitingTeam = await createTeam(
      fx.id,
      'student',
      `Confirm Waiting ${RUN_TOKEN}`,
      ['202383000003'],
    );
    return fx;
  });
}

async function ensureTeamManagerReinstateActivity() {
  return once('teamManagerReinstate', async () => {
    const fx = await createTeamActivityFixture('teamManagerReinstate', 'Team Manager Reinstate Event');
    const created = await createTeam(fx.id, 'student', `Manager Reinstate ${RUN_TOKEN}`, [
      '202383000003',
    ]);
    fx.team = await teamAdminAction(fx.id, created.team_id, {
      action: 'cancel_team',
      reason: 'Audit fixture: cancel for reinstatement',
    });
    return fx;
  });
}

async function ensureTeamManagerReasonActivity() {
  return once('teamManagerReason', async () => {
    const fx = await createTeamActivityFixture('teamManagerReason', 'Team Manager Reason Event');
    fx.team = await createTeam(fx.id, 'student', `Manager Reason ${RUN_TOKEN}`, [
      '202383000003',
    ]);
    return fx;
  });
}

async function waitForActivityRegistration(activityId, universityId, expectedStatus, timeoutMs = 15000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await api.get(`/activities/${activityId}/registrations`, 'president');
    if (expectedStatus === 'WAITLISTED' || expectedStatus === 'WAITLIST') {
      const entry = (last.waitlist_entries || []).find(
        (w) => String(w.student_university_id) === String(universityId),
      );
      if (entry) return { waitlistEntry: entry, snapshot: last };
    } else {
      const row = (last.registrations || []).find(
        (r) => String(r.student_university_id) === String(universityId) && r.status === expectedStatus,
      );
      if (row) return { registration: row, snapshot: last };
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(
    `Registration for ${universityId} on activity ${activityId} did not reach ${expectedStatus}: ${JSON.stringify(last && { registrations: last.registrations, waitlist_entries: last.waitlist_entries })}`,
  );
}

// ---------- Task 3: authoring, roles, publishing, review, exports and blocks ----------

async function createRoleForHost(host, opts = {}) {
  const now = Date.now();
  const payload = {
    role_label: opts.roleLabel,
    host_role_label: opts.hostRoleLabel || 'Audit Host Role',
    title: opts.title || title(`Role ${opts.roleLabel}`),
    description: `Synthetic linked role for audit ${RUN_TOKEN}.`,
    entry_mode: 'REGISTERED',
    registration_mode: 'INDIVIDUAL',
    max_participants: opts.maxParticipants ?? 10,
    has_waitlist: true,
    waitlist_max: 5,
    registration_open: iso(now - 86400e3),
    registration_close: iso(Math.min(host.sessionStartMs - 3600e3, now + 6 * 3600e3)),
    eligible_session_ids: opts.eligibleSessionIds ?? [host.sessionId],
  };
  return api.post(`/activities/${host.id}/roles`, 'president', payload);
}

async function ensureUnlinkRoleHostFor(key, label) {
  const host = await createPublishedActivity({
    key,
    label,
    maxParticipants: 20,
  });
  const roleLabel = `Audit Unlink Role ${RUN_TOKEN} ${key}`;
  const child = await createRoleForHost(host, {
    roleLabel,
    hostRoleLabel: 'Audit Unlink Host Role',
    eligibleSessionIds: [host.sessionId],
  });
  await api.put(`/activities/${host.id}/sessions/${host.sessionId}/roles`, 'president', {
    applies_to_all_roles: false,
    activity_ids: [host.id, child.id],
  });
  return {
    ...host,
    childId: child.id,
    childTitle: child.title,
    roleLabel,
    hostRoleLabel: 'Audit Unlink Host Role',
  };
}

async function ensureUnlinkRoleHost() {
  return once('task3UnlinkHost', () => ensureUnlinkRoleHostFor('task3UnlinkHost', 'Role Unlink Host'));
}

async function ensureUnlinkRoleCleanupHost() {
  return once('task3UnlinkCleanupHost', () =>
    ensureUnlinkRoleHostFor('task3UnlinkCleanupHost', 'Role Unlink Cleanup Host'),
  );
}

async function ensurePublishHostOnly() {
  return once('task3PublishHostOnly', async () => {
    const host = await createPublishedActivity({
      key: 'task3PublishHostOnly',
      label: 'Publish Host Only Draft',
      maxParticipants: 20,
      publish: false,
    });
    const roleLabel = `Audit Host Only Role ${RUN_TOKEN}`;
    const child = await createRoleForHost(host, {
      roleLabel,
      hostRoleLabel: 'Audit Host Only Host',
      eligibleSessionIds: [host.sessionId],
    });
    return { ...host, childId: child.id, childTitle: child.title, roleLabel };
  });
}

async function ensurePublishHostAll() {
  return once('task3PublishHostAll', async () => {
    const host = await createPublishedActivity({
      key: 'task3PublishHostAll',
      label: 'Publish Host All Drafts',
      maxParticipants: 20,
      publish: false,
    });
    const children = [];
    for (const suffix of ['A', 'B']) {
      const roleLabel = `Audit Publish Role ${suffix} ${RUN_TOKEN}`;
      const child = await createRoleForHost(host, {
        roleLabel,
        hostRoleLabel: 'Audit Publish Host',
        eligibleSessionIds: [host.sessionId],
      });
      children.push({ id: child.id, title: child.title, roleLabel });
    }
    return { ...host, children };
  });
}

async function ensureSessionRoleHost() {
  return once('task3SessionRoleHost', async () => {
    const now = Date.now();
    const start1 = now + 36 * 3600e3;
    const start2 = now + 60 * 3600e3;
    const host = await createPublishedActivity({
      key: 'task3SessionRoleHost',
      label: 'Session Role Host',
      maxParticipants: 20,
      startMs: start1,
      endMs: start1 + 2 * 3600e3,
      location: 'Audit Role Hall 1',
      extraSessions: [
        { startMs: start2, endMs: start2 + 2 * 3600e3, location: 'Audit Role Hall 2' },
      ],
    });
    const detail = await api.get(`/activities/${host.id}`, 'president');
    const sessions = detail.sessions || [];
    const sessionIds = sessions.map((s) => s.id);
    if (sessionIds.length < 2) throw new Error('Session role fixture did not create two sessions');
    const children = [];
    for (const suffix of ['A', 'B']) {
      const roleLabel = `Audit Session Role ${suffix} ${RUN_TOKEN}`;
      const child = await createRoleForHost(host, {
        roleLabel,
        hostRoleLabel: 'Audit Session Host',
        eligibleSessionIds: sessionIds,
      });
      await api.post(`/activities/${child.id}/publish?notify_students=false`, 'president', {});
      children.push({ id: child.id, title: child.title, roleLabel });
    }
    const refreshed = await api.get(`/activities/${host.id}`, 'president');
    return {
      ...host,
      sessionIds,
      session1Id: sessionIds[0],
      session2Id: sessionIds[1],
      hostRoleLabel: refreshed.role_label || 'Audit Session Host',
      children,
    };
  });
}

async function ensureSessionEligibilityStudentFixture() {
  return once('task3SessionEligibilityStudent', async () => {
    const now = Date.now();
    const start1 = now + 36 * 3600e3;
    const start2 = now + 60 * 3600e3;
    const host = await createPublishedActivity({
      key: 'task3SessionEligibilityStudent',
      label: 'Session Eligibility Student Host',
      maxParticipants: 20,
      startMs: start1,
      endMs: start1 + 2 * 3600e3,
      location: 'Eligibility Hall A',
      extraSessions: [
        { startMs: start2, endMs: start2 + 2 * 3600e3, location: 'Eligibility Hall B' },
      ],
    });
    const detail = await api.get(`/activities/${host.id}`, 'president');
    const sessions = detail.sessions || [];
    const sessionA = sessions.find((s) => s.location === 'Eligibility Hall A') || sessions[0];
    const sessionB = sessions.find((s) => s.location === 'Eligibility Hall B') || sessions[1];
    if (!sessionA || !sessionB) throw new Error('Eligibility fixture sessions missing');
    const roleLabel = `Audit Eligibility Role ${RUN_TOKEN}`;
    const child = await createRoleForHost(host, {
      roleLabel,
      hostRoleLabel: 'Eligibility Host Role',
      eligibleSessionIds: [sessionB.id],
    });
    await api.post(`/activities/${child.id}/publish?notify_students=false`, 'president', {});
    await register('student', child.id);
    return {
      ...host,
      childId: child.id,
      childTitle: child.title,
      roleLabel,
      sessionAId: sessionA.id,
      sessionBId: sessionB.id,
      sessionALocation: sessionA.location,
      sessionBLocation: sessionB.location,
    };
  });
}

async function ensureQuestionTypesActivity() {
  return once('task3QuestionTypes', () =>
    createPublishedActivity({
      key: 'task3QuestionTypes',
      label: 'Question Types Application Event',
      maxParticipants: 10,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'pitch',
            type: 'text',
            label: 'Short pitch',
            required: true,
            max_length: 30,
          },
          {
            id: 'track',
            type: 'single_choice',
            label: 'Primary track',
            required: true,
            options: ['Alpha', 'Beta'],
          },
          {
            id: 'interests',
            type: 'multiple_choice',
            label: 'Interests',
            required: false,
            options: ['Labs', 'Talks', 'Social'],
          },
          {
            id: 'hours',
            type: 'number',
            label: 'Weekly hours',
            required: false,
            min: 1,
            max: 10,
          },
        ],
      },
    }),
  );
}

async function ensureSessionValidationDraft() {
  return once('task3SessionValidationDraft', async () => {
    const now = Date.now();
    const tomorrow = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
    }).format(new Date(now + 24 * 3600e3));
    const closeMs = Date.parse(`${tomorrow}T18:00:00+08:00`);
    const created = await api.post('/activities', 'president', {
      org_id: 1,
      title: title('Session Validation Draft'),
      description: 'Synthetic draft used to exercise session form validation.',
      category: 'Technology',
      type: 'GENERAL',
      entry_mode: 'REGISTERED',
      registration_mode: 'INDIVIDUAL',
      has_waitlist: false,
      registration_open: iso(now - 3600e3),
      registration_close: iso(closeMs),
    });
    return {
      id: created.id,
      title: created.title,
      registrationOpen: created.registration_open,
      registrationClose: created.registration_close,
    };
  });
}

async function ensureUnscheduledDraft() {
  return once('task3UnscheduledDraft', async () => {
    const created = await api.post('/activities', 'president', {
      org_id: 1,
      title: title('Unscheduled Draft'),
      description: 'Synthetic draft without registration dates for session validation.',
      category: 'Technology',
      type: 'GENERAL',
      entry_mode: 'REGISTERED',
      registration_mode: 'INDIVIDUAL',
      has_waitlist: false,
    });
    return { id: created.id, title: created.title };
  });
}

async function ensureReviewApprovalNoteActivity() {
  return once('task3ReviewApprovalNote', async () => {
    const fx = await createPublishedActivity({
      key: 'task3ReviewApprovalNote',
      label: 'Review Approval Note Event',
      maxParticipants: 10,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'motivation',
            type: 'text',
            label: 'Why do you want to join?',
            required: true,
            max_length: 240,
          },
        ],
      },
    });
    const application = await api.post(`/activities/${fx.id}/register-application`, 'ganesh', {
      questionnaire_answers: { motivation: `Approval note target ${RUN_TOKEN}.` },
    });
    return { ...fx, application };
  });
}

async function ensureReviewRejectModalActivity() {
  return once('task3ReviewRejectModal', async () => {
    const fx = await createPublishedActivity({
      key: 'task3ReviewRejectModal',
      label: 'Review Reject Modal Event',
      maxParticipants: 10,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'motivation',
            type: 'text',
            label: 'Why do you want to join?',
            required: true,
            max_length: 240,
          },
        ],
      },
    });
    const application = await api.post(`/activities/${fx.id}/register-application`, 'parvati', {
      questionnaire_answers: { motivation: `Reject modal target ${RUN_TOKEN}.` },
    });
    return { ...fx, application };
  });
}

async function ensureRejectStateActivity() {
  return once('task3RejectState', async () => {
    const fx = await createPublishedActivity({
      key: 'task3RejectState',
      label: 'Rejected Application Event',
      maxParticipants: 10,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'motivation',
            type: 'text',
            label: 'Why do you want to join?',
            required: true,
            max_length: 240,
          },
        ],
      },
    });
    const application = await api.post(`/activities/${fx.id}/register-application`, 'student', {
      questionnaire_answers: { motivation: `Rejection state target ${RUN_TOKEN}.` },
    });
    return { ...fx, application };
  });
}

async function ensureRegistrationExportFilterActivity() {
  return once('task3RegistrationExportFilter', async () => {
    const fx = await createPublishedActivity({
      key: 'task3RegistrationExportFilter',
      label: 'Registration Export Filter Event',
      maxParticipants: 12,
      requiresApproval: true,
      reviewerEmails: ['202383000001@nuist.edu.cn'],
      questionnaireSchema: {
        questions: [
          {
            id: 'experience',
            type: 'single_choice',
            label: 'Experience level',
            required: true,
            options: ['Beginner', 'Advanced'],
          },
        ],
      },
    });
    const approve = async (account, answer) => {
      const application = await api.post(`/activities/${fx.id}/register-application`, account, {
        questionnaire_answers: { experience: answer },
      });
      await api.post(`/activities/${fx.id}/registrations/${application.id}/review`, 'president', {
        is_approved: true,
        review_note: `Approved ${account}`,
      });
      return application;
    };
    const ganesh = await approve('ganesh', 'Advanced');
    const lakshmi = await approve('lakshmi', 'Beginner');
    const parvati = await api.post(`/activities/${fx.id}/register-application`, 'parvati', {
      questionnaire_answers: { experience: 'Beginner' },
    });
    return {
      ...fx,
      ganeshRegistrationId: ganesh.id,
      lakshmiRegistrationId: lakshmi.id,
      parvatiRegistrationId: parvati.id,
    };
  });
}

async function ensureBlockCancelFixture() {
  return once('task3BlockCancel', async () => {
    await cleanupBlocksForStudents(['202383000019', '202383000021']);
    const reason = `Audit block cancel ${RUN_TOKEN}`;
    const batch = await createBlockBatch(['202383000019', '202383000021'], reason, {
      max_activities: 2,
    });
    return { batch, reason };
  });
}

// ---------- CSV helper for Special Check import ----------

function writeCsv(filename, lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campusly-audit-'));
  const file = path.join(dir, filename);
  fs.writeFileSync(file, lines.join('\n') + '\n', 'utf8');
  return file;
}

function writeXlsx(filename, rows, sheetName = 'Sheet1') {
  const XLSX = require('xlsx');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campusly-audit-'));
  const file = path.join(dir, filename);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
  XLSX.writeFile(workbook, file);
  return file;
}

// ---------- Second org fixture for org-team switch ----------

function createSecondOrgFixture() {
  return once('secondOrg', async () => {
    const { execFileSync } = require('child_process');
    const sql = `
      INSERT INTO organizations (name, description, created_by, is_active)
      SELECT '${`Audit Secondary Society ${RUN_TOKEN}`}', 'Synthetic secondary organization for audit', created_by, true
      FROM organizations WHERE name = 'Computer Engineering Student Society (CESS)'
      ON CONFLICT (name) DO UPDATE SET is_active = true
      RETURNING id;
    `;
    const out = execFileSync(
      'docker',
      [
        'exec',
        '-i',
        'campusly-demo-core-db-1',
        'psql',
        '-U',
        'chandra',
        '-d',
        'camps_db',
        '-tAc',
        sql,
      ],
      { encoding: 'utf8' },
    ).trim();
    const orgId = Number((out.match(/\d+/) || [])[0]);
    if (!Number.isFinite(orgId) || orgId <= 0) throw new Error(`Could not create secondary organization: ${out}`);
    // Assign Shiva as PRESIDENT of the synthetic secondary org so the Org Team switcher sees it.
    const presInternal = await api.internalStudentId('202383000001');
    const roleSql = `
      INSERT INTO organization_roles (student_id, org_id, assigned_by, role, is_acting, is_active)
      SELECT ${presInternal}, ${orgId}, NULL, 'PRESIDENT', false, true
      WHERE NOT EXISTS (
        SELECT 1 FROM organization_roles
        WHERE student_id = ${presInternal} AND org_id = ${orgId} AND role = 'PRESIDENT' AND is_active = true
      );
    `;
    execFileSync(
      'docker',
      [
        'exec',
        '-i',
        'campusly-demo-core-db-1',
        'psql',
        '-U',
        'chandra',
        '-d',
        'camps_db',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        roleSql,
      ],
      { encoding: 'utf8' },
    );
    return { orgId, name: `Audit Secondary Society ${RUN_TOKEN}` };
  });
}

module.exports = {
  RUN_TOKEN,
  once,
  iso,
  day,
  longBody,
  title,
  createPublishedActivity,
  register,
  ensureBootcamp,
  ensureInstantActivity,
  ensureApplicationActivity,
  ensurePriorityActivity,
  ensurePriorityPendingActivity,
  ensureWaitlistActivity,
  ensureWithdrawActivity,
  ensureTeamActivity,
  createTeam,
  ensureTeamManageActivity,
  ensureTeamWithdrawActivity,
  ensureBlockedActivity,
  unblockCurrentStudent,
  ensureWalkInActivity,
  ensureShareActivity,
  ensureOngoingActivity,
  ensureStampsActivity,
  ensureCompetitionActivity,
  ensureMultiRoleActivity,
  ensureReviewApplicationActivity,
  ensureRegistrationsFilterActivity,
  ensurePresidentTeamActivity,
  ensureBlockSourceActivity,
  ensureDraftActivity,
  ensureSettingsDraftActivity,
  ensureSessionControlsActivity,
  ensureLiveSessionActivity,
  ensureLinkChildDraft,
  ensureLinkHostActivity,
  createWindow,
  deleteWindow,
  assignVolunteer,
  removeVolunteer,
  startVolunteerShift,
  endVolunteerShift,
  openSpecialWindow,
  closeSpecialWindow,
  bulkMarkSpecial,
  createPost,
  createComment,
  createCollection,
  ensureWritingFeedPosts,
  ensureWritingInteractionPost,
  ensureWritingReportPost,
  ensureArjunWritingPost,
  ensureArjunDraft,
  ensureMembershipCollection,
  ensureRavanDraftPost,
  ensureChandraPublished,
  ensureReflectionSeed,
  writeCsv,
  createSecondOrgFixture,
  createBlockBatch,
  cleanupBlocksForStudents,
  ensureBlocksListFixture,
  cleanupBlocksListFixture,
  ensureUnblockOneBlock,
  ensureBatchUnblockFixtures,
  ensureOrgMemberPresent,
  removeOrgMemberIfPresent,
  ensureActingPresidentFixture,
  ensureDelegatedMemberFixture,
  ensurePlainOrgMember,
  ensureNotOrgMember,
  ensureMemberInviteFixture,
  ensureInvitedReviewerActivity,
  ensureDelegatedPendingActivity,
  ensureRoleConflictActivity,
  createTeamActivityFixture,
  getTeamForAdmin,
  teamAdminAction,
  getTeamEventsForAdmin,
  ensureTeamWaitlistActivity,
  ensureTeamWaitlistFullActivity,
  ensureTeamPromotionActivity,
  ensureTeamMemberLeaveActivity,
  ensureTeamGraceRepairActivity,
  ensureTeamManagerAddActivity,
  ensureTeamManagerRemoveActivity,
  ensureTeamManagerUnderMinimumActivity,
  ensureTeamManagerReplaceLeaderActivity,
  ensureTeamManagerConfirmWaitingActivity,
  ensureTeamManagerReinstateActivity,
  ensureTeamManagerReasonActivity,
  ensureSpecialRotationActivity,
  ensureSpecialRecognitionActivity,
  ensureSpecialRetryActivity,
  ensureSpecialScannerActivity,
  ensureSpecialImportActivity,
  ensureSpecialWindowActivity,
  ensureAttendanceNotRegisteredActivity,
  ensureAttendanceRoleRestrictionActivity,
  ensureAttendanceWalkInActivity,
  deleteAllSessionWindows,
  writeXlsx,
  waitForActivityRegistration,
  addSessionToActivity: addSession,
  ensureUnlinkRoleHost,
  ensureUnlinkRoleCleanupHost,
  ensurePublishHostOnly,
  ensurePublishHostAll,
  ensureSessionRoleHost,
  ensureSessionEligibilityStudentFixture,
  ensureQuestionTypesActivity,
  ensureSessionValidationDraft,
  ensureUnscheduledDraft,
  ensureReviewApprovalNoteActivity,
  ensureReviewRejectModalActivity,
  ensureRejectStateActivity,
  ensureRegistrationExportFilterActivity,
  ensureBlockCancelFixture,
};
