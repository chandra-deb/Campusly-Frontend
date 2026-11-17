import test from 'node:test';
import assert from 'node:assert/strict';
import { deferred, flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';
const path = 'src/modules/president/pages/president-special-checks.vue';
const window = (open, count) => ({ id: 1, isOpen: open, totalMarked: count });
function fixture(api) {
    const h = pageHarness(path, { '@/app/data/api/special-checks.api': api });
    h.state.activityId.value = 789;
    return h;
}
for (const oldFails of [false, true]) {
    test(`I5 president ignores superseded ${oldFails ? 'error' : 'snapshot'} after close refresh`, async () => {
        const old = deferred(); let calls = 0;
        const h = fixture({
            getSpecialCheckWindow: () => ++calls === 1 ? old.promise : Promise.resolve(window(false, 9)),
            getSpecialChecks: async () => ({ checks: calls === 1 ? ['old'] : ['new'] }),
            closeSpecialCheckWindow: async () => {},
        });
        const earlier = h.state.loadAll();
        await h.state.confirmClose();
        if (oldFails) old.reject(new Error('old offline')); else old.resolve(window(true, 1));
        await earlier;
        assert.equal(calls, 2, 'mutation refresh must actually run');
        assert.equal(h.state.specialCheckWindow.value.isOpen, false);
        assert.equal(h.state.specialCheckWindow.value.totalMarked, 9);
        assert.deepEqual(h.state.checks.value.checks, ['new']);
        assert.equal(h.state.errorMessage.value, '');
    });
}
test('I5 president ignores old-first completion while newer refresh is pending', async () => {
    const old = deferred(), fresh = deferred(); let calls = 0;
    const h = fixture({
        getSpecialCheckWindow: () => ++calls === 1 ? old.promise : fresh.promise,
        getSpecialChecks: async () => ({ checks: [] }),
        openSpecialCheckWindow: async () => {},
    });
    const first = h.state.loadAll(), action = h.state.openWindow(); await flush();
    old.reject(new Error('old error')); await first;
    assert.equal(h.state.errorMessage.value, '');
    assert.equal(h.state.isLoading.value, true);
    fresh.resolve(window(true, 4)); await action;
    assert.equal(h.state.totalMarked.value, 4);
});
