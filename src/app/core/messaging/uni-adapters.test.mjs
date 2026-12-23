import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

const require = createRequire(import.meta.url);
const { load } = harness();
const {
    createUniHttpTransport,
    createUniWebSocketTransport,
    createUniCursorStore,
    sweepUserMessagingStorage,
    CHAT_CACHE_KEY_PREFIX,
    CURSOR_STORAGE_PREFIX,
} = load('app/core/messaging/uni-adapters.ts');
const { createCancelSource, TransportError } = require('@campusly/messaging-sdk');

test('createUniHttpTransport preserves raw text int64 digits, sets firstIpv4, and omits data when body is null', async () => {
    const captured = [];
    const transport = createUniHttpTransport({
        request(opts) {
            captured.push(opts);
            opts.success({
                statusCode: 200,
                header: { 'X-Request-Id': 'req-1', 'Content-Type': 'application/json' },
                data: '{"seq":9007199254740993,"ok":true}',
            });
            return { abort() {} };
        },
    });

    const getRes = await transport.request({
        method: 'GET',
        url: 'http://127.0.0.1:28094/v1/conversations',
        headers: { Authorization: 'Bearer tok' },
        body: null,
    });

    assert.equal(captured.length, 1);
    assert.equal(captured[0].dataType, 'text');
    assert.equal(captured[0].responseType, 'text');
    assert.equal(captured[0].firstIpv4, true);
    assert.equal('data' in captured[0], false, 'GET with body=null must omit data');
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers['x-request-id'], 'req-1');
    assert.equal(getRes.headers['content-type'], 'application/json');
    assert.equal(
        getRes.body,
        '{"seq":9007199254740993,"ok":true}',
        'raw int64 digits must remain unparsed text',
    );

    await transport.request({
        method: 'POST',
        url: 'http://127.0.0.1:28094/v1/conversations/c1/leave',
        headers: { Authorization: 'Bearer tok' },
        body: null,
    });
    assert.equal('data' in captured[1], false, 'empty-body POST must omit data');

    await transport.request({
        method: 'POST',
        url: 'http://127.0.0.1:28094/v1/conversations/c1/messages',
        headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
        body: '{"text":"hi"}',
    });
    assert.equal(captured[2].data, '{"text":"hi"}');
});

test('createUniHttpTransport resolves on 4xx/5xx and rejects with TransportError on network, timeout, and cancel', async () => {
    const errStatusTransport = createUniHttpTransport({
        request(opts) {
            opts.success({
                statusCode: 404,
                header: {},
                data: '{"error":"unavailable"}',
            });
        },
    });
    const res404 = await errStatusTransport.request({
        method: 'GET',
        url: 'http://127.0.0.1:28094/v1/conversations/missing/messages',
        headers: {},
        body: null,
    });
    assert.equal(res404.status, 404);
    assert.equal(res404.body, '{"error":"unavailable"}');

    const failTransport = createUniHttpTransport({
        request(opts) {
            opts.fail({ errMsg: 'request:fail socket closed' });
        },
    });
    await assert.rejects(
        () =>
            failTransport.request({
                method: 'GET',
                url: 'http://127.0.0.1:28094/v1/conversations',
                headers: {},
                body: null,
            }),
        (err) => err instanceof TransportError && err.kind === 'network',
    );

    const timeoutTransport = createUniHttpTransport({
        request(opts) {
            opts.fail({ errMsg: 'request:fail timeout' });
        },
    });
    await assert.rejects(
        () =>
            timeoutTransport.request({
                method: 'GET',
                url: 'http://127.0.0.1:28094/v1/conversations',
                headers: {},
                body: null,
            }),
        (err) => err instanceof TransportError && err.kind === 'timeout',
    );

    let aborted = false;
    const cancelSource = createCancelSource();
    const pendingTransport = createUniHttpTransport({
        request() {
            return {
                abort() {
                    aborted = true;
                },
            };
        },
    });
    const reqPromise = pendingTransport.request({
        method: 'GET',
        url: 'http://127.0.0.1:28094/v1/conversations',
        headers: {},
        body: null,
        signal: cancelSource.signal,
    });
    cancelSource.cancel();
    await assert.rejects(
        () => reqPromise,
        (err) => err instanceof TransportError && err.kind === 'cancelled',
    );
    assert.equal(aborted, true);
});

test('createUniWebSocketTransport passes complete callback, omits protocols, routes frames, and enforces at-most-once 1006 close', () => {
    const connectOpts = [];
    const callbacks = {};
    const sentFrames = [];
    const closeCalls = [];

    const ws = createUniWebSocketTransport({
        connectSocket(opts) {
            connectOpts.push(opts);
            return {
                onOpen(cb) {
                    callbacks.onOpen = cb;
                },
                onMessage(cb) {
                    callbacks.onMessage = cb;
                },
                onError(cb) {
                    callbacks.onError = cb;
                },
                onClose(cb) {
                    callbacks.onClose = cb;
                },
                send(msg) {
                    sentFrames.push(msg.data);
                },
                close(c) {
                    closeCalls.push(c);
                },
            };
        },
    });

    const events = [];
    const handle = ws.connect('ws://127.0.0.1:28096/v1/ws', {
        onOpen: () => events.push({ type: 'open' }),
        onText: (data) => events.push({ type: 'text', data }),
        onNonText: () => events.push({ type: 'nontext' }),
        onClose: (ev) => events.push({ type: 'close', ...ev }),
    });

    assert.equal(connectOpts.length, 1);
    assert.equal(connectOpts[0].url, 'ws://127.0.0.1:28096/v1/ws');
    assert.equal(typeof connectOpts[0].complete, 'function');
    assert.equal('protocols' in connectOpts[0], false, 'must never pass protocols');

    callbacks.onOpen();
    callbacks.onMessage({ data: '{"type":"ready"}' });
    callbacks.onMessage({ data: new Uint8Array([1, 2, 3]) });
    handle.send('{"type":"auth"}');
    assert.deepEqual(sentFrames, ['{"type":"auth"}']);

    // onError followed by onClose must still fire onClose at most once with 1006
    callbacks.onError({ errMsg: 'socket error' });
    callbacks.onClose({ code: 0, reason: '' });

    assert.deepEqual(events, [
        { type: 'open' },
        { type: 'text', data: '{"type":"ready"}' },
        { type: 'nontext' },
        { type: 'close', code: 1006, reason: '', opened: true },
    ]);

    // Pre-open failure maps missing/0 code to 1006 with opened=false
    const preOpenEvents = [];
    ws.connect('ws://127.0.0.1:28096/v1/ws', {
        onOpen: () => preOpenEvents.push('open'),
        onText: () => preOpenEvents.push('text'),
        onNonText: () => preOpenEvents.push('nontext'),
        onClose: (ev) => preOpenEvents.push(ev),
    });
    callbacks.onClose({});
    callbacks.onError({});
    assert.deepEqual(preOpenEvents, [{ code: 1006, reason: '', opened: false }]);

    // connectSocket fail callback synthesizes 1006 with opened=false at most once
    const failEvents = [];
    const failWs = createUniWebSocketTransport({
        connectSocket(opts) {
            if (typeof opts.fail === 'function') {
                opts.fail({ errMsg: 'connectSocket:fail' });
            }
            return {
                onOpen() {},
                onMessage() {},
                onError(cb) {
                    cb({ errMsg: 'duplicate error' });
                },
                onClose(cb) {
                    cb({ code: 0 });
                },
                send() {},
                close() {},
            };
        },
    });
    failWs.connect('ws://127.0.0.1:28096/v1/ws', {
        onOpen: () => failEvents.push('open'),
        onText: () => failEvents.push('text'),
        onNonText: () => failEvents.push('nontext'),
        onClose: (ev) => failEvents.push(ev),
    });
    assert.deepEqual(failEvents, [{ code: 1006, reason: '', opened: false }]);

    handle.close(1000, 'bye');
    assert.deepEqual(closeCalls, [{ code: 1000, reason: 'bye' }]);
});

test('empty or missing runtime falls back to direct uni APIs', async () => {
    const requested = [];
    const connected = [];
    const storage = new Map();

    globalThis.uni = {
        request(opts) {
            requested.push(opts);
            opts.success({ statusCode: 200, header: {}, data: '{"ok":true}' });
            return { abort() {} };
        },
        connectSocket(opts) {
            connected.push(opts);
            return {
                onOpen(cb) {
                    cb();
                },
                onMessage() {},
                onError() {},
                onClose() {},
                send() {},
                close() {},
            };
        },
        getStorageSync(key) {
            return storage.has(key) ? storage.get(key) : '';
        },
        setStorageSync(key, value) {
            storage.set(key, value);
        },
        removeStorageSync(key) {
            storage.delete(key);
        },
        getStorageInfoSync() {
            return { keys: [...storage.keys()] };
        },
    };

    try {
        const emptyRuntime = {};
        const transport = createUniHttpTransport(emptyRuntime);
        const res = await transport.request({
            method: 'GET',
            url: 'https://example.test/v1/conversations',
            headers: {},
            body: null,
        });
        assert.equal(res.status, 200);
        assert.equal(res.body, '{"ok":true}');
        assert.equal(requested.length, 1);

        const missingRuntimeTransport = createUniHttpTransport();
        const missingRuntimeRes = await missingRuntimeTransport.request({
            method: 'GET',
            url: 'https://example.test/v1/conversations',
            headers: {},
            body: null,
        });
        assert.equal(missingRuntimeRes.status, 200);
        assert.equal(requested.length, 2);

        const ws = createUniWebSocketTransport(emptyRuntime);
        const events = [];
        ws.connect('wss://example.test/v1/ws', {
            onOpen: () => events.push('open'),
            onText: () => {},
            onNonText: () => {},
            onClose: (ev) => events.push(ev),
        });
        assert.equal(connected.length, 1);
        assert.equal(connected[0].url, 'wss://example.test/v1/ws');
        assert.deepEqual(events, ['open']);

        const cursorStore = createUniCursorStore(emptyRuntime);
        await cursorStore.save(`${CURSOR_STORAGE_PREFIX}user-a:conv-1`, 9);
        assert.equal(await cursorStore.load(`${CURSOR_STORAGE_PREFIX}user-a:conv-1`), 9);
        assert.equal(storage.get(`${CURSOR_STORAGE_PREFIX}user-a:conv-1`), '9');
    } finally {
        delete globalThis.uni;
    }
});

test('createUniCursorStore maps empty string to null and sweepUserMessagingStorage removes only target user keys', async () => {
    const store = new Map([
        [`${CURSOR_STORAGE_PREFIX}user-a:conv-1`, '12'],
        [`${CURSOR_STORAGE_PREFIX}user-a:conv-cold`, '99'],
        [`${CHAT_CACHE_KEY_PREFIX}user-a`, '{"groups":{},"principals":{}}'],
        [`${CURSOR_STORAGE_PREFIX}user-b:conv-1`, '7'],
        [`${CHAT_CACHE_KEY_PREFIX}user-b`, '{"groups":{},"principals":{}}'],
        ['cams.auth.tokens', 'keep-me'],
    ]);

    const uniMock = {
        getStorageSync(key) {
            return store.has(key) ? store.get(key) : '';
        },
        setStorageSync(key, value) {
            store.set(key, value);
        },
        removeStorageSync(key) {
            store.delete(key);
        },
        getStorageInfoSync() {
            return { keys: [...store.keys()] };
        },
    };

    const cursorStore = createUniCursorStore(uniMock);
    assert.equal(await cursorStore.load(`${CURSOR_STORAGE_PREFIX}user-a:absent`), null);
    assert.equal(await cursorStore.load(`${CURSOR_STORAGE_PREFIX}user-a:conv-1`), 12);

    await cursorStore.save(`${CURSOR_STORAGE_PREFIX}user-a:conv-2`, 45);
    assert.equal(store.get(`${CURSOR_STORAGE_PREFIX}user-a:conv-2`), '45');
    assert.equal(await cursorStore.load(`${CURSOR_STORAGE_PREFIX}user-a:conv-2`), 45);

    sweepUserMessagingStorage('user-a', uniMock);

    assert.equal(store.has(`${CURSOR_STORAGE_PREFIX}user-a:conv-1`), false);
    assert.equal(store.has(`${CURSOR_STORAGE_PREFIX}user-a:conv-2`), false);
    assert.equal(store.has(`${CURSOR_STORAGE_PREFIX}user-a:conv-cold`), false);
    assert.equal(store.has(`${CHAT_CACHE_KEY_PREFIX}user-a`), false);

    assert.equal(store.get(`${CURSOR_STORAGE_PREFIX}user-b:conv-1`), '7');
    assert.equal(store.has(`${CHAT_CACHE_KEY_PREFIX}user-b`), true);
    assert.equal(store.get('cams.auth.tokens'), 'keep-me');
});
