/**
 * E2E Test Utilities - Mucardi FastCar Vietnam
 * Common helpers, HTTP client, assertions, and auth abstractions for 4-tier E2E testing.
 */

const assert = require('node:assert/strict');

// Base configuration with environment override
const BASE_URL = (process.env.BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');

// Default credentials for simulated test runs
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@fastcar.vn';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@123456';
const ADMIN_TOTP = process.env.ADMIN_TOTP || '123456';

/**
 * Resolve full URL from base and path
 * @param {string} path 
 * @returns {string}
 */
function resolveUrl(path) {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_URL}${cleanPath}`;
}

/**
 * Parse HTTP response with JSON parsing and text fallback
 * @param {Response} res 
 * @returns {Promise<object>}
 */
async function parseResponse(res) {
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = text;
  }

  const headerObj = {};
  if (res.headers && typeof res.headers.forEach === 'function') {
    res.headers.forEach((val, key) => {
      headerObj[key.toLowerCase()] = val;
    });
  }

  return {
    status: res.status,
    ok: res.ok,
    statusText: res.statusText,
    headers: headerObj,
    data,
    body: data,
    text
  };
}

/**
 * Generic HTTP Request helper
 * @param {string} path 
 * @param {object} options 
 * @returns {Promise<object>}
 */
async function request(path, options = {}) {
  const url = resolveUrl(path);
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...options.headers };
  const timeoutMs = options.timeout || 8000;

  let body = options.body;
  if (body !== undefined && body !== null && typeof body === 'object' && !(body instanceof FormData) && !(body instanceof Blob) && !Buffer.isBuffer(body)) {
    if (!headers['Content-Type'] && !headers['content-type']) {
      headers['Content-Type'] = 'application/json';
    }
    body = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal
    });
    clearTimeout(timer);
    return await parseResponse(res);
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      throw new Error(`Request to ${url} timed out after ${timeoutMs}ms`);
    }
    throw err;
  }
}

/**
 * HTTP GET helper
 */
async function get(path, headers = {}) {
  return request(path, { method: 'GET', headers });
}

/**
 * HTTP POST helper
 */
async function post(path, body, headers = {}) {
  return request(path, { method: 'POST', body, headers });
}

/**
 * HTTP PUT helper
 */
async function put(path, body, headers = {}) {
  return request(path, { method: 'PUT', body, headers });
}

/**
 * HTTP DELETE helper
 */
async function del(path, headers = {}) {
  return request(path, { method: 'DELETE', headers });
}

/**
 * HTTP POST Multipart Form Data helper
 * Native fetch automatically sets Content-Type multipart/form-data with proper boundary
 */
async function postMultipart(path, formData, headers = {}) {
  const customHeaders = { ...headers };
  // Delete explicit Content-Type to let fetch add boundary parameter
  delete customHeaders['Content-Type'];
  delete customHeaders['content-type'];

  return request(path, {
    method: 'POST',
    body: formData,
    headers: customHeaders
  });
}

/**
 * Create a mock image Blob for file uploads (GPLX, Image Search)
 */
function createMockImageBlob(filename = 'gplx_mock.jpg', mimeType = 'image/jpeg') {
  // Minimal valid 1x1 JPEG byte stream
  const jpegHeader = Buffer.from([
    0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46,
    0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00,
    0xFF, 0xDB, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06,
    0xFF, 0xC0, 0x00, 0x0B, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01,
    0x01, 0x11, 0x00, 0xFF, 0xC4, 0x00, 0x1F, 0x00, 0x00, 0x01,
    0xFF, 0xDA, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00,
    0xBF, 0x80, 0xFF, 0xD9
  ]);
  return new Blob([jpegHeader], { type: mimeType });
}

/**
 * Probe server availability at BASE_URL
 * @param {string} url 
 * @param {number} timeoutMs 
 * @returns {Promise<boolean>}
 */
async function checkServer(url = BASE_URL, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Check root or cars endpoint
    const target = `${url.replace(/\/+$/, '')}/api/cars`;
    const res = await fetch(target, { method: 'GET', signal: controller.signal });
    clearTimeout(timer);
    return res.status >= 200 && res.status < 600;
  } catch {
    clearTimeout(timer);
    return false;
  }
}

// Cached server status check
let _serverOnlineCache = null;
let _serverOnlineCacheTime = 0;

/**
 * Cached check for server status
 * @param {boolean} forceRefresh 
 * @returns {Promise<boolean>}
 */
async function isServerOnline(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && _serverOnlineCache !== null && (now - _serverOnlineCacheTime < 5000)) {
    return _serverOnlineCache;
  }
  _serverOnlineCache = await checkServer(BASE_URL, 2000);
  _serverOnlineCacheTime = now;
  return _serverOnlineCache;
}

/**
 * Skip a test gracefully if backend server is not reachable
 * Used in individual test hooks when running outside master runner
 */
async function skipIfServerOffline(t) {
  const online = await isServerOnline();
  if (!online) {
    if (t && typeof t.skip === 'function') {
      t.skip(`Skipped: Backend server is not running at ${BASE_URL}`);
    }
    return true;
  }
  return false;
}

// Random & unique data generators
function randomString(length = 8) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let str = '';
  for (let i = 0; i < length; i++) {
    str += chars[Math.floor(Math.random() * chars.length)];
  }
  return str;
}

function uniqueId(prefix = 'test') {
  return `${prefix}_${Date.now()}_${randomString(4)}`;
}

function randomEmail(prefix = 'user') {
  return `${prefix}_${Date.now()}_${randomString(4)}@test.fastcar.vn`;
}

function randomPhone() {
  const prefixes = ['090', '091', '098', '097', '038', '039'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const num = Math.floor(1000000 + Math.random() * 9000000).toString().slice(0, 7);
  return `${p}${num}`;
}

function randomFutureDate(startYear = 2027, endYear = 2039) {
  const year = startYear + Math.floor(Math.random() * (endYear - startYear + 1));
  const month = String(1 + Math.floor(Math.random() * 12)).padStart(2, '0');
  const day = String(1 + Math.floor(Math.random() * 28)).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function randomTimeSlot(startHour = 8, endHour = 18) {
  const hour = String(startHour + Math.floor(Math.random() * (endHour - startHour + 1))).padStart(2, '0');
  const minute = String(Math.floor(Math.random() * 60)).padStart(2, '0');
  return `${hour}:${minute}`;
}

let _cachedCleanupAdminToken = null;

async function cancelBookingForCleanup(bookingId) {
  if (!bookingId) return;
  try {
    if (!_cachedCleanupAdminToken) {
      const admin = await loginAdmin();
      _cachedCleanupAdminToken = admin.token;
    }
    let res = await put(
      `/api/admin/bookings/${bookingId}/status`,
      { status: 'cancelled' },
      authHeaders(_cachedCleanupAdminToken)
    );
    if (res.status === 401) {
      const admin = await loginAdmin();
      _cachedCleanupAdminToken = admin.token;
      await put(
        `/api/admin/bookings/${bookingId}/status`,
        { status: 'cancelled' },
        authHeaders(_cachedCleanupAdminToken)
      );
    }
  } catch {
    // Best-effort cleanup in test teardown
  }
}

/**
 * Authorization header generator
 */
function authHeaders(token) {
  if (!token) return {};
  return { 'Authorization': `Bearer ${token}` };
}

/**
 * Assertion helper: assert exact HTTP status code with diagnostic error
 */
function assertStatus(res, expectedStatus, message = '') {
  const bodyText = typeof res.body === 'object' ? JSON.stringify(res.body) : String(res.text || '');
  assert.equal(
    res.status,
    expectedStatus,
    `${message ? message + ' - ' : ''}Expected HTTP ${expectedStatus}, but received HTTP ${res.status}. Response body: ${bodyText.slice(0, 300)}`
  );
}

/**
 * Assertion helper: validate Circular 78 XML format
 */
function assertXmlCircular78(xmlString) {
  assert.ok(typeof xmlString === 'string', 'Expected XML response to be a string');
  assert.ok(xmlString.trim().length > 50, 'Expected XML content to be non-empty');
  
  // 1. Must have valid XML declaration
  assert.ok(
    xmlString.includes('<?xml') && xmlString.includes('?>'),
    'Expected valid XML declaration (<?xml ... ?>) in Circular 78 invoice'
  );

  // 2. Must have valid root tag according to Thông tư 78
  const isHDon = xmlString.includes('<HDon');
  const isInvoice = xmlString.includes('<Invoice');
  const isInvInvoice = xmlString.includes('<inv:invoice');
  assert.ok(
    isHDon || isInvoice || isInvInvoice,
    'Expected root tag <HDon> or standard Circular 78 invoice tag according to Thông tư 78 format'
  );

  // 3. Verify root tag is properly closed
  if (isHDon) {
    assert.ok(xmlString.includes('</HDon>'), 'Expected matching closing root tag </HDon>');
  } else if (isInvoice) {
    assert.ok(xmlString.includes('</Invoice>'), 'Expected matching closing root tag </Invoice>');
  } else if (isInvInvoice) {
    assert.ok(xmlString.includes('</inv:invoice>'), 'Expected matching closing root tag </inv:invoice>');
  }

  // 4. Verify presence of fiscal tags (<DLHDon>, <TTChung>, <TToan>, or <NDHDon>)
  const hasFiscalTag = (xmlString.includes('<DLHDon') && xmlString.includes('</DLHDon>')) ||
                       (xmlString.includes('<TTChung') && xmlString.includes('</TTChung>')) ||
                       (xmlString.includes('<TToan') && xmlString.includes('</TToan>')) ||
                       (xmlString.includes('<NDHDon') && xmlString.includes('</NDHDon>'));
  assert.ok(
    hasFiscalTag,
    'Expected Circular 78 XML to contain standard fiscal tags (<DLHDon>, <TTChung>, or <TToan>) with matching closing tags'
  );

  // Verify that any opened main fiscal tags have corresponding closing tags
  if (xmlString.includes('<DLHDon>')) {
    assert.ok(xmlString.includes('</DLHDon>'), 'Expected matching closing tag </DLHDon>');
  }
  if (xmlString.includes('<TTChung>')) {
    assert.ok(xmlString.includes('</TTChung>'), 'Expected matching closing tag </TTChung>');
  }
  if (xmlString.includes('<TToan>')) {
    assert.ok(xmlString.includes('</TToan>'), 'Expected matching closing tag </TToan>');
  }

  // 5. Verify presence of tax identifiers (MST) or currency (VND)
  const hasTaxId = xmlString.includes('MST') || xmlString.includes('MaSoThue');
  const hasCurrency = xmlString.includes('VND') || xmlString.includes('DVTTe') || xmlString.includes('DVTiente');
  assert.ok(
    hasTaxId || hasCurrency,
    'Expected Circular 78 XML to contain tax identifiers (MST/MaSoThue) or currency (VND)'
  );
}

/**
 * Helper to register a new user and verify OTP to obtain a valid JWT token
 */
async function registerAndVerifyUser(overrides = {}) {
  const email = overrides.email || randomEmail('customer');
  const phone = overrides.phone || randomPhone();
  const password = overrides.password || 'Customer@123';
  const full_name = overrides.full_name || 'Khách Hàng Thử Nghiệm';

  // 1. Register
  const regRes = await post('/api/auth/register', { full_name, email, phone, password });
  assert.ok(regRes.status === 200 || regRes.status === 201, `Registration failed with status ${regRes.status}`);

  // Retrieve OTP code
  const code = (regRes.data && regRes.data.dev_otp) || '123456';

  // 2. Verify OTP
  const verifyRes = await post('/api/auth/verify-otp', { identifier: email, code });
  assert.equal(verifyRes.status, 200, `OTP verification failed with status ${verifyRes.status}`);

  const token = verifyRes.data.token || (verifyRes.data.user && verifyRes.data.user.token);
  const user = verifyRes.data.user || {};

  return {
    token,
    user,
    email,
    phone,
    password,
    full_name
  };
}

/**
 * Helper to perform full Admin login including 2FA challenge
 */
async function loginAdmin(email = ADMIN_EMAIL, password = ADMIN_PASSWORD, totp = ADMIN_TOTP) {
  // Step 1: Initial Login
  const loginRes = await post('/api/auth/login', { identifier: email, password });
  
  if (loginRes.status === 200 && loginRes.data.token && !loginRes.data.require_2fa) {
    // Direct admin login without 2FA
    return {
      token: loginRes.data.token,
      user: loginRes.data.user
    };
  }

  assert.equal(loginRes.status, 200, `Admin initial login failed with status ${loginRes.status}`);
  
  // Step 2: Handle 2FA challenge if required
  if (loginRes.data.require_2fa) {
    const tempToken = loginRes.data.temp_token;
    assert.ok(tempToken, 'Expected temp_token in 2FA challenge response');

    const verify2faRes = await post('/api/auth/verify-2fa', {
      temp_token: tempToken,
      totp_code: totp
    });

    assert.equal(verify2faRes.status, 200, `Admin 2FA verification failed with status ${verify2faRes.status}`);
    return {
      token: verify2faRes.data.token,
      user: verify2faRes.data.user
    };
  }

  return {
    token: loginRes.data.token,
    user: loginRes.data.user
  };
}

module.exports = {
  // Configuration
  BASE_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ADMIN_TOTP,

  // HTTP methods
  request,
  get,
  post,
  put,
  del,
  delete: del,
  postMultipart,

  // Utilities
  resolveUrl,
  parseResponse,
  createMockImageBlob,
  checkServer,
  isServerOnline,
  skipIfServerOffline,

  // Generators
  randomString,
  uniqueId,
  randomEmail,
  randomPhone,
  randomFutureDate,
  randomTimeSlot,
  cancelBookingForCleanup,

  // Auth Helpers
  authHeaders,
  registerAndVerifyUser,
  loginAdmin,

  // Assertions
  assert,
  assertStatus,
  assertXmlCircular78
};
