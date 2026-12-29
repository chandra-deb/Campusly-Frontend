'use strict';
const { defineCase } = require('../../lib/define-case');
const H = require('../../lib/helpers');
const U = require('../../lib/ui');
const F = require('../../lib/fixtures');

module.exports = defineCase({
  id: 'student.view-participants',
  title: 'Student views the participant list for an activity',
  role: 'student',
  route: 'modules/student/pages/activity-participants',
  tags: ['ui', 'student', 'activities', 'participants'],
  order: 33,
  dependsOn: [],
  description: 'Participants page shows title, capacity summary, search, All/Registered/Waitlist/Pending tabs and participant rows.',
  run: async ({ page, expect, step }) => {
    const fx = await F.ensurePriorityPendingActivity();
    await step('Open Participants for a priority activity with pending applicants', async () => {
      await H.nav(page, `modules/student/pages/activity-participants?activityId=${fx.id}`, 2300);
      await U.waitBody(page, 'Participants', 12000);
      await U.waitBody(page, fx.title, 10000);
      const body = await U.bodyText(page);
      expect(body).toContain('Capacity');
      expect(body).toContain('0 registered / 2');
      expect(body).toContain('Waitlist: 0');
      expect(body).toContain('Spots left: 2');
      expect(body).toContain('All');
      expect(body).toContain('Registered');
      expect(body).toContain('Waitlist');
      expect(body).toContain('Pending');
      expect(body).toContain('Ganesh');
      expect(body).toContain('Lakshmi');
      expect(body.toLowerCase()).toContain('pending allocation');
    });
  },
});
