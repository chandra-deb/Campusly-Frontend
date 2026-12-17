import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

const actingPresident = {
  student_id: 42,
  university_id: 'STU-42',
  name: 'Alice Zhang',
  assigned_by_user_id: 'user-9',
  assigned_at: '2026-12-16T08:30:00Z',
};
const actingList = { org_id: 5, acting_presidents: [actingPresident] };

function loadApi() {
  const requests = [];
  const responses = [];
  const h = harness({
    '@/app/data/api/http.client': {
      request: async (options) => {
        requests.push(options);
        return responses.shift();
      },
    },
  });
  return { api: h.load('app/data/api/president.api.ts'), requests, responses };
}

test('acting-president API calls use the organization endpoint and exact methods/body', async () => {
  const { api, requests, responses } = loadApi();

  responses.push(actingList);
  const current = await api.getActingPresident(5);
  assert.deepEqual(requests.at(-1), {
    url: '/organizations/5/acting-president',
    method: 'GET',
    data: undefined,
  });
  assert.deepEqual(current, actingList);

  responses.push(actingList);
  await api.assignActingPresident(5, 42);
  assert.deepEqual(requests.at(-1), {
    url: '/organizations/5/acting-president',
    method: 'PUT',
    data: { student_id: 42 },
  });

  responses.push({ org_id: 5, acting_presidents: [] });
  const removed = await api.unassignActingPresident(5, 42);
  assert.deepEqual(requests.at(-1), {
    url: '/organizations/5/acting-president/42',
    method: 'DELETE',
    data: undefined,
  });
  assert.deepEqual(removed, { org_id: 5, acting_presidents: [] });

  responses.push({ org_id: 5, acting_presidents: [] });
  const revoked = await api.revokeActingPresident(5);
  assert.deepEqual(requests.at(-1), {
    url: '/organizations/5/acting-president',
    method: 'DELETE',
    data: undefined,
  });
  assert.deepEqual(revoked, { org_id: 5, acting_presidents: [] });
});
