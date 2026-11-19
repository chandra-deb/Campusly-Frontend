import test from 'node:test';
import assert from 'node:assert/strict';
import { routeTpnsMessage } from './tpns-navigation.ts';

test('a click on an activity routes to the activity detail', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'click', payload: { type: 'activity', id: 42 } }, (u) => urls.push(u));
  assert.deepEqual(urls, ['/modules/student/pages/activity-detail?id=42']);
});

test('a click on attendance routes to the confirmation page', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'click', payload: { type: 'attendance' } }, (u) => urls.push(u));
  assert.deepEqual(urls, ['/modules/student/pages/attendance-confirmation']);
});

test('an unknown or missing payload routes home', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'click', payload: { type: 'general' } }, (u) => urls.push(u));
  routeTpnsMessage({ kind: 'click', payload: null }, (u) => urls.push(u));
  assert.deepEqual(urls, ['/modules/student/pages/home', '/modules/student/pages/home']);
});

test('a receive event does not navigate', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'receive', payload: { type: 'activity', id: 42 } }, (u) => urls.push(u));
  assert.deepEqual(urls, []);
});

test('routeTpnsMessage never navigates to an external url', () => {
  const urls = [];
  routeTpnsMessage({ kind: 'click', payload: { type: 'general', url: 'https://evil.test/x' } }, (u) => urls.push(u));
  assert.deepEqual(urls, ['/modules/student/pages/home']);
});
