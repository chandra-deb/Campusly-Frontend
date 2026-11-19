import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// `import.meta.env` is rewritten to an injectable `__meta` so the constants
// module can be evaluated under Node.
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

let fetchCalls;
let fetchImpl;
let sessionToken;

function loadApi() {
    let source = '';
    try { source = readFileSync(new URL('./speech.api.ts', import.meta.url), 'utf8'); } catch { /* missing on RED */ }
    const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'fetch', compiled)((specifier) => {
        if (specifier === '@/app/core/constants/api.constants') return constants;
        if (specifier === '@/app/core/services/token.service') return { getAccessToken: () => sessionToken };
        throw new Error(`Unexpected dependency: ${specifier}`);
    }, module, module.exports, (...args) => fetchImpl(...args));
    return module.exports;
}

test.beforeEach(() => {
    fetchCalls = [];
    sessionToken = 'session-token-123';
    fetchImpl = async (...args) => {
        fetchCalls.push(args);
        return {
            ok: true,
            status: 200,
            json: async () => ({ transcript: '  hello from the backend  ' }),
        };
    };
});

test('STT config points at the backend transcribe endpoint and holds no provider key', () => {
    assert.equal(constants.SPEECH_STT_CONFIG?.ENDPOINT, 'http://localhost:8000/api/ai/transcribe');
    assert.equal(constants.GROQ_STT_CONFIG, undefined, 'no provider key in client config');
});

test('transcribeAudio uploads the audio with the session token and returns transcript', async () => {
    const api = loadApi();
    assert.equal(typeof api.transcribeAudio, 'function');

    const text = await api.transcribeAudio(new Blob(['audio'], { type: 'audio/webm' }));

    assert.equal(text, 'hello from the backend');
    assert.equal(fetchCalls.length, 1);
    const [url, init] = fetchCalls[0];
    assert.equal(url, constants.SPEECH_STT_CONFIG.ENDPOINT);
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, 'Bearer session-token-123');
    assert.ok(!JSON.stringify(init.headers).includes('gsk_'), 'no provider key from the browser');
    assert.ok(init.body.get('file') instanceof Blob);
    assert.equal(init.body.get('model'), null, 'backend pins the model; client must not send it');
    assert.equal(init.body.get('response_format'), null, 'backend forces the format; client must not send it');
});

test('transcribeAudio forwards optional language and prompt only', async () => {
    const api = loadApi();
    await api.transcribeAudio(new Blob(['a']), { language: 'en', prompt: 'Campusly' });

    const [, init] = fetchCalls[0];
    assert.equal(init.body.get('language'), 'en');
    assert.equal(init.body.get('prompt'), 'Campusly');
});

test('transcribeAudio omits the auth header when there is no session', async () => {
    sessionToken = '';
    const api = loadApi();
    await api.transcribeAudio(new Blob(['a']));
    const [, init] = fetchCalls[0];
    assert.equal(init.headers.Authorization, undefined);
});

test('transcribeAudio reads the message from a JSON error envelope', async () => {
    fetchImpl = async () => ({
        ok: false,
        status: 400,
        json: async () => ({ error: 'Validation Error', message: 'Audio file is missing or empty' }),
    });
    const api = loadApi();

    await assert.rejects(() => api.transcribeAudio(new Blob(['a'])), (error) => {
        assert.equal(error.name, 'TranscriptionError');
        assert.equal(error.statusCode, 400);
        assert.equal(error.detail, 'Audio file is missing or empty');
        return true;
    });
});

test('transcribeAudio falls back to detail for framework auth errors', async () => {
    fetchImpl = async () => ({
        ok: false,
        status: 403,
        json: async () => ({ detail: 'Not authenticated' }),
    });
    const api = loadApi();

    await assert.rejects(() => api.transcribeAudio(new Blob(['a'])), (error) => {
        assert.equal(error.statusCode, 403);
        assert.equal(error.detail, 'Not authenticated');
        return true;
    });
});

test('transcribeAudio wraps network failures with the underlying error message', async () => {
    fetchImpl = async () => { throw new Error('Failed to fetch'); };
    const api = loadApi();

    await assert.rejects(() => api.transcribeAudio(new Blob(['a'])), (error) => {
        assert.equal(error.name, 'TranscriptionError');
        assert.equal(error.statusCode, 0);
        assert.match(error.detail, /Failed to fetch/);
        return true;
    });
});
