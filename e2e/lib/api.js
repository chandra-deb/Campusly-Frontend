'use strict';

/**
 * Minimal real-backend API client used for synthetic fixture setup and
 * backend cross-checks in audit cases. It talks to the live local Core API
 * (never a mock stack).
 */

const API_BASE = (process.env.CORE_API_BASE_URL || 'http://127.0.0.1:8001/api').replace(/\/+$/, '');
const PASSWORD = process.env.DEMO_PASSWORD || 'DemoPass123!';

const ACCOUNTS = {
  president: '202383000001',
  student: '202383000002',
  ganesh: '202383000003',
  lakshmi: '202383000004',
  vishnu: '202383000005',
  parvati: '202383000006',
  hanuman: '202383000007',
  volunteer: '202383000008',
  saraswati: '202383000009',
  kartikeya: '202383000010',
  durga: '202383000011',
  sita: '202383000012',
  indra: '202383000013',
  radha: '202383000014',
  surya: '202383000015',
  yamuna: '202383000016',
  chandra: '202383000017',
  kali: '202383000018',
  raamchandra: '202383000019',
  ravan: '202383000020',
  siddhartha: '202383000021',
};

const tokenCache = new Map();
const internalStudentIdCache = new Map();

class ApiError extends Error {
  constructor(method, path, status, data, text) {
    const message =
      (data && (data.message || data.detail || data.error)) ||
      text ||
      `HTTP ${status}`;
    super(`${method} ${path} -> ${status}: ${message}`);
    this.name = 'ApiError';
    this.statusCode = status;
    this.data = data;
  }
}

async function rawRequest(method, path, token, body, extraHeaders) {
  const headers = { Accept: 'application/json', ...(extraHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const url = /^https?:\/\//.test(path) ? path : `${API_BASE}${path}`;
  const res = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  } else {
    data = null;
  }
  return { status: res.status, data, text, res };
}

async function loginApi(studentId) {
  const id = ACCOUNTS[studentId] || studentId;
  if (!/^\d{12}$/.test(String(id))) throw new Error(`Unknown demo account: ${studentId}`);
  const email = `${id}@nuist.edu.cn`;
  const r = await rawRequest('POST', '/auth/login', null, { email, password: PASSWORD });
  if (r.status !== 200 || !r.data || !r.data.access_token) {
    throw new ApiError('POST', '/auth/login', r.status, r.data, r.text);
  }
  tokenCache.set(id, r.data.access_token);
  return r.data.access_token;
}

async function tokenFor(studentId) {
  const id = ACCOUNTS[studentId] || studentId;
  if (tokenCache.has(id)) return tokenCache.get(id);
  return loginApi(id);
}

async function request(method, path, actor, body, opts = {}) {
  let token = actor;
  let accountKey = actor;
  if (typeof actor === 'string' && (!actor.includes('.') || ACCOUNTS[actor])) {
    accountKey = ACCOUNTS[actor] || actor;
    token = await tokenFor(accountKey);
  } else if (!actor && opts.token) {
    token = opts.token;
  }
  let r = await rawRequest(method, path, token, body, opts.headers);
  if (r.status === 401 && token && !opts.noRetry) {
    // Token may have expired during a long audit run; refresh via login once.
    const sid =
      typeof accountKey === 'string' && /^\d{12}$/.test(accountKey)
        ? accountKey
        : ACCOUNTS[accountKey] || ACCOUNTS.president;
    tokenCache.delete(sid);
    const fresh = await loginApi(sid);
    r = await rawRequest(method, path, fresh, body, opts.headers);
  }
  if (!(r.status >= 200 && r.status < 300)) {
    throw new ApiError(method, path, r.status, r.data, r.text);
  }
  return r.data;
}

async function tryRequest(method, path, actor, body, opts = {}) {
  try {
    return { ok: true, data: await request(method, path, actor, body, opts) };
  } catch (err) {
    return { ok: false, error: err, status: err.statusCode, data: err.data };
  }
}

const get = (path, actor, opts) => request('GET', path, actor, undefined, opts);
const post = (path, actor, body, opts) => request('POST', path, actor, body, opts);
const patch = (path, actor, body, opts) => request('PATCH', path, actor, body, opts);
const put = (path, actor, body, opts) => request('PUT', path, actor, body, opts);
const del = (path, actor, opts) => request('DELETE', path, actor, undefined, opts);

async function internalStudentId(universityId) {
  const key = String(universityId);
  if (internalStudentIdCache.has(key)) return internalStudentIdCache.get(key);
  const results = await get(`/students/search?q=${encodeURIComponent(key)}&limit=20`, 'president');
  const list = Array.isArray(results) ? results : results?.results || [];
  const found = list.find((s) => String(s.university_id ?? s.student_id_university ?? '') === key) || list[0];
  if (!found) throw new Error(`Student not found for university id ${key}`);
  const id = Number(found.id ?? found.student_id);
  if (!Number.isFinite(id)) throw new Error(`Could not resolve internal student id for ${key}: ${JSON.stringify(found)}`);
  internalStudentIdCache.set(key, id);
  return id;
}

module.exports = {
  API_BASE,
  PASSWORD,
  ACCOUNTS,
  ApiError,
  rawRequest,
  loginApi,
  tokenFor,
  request,
  tryRequest,
  get,
  post,
  patch,
  put,
  del,
  internalStudentId,
};
