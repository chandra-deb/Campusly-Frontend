import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

function fixture() {
  const sessionHydrationError = ref(null);
  let retries = 0;
  const h = pageHarness('src/modules/shared/components/session-retry-banner.vue', {
    '@/app/store/auth.store': {
      useAuthStore: () => ({
        sessionHydrationError,
        retrySessionHydration: async () => {
          retries++;
          sessionHydrationError.value = null;
        },
      }),
    },
  });
  return { h, sessionHydrationError, retries: () => retries };
}

test('the retry banner is hidden until hydration fails, then offers a retry', async () => {
  const { h, sessionHydrationError, retries } = fixture();
  assert.ok(!(await h.html()).includes('Check your connection'));

  sessionHydrationError.value = 'network';
  await flush();
  assert.match(await h.html(), /Check your connection/);
  assert.match(await h.html(), /Retry/);

  await h.state.retry();
  await flush();
  assert.equal(retries(), 1);
  assert.ok(!(await h.html()).includes('Check your connection'));
});
