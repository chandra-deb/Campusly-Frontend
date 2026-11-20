import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as mappers from '../models/special-check.models.ts';

// --- Injected HTTP transport stub ---
let response;
let requestFailure;
const requests = [];
class ApiError extends Error {
    constructor(message, statusCode, data) {
        super(message);
        this.statusCode = statusCode;
        this.data = data;
    }
}
const http = {
    ApiError,
    async request({ url, method, data }) {
        requests.push({ url, method, data });
        if (requestFailure) throw requestFailure;
        return response;
    },
};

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

// Pin all 11 real endpoint URLs before the wrapper cases run.
const E = constants.SPECIAL_CHECK_ENDPOINTS;
assert.deepEqual(
    [
        E.WINDOW_OPEN(789),
        E.WINDOW_CLOSE(789),
        E.WINDOW(789),
        E.LIST(789),
        E.MY_QR(789),
        E.MY_HISTORY,
        E.VOLUNTEER_STATUS(789),
        E.SCAN(789),
        E.MARK_MANUAL(789),
        E.BULK_MARK(789),
        E.REGISTERED_STUDENTS(789, 'STU-2023'),
    ],
    [
        '/activities/789/special-checks/window/open',
        '/activities/789/special-checks/window/close',
        '/activities/789/special-checks/window',
        '/activities/789/special-checks',
        '/activities/789/special-checks/my-qr',
        '/me/special-checks',
        '/activities/789/special-checks/volunteer/status',
        '/activities/789/special-checks/scan',
        '/activities/789/special-checks/mark-manual',
        '/activities/789/special-checks/bulk-mark',
        '/activities/789/special-checks/volunteer/registered-students?q=STU-2023&limit=20',
    ],
);

const loaded = new Map();
function load(name) {
    if (loaded.has(name)) return loaded.get(name);
    const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', compiled)((specifier) => {
        if (specifier === '@/app/data/api/http.client') return http;
        if (specifier === '@/app/data/models/special-check.models') return mappers;
        if (specifier === '@/app/core/constants/api.constants') return constants;
        throw new Error(`Unexpected dependency: ${specifier}`);
    }, module, module.exports);
    loaded.set(name, module.exports);
    return module.exports;
}
const api = load('special-checks.api');

// No missing, duplicate or extra wrapper exports.
assert.deepEqual(Object.keys(api).sort(), [
    'activateMySpecialQr',
    'bulkMarkSpecial',
    'closeSpecialCheckWindow',
    'getMySpecialCheckHistory',
    'getSpecialCheckWindow',
    'getSpecialChecks',
    'getVolunteerSpecialStatus',
    'markSpecialManually',
    'openSpecialCheckWindow',
    'previewSpecialQr',
    'scanSpecialQr',
    'searchSpecialCheckStudents',
]);

// --- Raw HTTP payloads (snake_case, as returned by the backend) ---
const windowRaw = {
    id: 5,
    activity_id: 789,
    is_open: true,
    opened_at: '2026-11-16T14:00:00Z',
    closed_at: null,
    opened_by_user_id: 'u-123',
    total_marked: 2,
};
const windowMapped = {
    id: 5,
    activityId: 789,
    isOpen: true,
    openedAt: '2026-11-16T14:00:00Z',
    closedAt: null,
    openedByUserId: 'u-123',
    totalMarked: 2,
};
// The authoritative API contract wraps the window for both open and close:
// `{ message, window }` and `{ message, window, total_marked }` respectively.
const windowOpenRaw = {
    message: 'Special check window opened. Students can now show their QR codes.',
    window: windowRaw,
};
const windowCloseRaw = {
    message: 'Special check window closed. All student QR codes were invalidated.',
    window: windowRaw,
    total_marked: 2,
};
const listRaw = {
    activity_id: 789,
    activity_title: 'Annual Hackathon',
    window_open: true,
    total: 1,
    checks: [{
        special_check_id: 12,
        student_id: 456,
        university_id: 'STU-2023-0042',
        name: 'John Doe',
        department: 'CS',
        year: 3,
        method: 'QR_SCAN',
        marked_at: '2026-11-16T15:02:11Z',
        marked_by_name: 'Alice',
        is_valid: true,
    }],
};
const listMapped = {
    activityId: 789,
    activityTitle: 'Annual Hackathon',
    windowOpen: true,
    total: 1,
    checks: [{
        specialCheckId: 12,
        studentId: 456,
        universityId: 'STU-2023-0042',
        name: 'John Doe',
        department: 'CS',
        year: 3,
        method: 'QR_SCAN',
        markedAt: '2026-11-16T15:02:11Z',
        markedByName: 'Alice',
        isValid: true,
    }],
};
const qrRaw = {
    student_id: 456,
    activity_id: 789,
    activity_title: 'Annual Hackathon',
    secret_key: '8f14b2c3d4e5f60718293a4b5c6d7e8f',
    rotation_interval_seconds: 30,
    server_time: 1731790000,
    window_opened_at: '2026-11-16T14:00:00Z',
};
const qrMapped = {
    studentId: 456,
    activityId: 789,
    activityTitle: 'Annual Hackathon',
    secretKey: '8f14b2c3d4e5f60718293a4b5c6d7e8f',
    rotationIntervalSeconds: 30,
    serverTime: 1731790000,
    windowOpenedAt: '2026-11-16T14:00:00Z',
};
const historyRaw = {
    total: 1,
    checks: [{
        activity_id: 789,
        activity_title: 'Annual Hackathon',
        method: 'QR_SCAN',
        marked_at: '2026-11-16T15:02:11Z',
        marked_by_name: 'Alice',
    }],
};
const historyMapped = {
    total: 1,
    checks: [{
        activityId: 789,
        activityTitle: 'Annual Hackathon',
        method: 'QR_SCAN',
        markedAt: '2026-11-16T15:02:11Z',
        markedByName: 'Alice',
    }],
};
const statusRaw = {
    is_on_shift: true,
    window_open: true,
    activity_id: 789,
    activity_title: 'Annual Hackathon',
    server_time: 1731790000,
    total_marked: 2,
};
const statusMapped = {
    isOnShift: true,
    windowOpen: true,
    activityId: 789,
    activityTitle: 'Annual Hackathon',
    serverTime: 1731790000,
    totalMarked: 2,
};
const markedRaw = {
    status: 'MARKED',
    message: 'John Doe is now marked special for this activity.',
    student: {
        student_id: 456,
        university_id: 'STU-2023-0042',
        name: 'John Doe',
        department: 'CS',
        year: 3,
    },
    method: 'QR_SCAN',
    marked_at: '2026-11-16T15:02:11Z',
    marked_by_name: 'Alice',
};
const markedMapped = {
    status: 'MARKED',
    message: 'John Doe is now marked special for this activity.',
    student: {
        studentId: 456,
        universityId: 'STU-2023-0042',
        name: 'John Doe',
        department: 'CS',
        year: 3,
    },
    method: 'QR_SCAN',
    markedAt: '2026-11-16T15:02:11Z',
    markedByName: 'Alice',
};
// The search body has its OWN top-level `query`/`results`/`total`. A shared
// `unwrapApiPayload` would strip `results`, so the mapped assertion below
// proves the raw response reached mapSpecialCheckStudentSearch unchanged.
const searchRaw = {
    query: 'STU-2023',
    results: [{
        student_id: 42,
        university_id: 'STU-2023-0042',
        name: 'John Doe',
        department: 'CS',
        year: 3,
    }],
    total: 1,
};
const searchMapped = {
    query: 'STU-2023',
    results: [{
        studentId: 42,
        universityId: 'STU-2023-0042',
        name: 'John Doe',
        department: 'CS',
        year: 3,
    }],
    total: 1,
};

const bulkRaw = {
    total: 2,
    marked: 1,
    already_marked: 1,
    failed: 0,
    results: [
        {
            student_number: 'STU-2023-0042',
            status: 'MARKED',
            message: 'Marked special',
            student: {
                student_id: 42,
                university_id: 'STU-2023-0042',
                name: 'John Doe',
                department: 'CS',
                year: 3,
            },
            marked_at: '2026-11-20T10:00:00Z',
            marked_by_name: 'President',
        },
        {
            student_number: 'STU-2023-0043',
            status: 'ALREADY_MARKED',
            message: 'Already marked',
            student: null,
            marked_at: null,
            marked_by_name: null,
        },
    ],
};
const bulkMapped = {
    total: 2,
    marked: 1,
    alreadyMarked: 1,
    failed: 0,
    results: [
        {
            studentNumber: 'STU-2023-0042',
            status: 'MARKED',
            message: 'Marked special',
            student: { studentId: 42, universityId: 'STU-2023-0042', name: 'John Doe', department: 'CS', year: 3 },
            markedAt: '2026-11-20T10:00:00Z',
            markedByName: 'President',
        },
        {
            studentNumber: 'STU-2023-0043',
            status: 'ALREADY_MARKED',
            message: 'Already marked',
            student: null,
            markedAt: null,
            markedByName: null,
        },
    ],
};

const cases = [
    ['openSpecialCheckWindow', [789], 'POST', '/activities/789/special-checks/window/open', undefined, windowOpenRaw, windowMapped],
    ['closeSpecialCheckWindow', [789], 'POST', '/activities/789/special-checks/window/close', undefined, windowCloseRaw, windowMapped],
    ['getSpecialCheckWindow', [789], 'GET', '/activities/789/special-checks/window', undefined, windowRaw, windowMapped],
    ['getSpecialChecks', [789], 'GET', '/activities/789/special-checks', undefined, listRaw, listMapped],
    ['activateMySpecialQr', [789], 'POST', '/activities/789/special-checks/my-qr', undefined, qrRaw, qrMapped],
    ['getMySpecialCheckHistory', [], 'GET', '/me/special-checks', undefined, historyRaw, historyMapped],
    ['getVolunteerSpecialStatus', [789], 'GET', '/activities/789/special-checks/volunteer/status', undefined, statusRaw, statusMapped],
    ['scanSpecialQr', [789, '456:789:40af9f9fa1d99b1a'], 'POST', '/activities/789/special-checks/scan',
        { qr_payload: '456:789:40af9f9fa1d99b1a' }, markedRaw, markedMapped],
    ['previewSpecialQr', [789, '456:789:40af9f9fa1d99b1a'], 'POST', '/activities/789/special-checks/preview',
        { qr_payload: '456:789:40af9f9fa1d99b1a' }, markedRaw, markedMapped],
    ['markSpecialManually', [789, 'STU-2023-0042'], 'POST', '/activities/789/special-checks/mark-manual',
        { student_number: 'STU-2023-0042' }, markedRaw, markedMapped],
    ['bulkMarkSpecial', [789, ['STU-2023-0042', 'STU-2023-0043']], 'POST',
        '/activities/789/special-checks/bulk-mark',
        { student_numbers: ['STU-2023-0042', 'STU-2023-0043'] }, bulkRaw, bulkMapped],
    ['searchSpecialCheckStudents', [789, 'STU-2023'], 'GET',
        '/activities/789/special-checks/volunteer/registered-students?q=STU-2023&limit=20', undefined, searchRaw, searchMapped],
];
for (const [name, args, method, url, data, payload, expected] of cases) {
    test(`${name}: exact url/method/body and mapped result`, async () => {
        response = payload;
        requestFailure = null;
        const result = await api[name](...args);
        assert.deepEqual(requests.at(-1), { url, method, data });
        assert.deepEqual(result, expected);
        assert.notEqual(result, payload, 'wrapper must return a freshly mapped object');
    });
}

test('window open maps the nested window, never the "never opened" defaults', async () => {
    response = windowOpenRaw;
    requestFailure = null;
    const result = await api.openSpecialCheckWindow(789);
    assert.equal(result.isOpen, true);
    assert.equal(result.id, windowRaw.id);
    assert.notEqual(result.id, 0);
    assert.equal(result.totalMarked, windowRaw.total_marked);
});

for (const name of ['scanSpecialQr', 'previewSpecialQr']) {
    test(`${name} forwards the decoded QR text byte-for-byte as qr_payload`, async () => {
        const verbatim = ' 456 : 789 : 40af\t9f9f  \n : odd ';
        response = markedRaw;
        requestFailure = null;
        await api[name](789, verbatim);
        assert.equal(requests.at(-1).data.qr_payload, verbatim);
        assert.deepEqual(requests.at(-1).data, { qr_payload: verbatim });
    });
}

test('ApiError propagates unchanged (status 409 + envelope intact)', async () => {
    const envelope = {
        error: 'Conflict Error',
        message: 'A special check window is already open for this activity',
    };
    requestFailure = new ApiError(envelope.message, 409, envelope);
    await assert.rejects(api.openSpecialCheckWindow(789), (error) => {
        assert.equal(error, requestFailure, 'the very same ApiError instance is rethrown');
        assert.equal(error.statusCode, 409);
        assert.equal(error.message, envelope.message);
        assert.deepEqual(error.data, envelope);
        return true;
    });
    requestFailure = null;
});
