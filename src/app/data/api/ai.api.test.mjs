import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// --- Load the real constants through the same transpile/inject harness ---
// `import.meta.env` is rewritten to an injectable `__meta` so the module can be
// evaluated under Node (Vite would normally supply `import.meta`).
const compiledConstants = ts.transpileModule(
    readFileSync(new URL('../../core/constants/api.constants.ts', import.meta.url), 'utf8').replaceAll('import.meta', '__meta'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const constantsModule = { exports: {} };
new Function('require', 'module', 'exports', '__meta', compiledConstants)(
    () => { throw new Error('Unexpected dependency in api.constants'); },
    constantsModule,
    constantsModule.exports,
    { env: {} },
);
const constants = constantsModule.exports;

// --- Injected HTTP transport stub ---
let response;
let requestFailure;
const requests = [];
const http = {
    async request(args) {
        requests.push(args);
        if (requestFailure) throw requestFailure;
        return response;
    },
};

function loadApi() {
    // Before the module exists, load an empty one so assertions fail on the
    // missing function rather than throwing a missing-file error.
    let source = '';
    try { source = readFileSync(new URL('./ai.api.ts', import.meta.url), 'utf8'); } catch { /* missing on RED */ }
    const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', compiled)((specifier) => {
        if (specifier === '@/app/data/api/http.client') return http;
        if (specifier === '@/app/core/constants/api.constants') return constants;
        throw new Error(`Unexpected dependency: ${specifier}`);
    }, module, module.exports);
    return module.exports;
}

test.beforeEach(() => {
    requests.length = 0;
    requestFailure = null;
    response = undefined;
});

test('AI_ENDPOINTS.CHAT builds the org-scoped chat URL', () => {
    assert.equal(constants.AI_ENDPOINTS?.CHAT?.(42), '/ai/chat?org_id=42');
});

test('chatWithAssistant posts text and full history to the org-scoped chat endpoint', async () => {
    const api = loadApi();
    assert.equal(typeof api.chatWithAssistant, 'function');

    response = { response: 'You have 3 activities.', request_id: 'req-1' };
    const history = [
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi, how can I help?' },
    ];

    const result = await api.chatWithAssistant(42, 'List my activities', history);

    assert.deepEqual(result, response);
    assert.deepEqual(requests, [{
        url: '/ai/chat?org_id=42',
        method: 'POST',
        data: { text: 'List my activities', history },
    }]);
});

test('chatWithAssistant propagates transport failures', async () => {
    const api = loadApi();
    requestFailure = new Error('network down');

    await assert.rejects(() => api.chatWithAssistant(42, 'hi', []), /network down/);
});
