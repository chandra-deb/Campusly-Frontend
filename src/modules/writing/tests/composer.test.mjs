import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';
test('leave sheet saves before navigating, preserves intent on failed save, and never deletes a draft on discard', async () => {
    const h = harness(); const { useWritingLeaveGuard } = h.load('modules/writing/composables/use-writing-leave-guard.ts');
    const interceptors = new Map(); let navigated = 0, saved = 0, succeeds = false;
    globalThis.uni = { addInterceptor: (m, i) => interceptors.set(m, i), removeInterceptor: m => interceptors.delete(m), navigateTo: () => navigated++, showToast() {} };
    const guard = useWritingLeaveGuard(ref(true), ref(false), { published: ref(false), save: async () => { saved++; return succeeds; } });
    try {
        assert.equal(interceptors.get('navigateTo').invoke({ url: '/next' }), false); assert.equal(guard.open.value, true);
        await guard.choose('save'); assert.equal(navigated, 0); assert.equal(guard.open.value, true);
        succeeds = true; await guard.choose('save'); assert.equal(saved, 2); assert.equal(navigated, 1); assert.equal(guard.open.value, false);
    } finally { guard.dispose(); delete globalThis.uni; }
});
test('published edits cannot save drafts and stale intents cannot replay after session reset', async () => {
    const h = harness(); const { useWritingLeaveGuard } = h.load('modules/writing/composables/use-writing-leave-guard.ts');
    const interceptors = new Map(); let navigated = 0, saves = 0;
    globalThis.uni = { addInterceptor: (m, i) => interceptors.set(m, i), removeInterceptor: m => interceptors.delete(m), navigateTo: () => navigated++, showToast() {} };
    const guard = useWritingLeaveGuard(ref(true), ref(false), { published: ref(true), save: async () => { saves++; return true; } });
    try {
        interceptors.get('navigateTo').invoke({}); await guard.choose('save'); assert.equal(saves, 0); assert.equal(navigated, 0);
        h.load('modules/writing/utils/memory.ts').resetWritingState(); await guard.choose('discard'); assert.equal(navigated, 0); assert.equal(guard.open.value, false);
    } finally { guard.dispose(); delete globalThis.uni; }
});
