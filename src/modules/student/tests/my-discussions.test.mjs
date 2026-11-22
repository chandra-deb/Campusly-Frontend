import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { APP_ROUTES, isProtectedRoute, toPageUrl } from '../../../app/routes/app-routes.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const root = new URL('../../../', import.meta.url);

const TABBAR_PAGES = [
  '../pages/home.vue',
  '../pages/activity-browse.vue',
  '../pages/progress-list.vue',
  '../pages/me.vue',
  '../../president/pages/president-activity-list.vue',
];

test('My Discussions is a registered, protected route with a real page', () => {
  const route = APP_ROUTES.STUDENT_MY_DISCUSSIONS;
  assert.equal(route, 'modules/student/pages/my-discussions');
  assert.equal(isProtectedRoute(route), true);
  assert.equal(isProtectedRoute(`/${route}?tab=5`), true);

  const pages = JSON.parse(readFileSync(new URL('pages.json', root), 'utf8')).pages;
  assert.equal(pages.filter((page) => page.path === route).length, 1);
  assert.equal(existsSync(new URL(`${route}.vue`, root)), true);
});

test('every tab bar places Discussions second with a distinct id and routes id 5 to the page', () => {
  for (const path of TABBAR_PAGES) {
    const source = read(path);
    const tabbar = source.match(/<up-tabbar\b[\s\S]*?<\/up-tabbar>/)?.[0] ?? '';
    const items = [...tabbar.matchAll(/<up-tabbar-item\b[^>]*>/g)].map((match) => match[0]);
    assert.ok(items.length >= 5, `missing tab bar items in ${path}`);
    assert.match(items[1], /text="Discussions"/, `Discussions must be second in ${path}`);
    assert.match(items[1], /:name="5"/, `Discussions must use id 5 in ${path}`);
    assert.match(source, /STUDENT_MY_DISCUSSIONS/, `${path} must handle the Discussions tab`);
    assert.match(
      source,
      /(?:n|tabIndex)\s*===\s*['"]?5['"]?|['"]5['"]\s*:\s*APP_ROUTES\.STUDENT_MY_DISCUSSIONS/,
      `${path} must map tab id 5`,
    );
  }
});

test('My Discussions page renders the mocked joined list and opens the existing room', () => {
  const source = read('../pages/my-discussions.vue');
  assert.match(source, /joinedDiscussions/);
  assert.match(source, /Campus Clean-Up Drive/);
  assert.match(source, /Inter-College Debate Finals/);
  assert.match(source, /Intro to Photography/);
  assert.match(source, /v-for="discussion in joinedDiscussions"/);
  assert.match(source, /No discussions yet/);
  assert.match(source, /APP_ROUTES\.DISCUSSION_ROOM/);
  assert.match(source, /uni\.navigateTo\(\{/);
  assert.match(source, /activityId=\$\{discussion\.activityId\}/);
  assert.match(source, /:value="5"/);
  assert.match(source, /Preview layout/);
});

test('mock previews are public-only and never expose private organizer messages', () => {
  const source = read('../pages/my-discussions.vue');
  const mockData = source.match(/const joinedDiscussions = ref<[^>]+>\(\[([\s\S]*?)\n\]\);/)?.[1] ?? '';
  assert.ok(mockData, 'mock discussion data must be present');
  assert.doesNotMatch(mockData, /private/i);
  assert.match(source, /requesting student is allowed to see/);
});

test('opening a discussion builds a valid internal room URL', () => {
  const url = `${toPageUrl(APP_ROUTES.DISCUSSION_ROOM)}?activityId=1042&roomId=${encodeURIComponent('room-1')}`;
  assert.equal(url, '/pages/discussion/room?activityId=1042&roomId=room-1');
});
