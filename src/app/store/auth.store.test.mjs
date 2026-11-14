import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

function loadStore(meRequest, resetWritingState = () => {}) {
    const tokens = { accessToken: 'test', refreshToken: 'test' };
    const api = { meRequest, loginRequest: async () => ({ access_token: 'new', refresh_token: 'new' }) };
    const modules = {
        vue,
        '@/modules/writing/utils/memory': { resetWritingState },
        '@/app/core/services/token.service': {
            getTokens: () => tokens,
            hydrateTokensFromStorage: () => tokens,
            clearTokens: () => {},
            saveTokens: () => {},
        },
        '@/app/core/services/pending-verification.service': {
            clearPendingVerification: () => {},
            getPendingVerificationStatus: () => ({ hasRecord: false }),
        },
        '@/app/data/api/auth.api': api,
    };
    const source = readFileSync(new URL('./auth.store.ts', import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
    const exports = {};
    vm.runInNewContext(outputText, { exports, require: (name) => {
        assert.ok(name in modules, `Unexpected dependency ${name}`);
        return modules[name];
    } });
    return exports.useAuthStore();
}

test('concurrent page hydration waits for bootstrap role lookup', async () => {
    const request = deferred();
    let calls = 0;
    const store = loadStore(() => { calls += 1; return request.promise; });
    const bootstrap = store.hydrateSessionFromServer();
    const guard = store.hydrateSessionFromServer();
    assert.equal(calls, 1);
    assert.equal(store.user.value, null);
    request.resolve({ user_type: 'ADMIN', name: 'Admin' });
    assert.equal(await bootstrap, true);
    assert.equal(await guard, true);
    assert.equal(store.user.value.user_type, 'ADMIN');
    assert.equal(store.isHydratingSession.value, false);
});

test('late role hydration cannot repopulate a logged-out account', async () => {
    const request = deferred();
    const store = loadStore(() => request.promise);
    const pending = store.hydrateSessionFromServer();
    store.logout();
    request.resolve({ user_type: 'ADMIN' });
    assert.equal(await pending, false);
    assert.equal(store.user.value, null);
    assert.equal(store.isAuthenticated.value, false);
});

test('old-account hydration failures cannot log out a newly signed-in account', async () => {
    const request = deferred();
    const store = loadStore(() => request.promise);
    const pending = store.hydrateSessionFromServer();
    await store.login('student@example.test', 'test');
    request.reject(new Error('expired old account'));
    assert.equal(await pending, false);
    assert.equal(store.isAuthenticated.value, true);
});

test('login and logout synchronously clear writing memory before continuing', async () => {
    let resets = 0;
    const store = loadStore(async () => ({ user_type: 'STUDENT' }), () => { resets += 1; });
    const pending = store.login('next@example.test', 'test');
    assert.equal(resets, 1);
    await pending;
    store.logout();
    assert.equal(resets, 2);
});
