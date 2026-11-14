import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, compileScript } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as Vue from 'vue';

function setup({ hydrated = true, hydration } = {}) {
    const calls = [], loads = [], redirects = [];
    const auth = {
        login: async (...args) => { calls.push(args); },
        hydrateSessionFromServer: async () => hydration ? hydration : hydrated,
    };
    const modules = {
        vue: Vue,
        '@dcloudio/uni-app': { onLoad: fn => loads.push(fn) },
        '@/app/store/auth.store': { useAuthStore: () => auth },
        '../components/auth-shell.vue': { default: {} },
        '@/app/routes/app-routes': {
            APP_ROUTES: { STUDENT_ACTIVITY_LIST: 'activities' },
            isValidInternalRoute: value => value.startsWith('/') && !value.startsWith('//'),
            toPageUrl: value => '/' + value,
        },
        '@/app/core/services/pending-verification.service': { getPendingVerificationStatus: () => ({}) },
        '@/app/core/services/pending-password-reset.service': { getPendingPasswordResetStatus: () => ({}) },
    };
    const { descriptor } = parse(readFileSync(new URL('./login.vue', import.meta.url), 'utf8'));
    const source = compileScript(descriptor, { id: 'login-integration' }).content;
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
    const exports = {};
    new Function('require', 'exports', 'uni', outputText)(name => {
        assert.ok(name in modules, name); return modules[name];
    }, exports, { redirectTo: args => redirects.push(args) });
    const page = exports.default.setup({}, { expose() {} });
    return { page, calls, loads, redirects };
}

test('student ID shortcut preserves university email and hydrates role before deep-link return', async () => {
    let resolve;
    const hydration = new Promise(yes => { resolve = yes; });
    const h = setup({ hydration });
    h.loads[0]({ returnUrl: encodeURIComponent('/modules/writing/pages/feed') });
    h.page.studentId.value = ' 2026001 ';
    h.page.password.value = 'test-only';
    const pending = h.page.submitLogin();
    await Promise.resolve();
    assert.deepEqual(h.calls, [['2026001@nuist.edu.cn', 'test-only']]);
    assert.equal(h.redirects.length, 0);
    resolve(true); await pending;
    assert.equal(h.redirects[0].url, '/modules/writing/pages/feed');
});

test('account email can use normal login without being rewritten as a roll number', async () => {
    const h = setup();
    h.loads[0]({ returnUrl: encodeURIComponent('/modules/writing/pages/feed') });
    h.page.studentId.value = 'student@nuist.edu.cn';
    h.page.password.value = 'test-only';
    await h.page.submitLogin();
    assert.equal(h.calls[0][0], 'student@nuist.edu.cn');
    assert.equal(h.redirects[0].url, '/modules/writing/pages/feed');
});

test('invalid account input and failed server hydration never enter a privileged page', async () => {
    const h = setup({ hydrated: false });
    h.page.studentId.value = 'not an account';
    await h.page.submitLogin();
    assert.equal(h.calls.length, 0);
    h.page.studentId.value = 'admin@nuist.edu.cn';
    await h.page.submitLogin();
    assert.equal(h.redirects.length, 0);
    assert.match(h.page.errorMessage.value, /sign in again/);
});
