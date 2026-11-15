import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as mappers from '../../models/writing/mappers.ts';
import * as errors from '../../models/writing/errors.ts';

const F = JSON.parse(readFileSync(new URL('../../../../../../CAMS/docs/specs/fixtures/writing/privacy.json', import.meta.url), 'utf8'));
let response;
let requestFailure;
const requests = [];
class ApiError extends Error {
    constructor(message, statusCode, data) { super(message); this.statusCode = statusCode; this.data = data; }
}
const http = { ApiError, async request(options) { requests.push(options); if (requestFailure) throw requestFailure; return response; } };
const loaded = new Map();
// Transpile just the owned TS modules; inject only the existing HTTP transport.
// The API functions, query construction and response mappers run unchanged.
function load(name) {
    if (loaded.has(name)) return loaded.get(name);
    const source = readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', compiled)((specifier) => {
        if (specifier === '../http.client') return http;
        if (specifier === '@/app/data/models/writing') return { ...mappers, ...errors };
        if (specifier.startsWith('./')) return load(specifier.slice(2));
        throw new Error(`Unexpected dependency: ${specifier}`);
    }, module, module.exports);
    loaded.set(name, module.exports);
    return module.exports;
}
const api = load('index');
const limits = F.disabled_config.limits;
const page = { items: [], next_cursor: null, has_more: false };
const params = { limit: 5, cursor: 'opaque+/=' };
const q = '?limit=5&cursor=opaque%2B%2F%3D';
const detail = { ...F.anonymous_post, body: '<b>literal</b>', read_threshold_seconds: 15 };
const collection = { id: 1, name: 'Reflections', description: '', author: { student_id: 2, name: 'Student' }, visible_post_count: 0, created_at: detail.published_at, updated_at: detail.published_at };
const commentInspection = { content: F.author_reply, moderation: { deleted_at: null, author_hidden_at: null, admin_hidden_at: null, admin_hidden_by: null, admin_hidden_reason: null, can_hide: true, can_restore: false } };
const postInspection = { content: detail, moderation: F.post_moderation };
const summary = { id: 1, category: 'SPAM', details: '', status: 'OPEN', target: { type: 'POST', id: 1, post_id: 1 }, created_at: detail.published_at, resolved_at: null, resolution: null, resolution_reason: null };
const reason = { reason: 'Review requested by administrator.' };
const like = { post_id: 1, has_liked: true, like_count: 1 };
const cases = [
    ['getWritingConfig', [], 'GET', '/writing/config', undefined, F.disabled_config],
    ['getWritingState', [], 'GET', '/me/writing-state', undefined, { server_now: detail.published_at, can_publish: true, next_post_available_at: detail.published_at, limits }],
    ['getWritingActivities', [params], 'GET', `/me/writing-activities${q}`, undefined, page],
    ['createPost', [], 'POST', '/posts', {}, F.owner_draft],
    ['updatePost', [1, { body: 'new', expected_version: 1 }], 'PATCH', '/posts/1', { body: 'new', expected_version: 1 }, F.owner_draft],
    ['publishPost', [1, { expected_version: 1 }], 'POST', '/posts/1/publish', { expected_version: 1 }, F.owner_draft],
    ['deletePost', [1], 'DELETE', '/posts/1', undefined, undefined],
    ['getPosts', [params], 'GET', `/posts${q}`, undefined, page],
    ['getPost', [1], 'GET', '/posts/1', undefined, detail],
    ['getMyPosts', [{ ...params, status: 'DRAFT' }], 'GET', `/me/posts${q}&status=DRAFT`, undefined, page],
    ['getMyPost', [1], 'GET', '/me/posts/1', undefined, F.owner_draft],
    ['getWritingProfile', [2], 'GET', '/students/2/writing-profile', undefined, { author: collection.author, published_post_count: 0, collection_count: 1 }],
    ['getStudentPosts', [2, params], 'GET', `/students/2/posts${q}`, undefined, page],
    ['getActivityPosts', [3, params], 'GET', `/activities/3/posts${q}`, undefined, page],
    ['likePost', [1], 'POST', '/posts/1/likes', {}, like],
    ['unlikePost', [1], 'DELETE', '/posts/1/likes', undefined, { ...like, has_liked: false, like_count: 0 }],
    ['recordPostRead', [1], 'POST', '/posts/1/reads', {}, { post_id: 1, counted: false, read_count: 0 }],
    ['getComments', [1, params], 'GET', `/posts/1/comments${q}`, undefined, page],
    ['getReplies', [1, 2, params], 'GET', `/posts/1/comments/2/replies${q}`, undefined, page],
    ['createComment', [1, { body: 'reply', parent_id: 2 }], 'POST', '/posts/1/comments', { body: 'reply', parent_id: 2 }, F.author_reply],
    ['deleteComment', [1, 2], 'DELETE', '/posts/1/comments/2', undefined, undefined],
    ['hideCommentByAuthor', [1, 2], 'PUT', '/posts/1/comments/2/author-hide', {}, { comment_id: 2, author_hidden: true, comment_count: 0 }],
    ['restoreCommentByAuthor', [1, 2], 'DELETE', '/posts/1/comments/2/author-hide', undefined, { comment_id: 2, author_hidden: false, comment_count: 1 }],
    ['getHiddenComments', [1, params], 'GET', `/me/posts/1/hidden-comments${q}`, undefined, page],
    ['createCollection', [{ name: 'Reflections' }], 'POST', '/collections', { name: 'Reflections' }, collection],
    ['updateCollection', [1, { description: 'Updated' }], 'PATCH', '/collections/1', { description: 'Updated' }, collection],
    ['deleteCollection', [1], 'DELETE', '/collections/1', undefined, undefined],
    ['getMyCollections', [params], 'GET', `/me/collections${q}`, undefined, page],
    ['getStudentCollections', [2, params], 'GET', `/students/2/collections${q}`, undefined, page],
    ['getCollection', [1], 'GET', '/collections/1', undefined, collection],
    ['getCollectionPosts', [1, params], 'GET', `/collections/1/posts${q}`, undefined, page],
    ['putCollectionPost', [1, 2], 'PUT', '/collections/1/posts/2', {}, { collection_id: 1, post_id: 2, position: null }],
    ['removeCollectionPost', [1, 2], 'DELETE', '/collections/1/posts/2', undefined, undefined],
    ['reportPost', [1, { category: 'SPAM' }], 'POST', '/posts/1/reports', { category: 'SPAM' }, { report_id: 1, status: 'OPEN' }],
    ['reportComment', [1, 2, { category: 'OTHER', details: 'Review' }], 'POST', '/posts/1/comments/2/reports', { category: 'OTHER', details: 'Review' }, { report_id: 2, status: 'RESOLVED' }],
    ['getReports', [{ ...params, status: 'OPEN' }], 'GET', `/admin/writing/reports${q}&status=OPEN`, undefined, page],
    ['getReport', [1], 'GET', '/admin/writing/reports/1', undefined, { ...summary, inspection: postInspection, resolved_by_admin_id: null }],
    ['resolveReport', [1, { ...reason, resolution: 'NO_ACTION' }], 'POST', '/admin/writing/reports/1/resolve', { ...reason, resolution: 'NO_ACTION' }, { report_id: 1, status: 'RESOLVED', resolution: 'NO_ACTION' }],
    ['getHiddenPosts', [params], 'GET', `/admin/writing/hidden-posts${q}`, undefined, page],
    ['inspectPost', [1], 'GET', '/admin/posts/1', undefined, postInspection],
    ['hidePost', [1, reason], 'POST', '/admin/posts/1/hide', reason, { post_id: 1, hidden: true, hidden_at: detail.published_at }],
    ['restorePost', [1, reason], 'POST', '/admin/posts/1/restore', reason, { post_id: 1, hidden: false, hidden_at: null }],
    ['inspectComment', [1, 2], 'GET', '/admin/posts/1/comments/2', undefined, commentInspection],
    ['hideCommentByAdmin', [1, 2, reason], 'POST', '/admin/posts/1/comments/2/hide', reason, { comment_id: 2, admin_hidden: true, comment_count: 0 }],
    ['restoreCommentByAdmin', [1, 2, reason], 'POST', '/admin/posts/1/comments/2/restore', reason, { comment_id: 2, admin_hidden: false, comment_count: 1 }],
    ['revealPostAuthor', [1, reason], 'POST', '/admin/posts/1/reveal-author', reason, { post_id: 1, author: { student_id: 2, user_id: 'privileged-fixture', name: 'Student' }, audit_id: 1, revealed_at: detail.published_at }],
    ['getWritingAuditLog', [{ ...params, target_type: 'POST', target_id: 1 }], 'GET', `/admin/writing/audit-log${q}&target_type=POST&target_id=1`, undefined, page],
];
for (const [name, args, method, url, data, payload] of cases) {
    test(`§13 ${name}: exact path/method/body and runtime response mapping`, async () => {
        response = payload;
        requestFailure = null;
        const result = await api[name](...args);
        assert.deepEqual(requests.at(-1), { url, method, data });
        assert.deepEqual(result, payload);
        if (payload && typeof payload === 'object') assert.notEqual(result, payload);
    });
}
test('API inventory has 47 methods and no duplicate or untested exports', () => {
    assert.equal(cases.length, 47);
    assert.deepEqual(Object.keys(api).sort(), cases.map(item => item[0]).sort());
});
test('204 deletion ignores empty HTTP response, no JSON/envelope parsing', async () => {
    response = '';
    assert.equal(await api.deletePost(1), undefined);
});
test('business failures preserve status/reset/code without leaking submitted text or SQL', async () => {
    requestFailure = new ApiError('SECRET SQL and identity', 409, { ...F.daily_limit_error,
        details: { ...F.daily_limit_error.details, input: 'SECRET body', student_id: 999, sql: 'SECRET SQL' } });
    await assert.rejects(api.publishPost(1, { expected_version: 1 }), error => {
        assert.equal(error.statusCode, 409);
        assert.deepEqual(error.data.details, F.daily_limit_error.details);
        assert.ok(!JSON.stringify(error).includes('SECRET'));
        assert.equal(error.message, 'Writing request failed');
        return true;
    });
    requestFailure = null;
});
test('422 submitted validation input and server message are not retained', async () => {
    requestFailure = new ApiError('SECRET', 422, { detail: [{ input: 'SECRET', ctx: { author: 'SECRET' } }] });
    await assert.rejects(api.createPost({}), error => error.statusCode === 422 && !JSON.stringify(error).includes('SECRET'));
    requestFailure = null;
});
test('invalid IDs are rejected before HTTP, API paths cannot be injected', () => {
    const count = requests.length;
    for (const value of [0, -1, 1.5, NaN, '1/author', Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => api.getPost(value));
    assert.equal(requests.length, count);
});

// Optional live-source contract reconciliation. Generate from the backend's
// actual routers without starting the server or accessing a database.
if (process.env.WRITING_OPENAPI_FIXTURE) {
    const openapi = JSON.parse(readFileSync(process.env.WRITING_OPENAPI_FIXTURE, 'utf8'));
    function validateSchema(value, schema) {
        if (schema.$ref) return validateSchema(value, schema.$ref.split('/').slice(1).reduce((parent, key) => parent[key], openapi));
        if (schema.anyOf) {
            assert.ok(schema.anyOf.some(option => { try { validateSchema(value, option); return true; } catch { return false; } }), 'No matching schema branch');
            return;
        }
        if (schema.enum) assert.ok(schema.enum.includes(value));
        if ('const' in schema) assert.equal(value, schema.const);
        if (schema.type === 'null') assert.equal(value, null);
        if (schema.type === 'string') assert.equal(typeof value, 'string');
        if (schema.type === 'boolean') assert.equal(typeof value, 'boolean');
        if (schema.type === 'integer') assert.ok(Number.isInteger(value));
        if (schema.type === 'array') { assert.ok(Array.isArray(value)); value.forEach(item => validateSchema(item, schema.items)); }
        if (schema.type === 'object') {
            assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value));
            for (const key of schema.required ?? []) assert.ok(key in value, `Missing required ${key}`);
            for (const key of Object.keys(value)) {
                if (schema.additionalProperties === false) assert.ok(key in schema.properties, `Unknown field ${key}`);
                if (schema.properties?.[key]) validateSchema(value[key], schema.properties[key]);
            }
        }
    }
    test('all 47 API calls reconcile against generated backend OpenAPI routes, query/body/response schemas', () => {
        const matched = new Set();
        for (const [name, , method, url, data, payload] of cases) {
            const [pathname, query] = url.split('?');
            const matches = Object.entries(openapi.paths).filter(([path, operations]) =>
                operations[method.toLowerCase()] && new RegExp(`^${path.replace(/\{[^}]+\}/g, '[^/]+')}$`).test(`/api${pathname}`));
            assert.equal(matches.length, 1, `${name}: expected one backend operation`);
            const [path, operations] = matches[0];
            const operation = operations[method.toLowerCase()];
            matched.add(`${method} ${path}`);
            const parameters = operation.parameters ?? [];
            for (const key of new URLSearchParams(query).keys()) assert.ok(parameters.some(item => item.in === 'query' && item.name === key), `${name}: unknown query ${key}`);
            if (operation.requestBody) {
                assert.notEqual(data, undefined, `${name}: required request body`);
                validateSchema(data, operation.requestBody.content['application/json'].schema);
            } else assert.equal(data, undefined, `${name}: unexpected request body`);
            const success = Object.entries(operation.responses).find(([status]) => /^2\d\d$/.test(status));
            assert.ok(success, `${name}: missing success response`);
            if (success[0] === '204') assert.equal(payload, undefined);
            else validateSchema(payload, success[1].content['application/json'].schema);
        }
        assert.equal(matched.size, 47);
        assert.equal(Object.values(openapi.paths).flatMap(operations => Object.keys(operations).filter(method => ['get', 'post', 'patch', 'put', 'delete'].includes(method))).length, 47);
    });
}
