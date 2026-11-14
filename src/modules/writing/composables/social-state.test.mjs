import test from 'node:test';
import assert from 'node:assert/strict';
import { ref, effectScope } from 'vue';
import { harness } from '../../student/tests/social-harness.mjs';
test('list likes serialize and reconcile server counts while failures retain authoritative values', async () => {
    const { load } = harness({ '@/app/data/api/writing': {} });
    const { usePostActions } = load('modules/writing/composables/use-post-actions.ts');
    let resolve, calls = 0;
    const state = usePostActions({ likePost: () => { calls++; return new Promise(r => { resolve = r; }); }, unlikePost: async () => { throw Error('offline'); } });
    const post = { id: 1, viewer: { has_liked: false }, like_count: 0 };
    const pending = state.toggleLike(post); assert.equal(await state.toggleLike(post), false); assert.equal(calls, 1);
    resolve({ has_liked: true, like_count: 6 }); await pending; assert.equal(post.like_count, 6);
    assert.equal(await state.toggleLike(post), false); assert.equal(post.like_count, 6); assert.ok(state.errors.value[1]); state.dispose();
});
test('writing access distinguishes disabled, config failure and student eligibility', async () => {
    const user = ref({ user_type: 'STUDENT' });
    const h = harness({ '@/app/data/api/writing': {}, '@/app/store/auth.store': { useAuthStore: () => ({ user }) } });
    const { useWritingAccess } = h.load('modules/writing/composables/use-writing-access.ts');
    const scope = effectScope(); let fail = false;
    const access = scope.run(() => useWritingAccess({ getWritingConfig: async () => { if (fail) throw Error('offline'); return { enabled: false }; } }));
    await access.load(); assert.equal(access.enabled.value, false); assert.equal(access.error.value, ''); assert.equal(access.canCompose.value, false);
    fail = true; await access.load(); assert.ok(access.error.value); assert.equal(access.canCompose.value, false); scope.stop();
});
