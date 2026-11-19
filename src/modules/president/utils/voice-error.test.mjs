import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function loadUtil() {
    let source = '';
    try { source = readFileSync(new URL('./voice-error.ts', import.meta.url), 'utf8'); } catch { /* missing on RED */ }
    const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', compiled)(() => {
        throw new Error('Unexpected dependency in voice-error');
    }, module, module.exports);
    return module.exports;
}

test('formats a Groq failure with status, detail, and the recorded audio info', () => {
    const format = loadUtil().formatVoiceError;
    assert.equal(typeof format, 'function');

    const error = Object.assign(new Error('Groq rejected the audio (HTTP 401)'), {
        name: 'TranscriptionError',
        statusCode: 401,
        detail: 'Invalid API key',
    });
    const text = format(error, { size: 0, type: 'audio/webm' });

    assert.match(text, /TranscriptionError: Groq rejected the audio \(HTTP 401\)/);
    assert.match(text, /HTTP 401/);
    assert.match(text, /Server: Invalid API key/);
    assert.match(text, /audio: 0 bytes, audio\/webm/);
});

test('adds an actionable hint for an unauthorized response', () => {
    const format = loadUtil().formatVoiceError;
    const error = Object.assign(new Error('failed'), { statusCode: 401, detail: 'unauthorized' });
    assert.match(format(error, null), /sign in/i);
});

test('adds a hint when the transcription service itself fails', () => {
    const format = loadUtil().formatVoiceError;
    const error = Object.assign(new Error('failed'), { statusCode: 502, detail: 'bad gateway' });
    assert.match(format(error, null), /temporarily unavailable/i);
});

test('adds hints for oversized recordings, rate limits, and forbidden sessions', () => {
    const format = loadUtil().formatVoiceError;
    const withStatus = (statusCode) => Object.assign(new Error('failed'), { statusCode });
    assert.match(format(withStatus(413), null), /too long/i);
    assert.match(format(withStatus(429), null), /rate limited/i);
    assert.match(format(withStatus(403), null), /sign in/i);
});

test('handles plain errors and missing audio without throwing', () => {
    const format = loadUtil().formatVoiceError;
    const text = format(new Error('Failed to fetch'), null);
    assert.match(text, /Error: Failed to fetch/);
    assert.match(text, /audio: 0 bytes, unknown type/);
});
