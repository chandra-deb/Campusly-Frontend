// Throwaway parity proof for Task 1 (deleted in Task 7, not shipped).
// Oracle: node:crypto reference. Subject: compiled output of
// src/app/core/crypto/hmac.ts (dependency-free, compiled with tsc to
// .superpowers/sdd/2026-10-07-volunteer-qr-display/task1/hmac.js).
import { createHmac } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

function oracleToken(secret, studentId, windowId, interval) {
    const payload = `${studentId}:${windowId}:${interval}`;
    return createHmac('sha256', secret).update(payload, 'utf8').digest('hex').slice(0, 16);
}

const compiled = path.resolve(
    import.meta.dirname,
    '../.superpowers/sdd/2026-10-07-volunteer-qr-display/task1/hmac.js',
);
const subject = await import(pathToFileURL(compiled).href);

let failures = 0;
function check(name, actual, expected) {
    const ok = actual === expected;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${actual}, want ${expected}`);
    if (!ok) failures += 1;
}

// V1: fixed vector
check(
    'V1 fixed vector',
    await subject.volunteerToken('test-secret', 101, 456, 100000),
    oracleToken('test-secret', 101, 456, 100000),
);
// V2: interval boundary — adjacent intervals must differ
const a = await subject.volunteerToken('test-secret', 101, 456, 200001);
const b = await subject.volunteerToken('test-secret', 101, 456, 200002);
check('V2a interval N matches oracle', a, oracleToken('test-secret', 101, 456, 200001));
check('V2b interval N+1 differs', a !== b, true);
// V3: id sensitivity — student_id vs a wrong id (e.g. assignment_id) must differ
const c = await subject.volunteerToken('test-secret', 999, 456, 100000);
check('V3 studentId sensitivity', c !== oracleToken('test-secret', 101, 456, 100000), true);
check('V3 wrong-id matches its own oracle', c, oracleToken('test-secret', 999, 456, 100000));
// Clock math
check('currentInterval(12)===2', subject.currentInterval(12), 2);
check('currentInterval(10)===2', subject.currentInterval(10), 2);
check('ROTATION_INTERVAL_SECONDS===5', subject.ROTATION_INTERVAL_SECONDS, 5);

if (failures > 0) {
    console.error(`${failures} parity check(s) FAILED`);
    process.exit(1);
}
console.log('All parity checks passed (WebCrypto path).');

// --- Pure-JS fallback path: hide SubtleCrypto, re-run core vectors ---
const cryptoDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
try {
    check(
        'F1 fixed vector (pure-JS)',
        await subject.volunteerToken('test-secret', 101, 456, 100000),
        oracleToken('test-secret', 101, 456, 100000),
    );
    check(
        'F2 wrong-id (pure-JS)',
        await subject.volunteerToken('test-secret', 999, 456, 100000),
        oracleToken('test-secret', 999, 456, 100000),
    );
    // long key (>64 bytes) exercises the key-hashing branch of HMAC
    const longKey = `k-${'x'.repeat(100)}`;
    check(
        'F3 long key (pure-JS)',
        await subject.volunteerToken(longKey, 101, 456, 100000),
        oracleToken(longKey, 101, 456, 100000),
    );
} finally {
    if (cryptoDesc) Object.defineProperty(globalThis, 'crypto', cryptoDesc);
}

if (failures > 0) {
    console.error(`${failures} parity check(s) FAILED`);
    process.exit(1);
}
console.log('All parity checks passed (pure-JS fallback path).');
