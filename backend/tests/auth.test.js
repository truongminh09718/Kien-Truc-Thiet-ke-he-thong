const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app.js');
const { getDb, initDatabase, closeDb } = require('../src/config/database.js');
const { seedDatabase } = require('../src/seed/seedData.js');

let server;
let baseUrl;

before(async () => {
  // Ensure DB initialized and seeded in test mode
  process.env.NODE_ENV = 'test';
  const db = getDb();
  initDatabase(db);
  seedDatabase(db);

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://localhost:${port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  closeDb();
});

describe('FastCar Auth API Suite (FR01, FR02, RBAC)', () => {
  let adminTempToken = null;
  let adminFullToken = null;
  let customerToken = null;

  describe('1. User Registration & OTP Simulation (FR01)', () => {
    const testEmail = `cust_${Date.now()}@fastcar.test`;
    const testPhone = '0987' + Math.floor(100000 + Math.random() * 900000);
    let devOtp = null;

    test('POST /api/auth/register - Successfully registers user and returns dev_otp', async () => {
      const res = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: 'Nguyen Van A',
          email: testEmail,
          phone: testPhone,
          password: 'Password@123'
        })
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(data.dev_otp);
      assert.strictEqual(data.dev_otp.length, 6);
      devOtp = data.dev_otp;
    });

    test('POST /api/auth/register - Rejects missing fields with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'incomplete@test.com' })
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/register - Rejects malformed email with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: 'Bad Email',
          email: 'not-an-email',
          phone: '0901234567',
          password: 'Password@123'
        })
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/register - Rejects duplicate email/phone with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: 'Duplicate User',
          email: testEmail,
          phone: testPhone,
          password: 'Password@123'
        })
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/verify-otp - Successfully verifies OTP and returns JWT token', async () => {
      const res = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: testEmail, code: devOtp })
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(data.token);
      assert.strictEqual(data.user.email, testEmail);
      assert.strictEqual(data.user.role, 'customer');
    });

    test('POST /api/auth/verify-otp - Replay protection: Re-verifying used OTP returns 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: testEmail, code: devOtp })
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/verify-otp - Rejects incorrect OTP code with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: testEmail, code: '000000' })
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/verify-otp - Rejects missing parameters with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/verify-otp - Cross-identifier OTP replay blocked (verifying via phone after email returns 400)', async () => {
      const crossEmail = `cross_${Date.now()}@fastcar.test`;
      const crossPhone = '0977' + Math.floor(100000 + Math.random() * 900000);
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: 'Cross Replay Tester',
          email: crossEmail,
          phone: crossPhone,
          password: 'Password@123'
        })
      });
      assert.strictEqual(regRes.status, 200);
      const regData = await regRes.json();
      const code = regData.dev_otp;

      // 1st verification with email -> 200 OK
      const verifyEmailRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: crossEmail, code })
      });
      assert.strictEqual(verifyEmailRes.status, 200);

      // 2nd verification with phone and same code -> 400 Bad Request
      const verifyPhoneRes = await fetch(`${baseUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: crossPhone, code })
      });
      assert.strictEqual(verifyPhoneRes.status, 400);
      const phoneData = await verifyPhoneRes.json();
      assert.strictEqual(phoneData.success, false);
    });
  });

  describe('2. Login & 2FA Challenge Gating (FR02)', () => {
    test('POST /api/auth/login - Rejects invalid password with 401', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'admin@fastcar.vn', password: 'WrongPassword' })
      });
      assert.strictEqual(res.status, 401);
    });

    test('POST /api/auth/login - Rejects non-existent user with 401', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'unknown_user_999@test.com', password: 'Password@123' })
      });
      assert.strictEqual(res.status, 401);
    });

    test('POST /api/auth/login - Rejects missing parameters with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'admin@fastcar.vn' })
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/login - Admin account triggers 2FA gating (returns require_2fa and temp_token)', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'admin@fastcar.vn', password: 'Admin@123456' })
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.require_2fa, true);
      assert.ok(data.temp_token);
      assert.strictEqual(data.token, undefined); // Full token must NOT be leaked
      adminTempToken = data.temp_token;
    });

    test('POST /api/auth/verify-2fa - Rejects invalid TOTP code with 401', async () => {
      const res = await fetch(`${baseUrl}/api/auth/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temp_token: adminTempToken, totp_code: '999999' })
      });
      assert.strictEqual(res.status, 401);
    });

    test('POST /api/auth/verify-2fa - Rejects missing parameters with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/verify-2fa - Successfully verifies TOTP and returns full admin JWT', async () => {
      const res = await fetch(`${baseUrl}/api/auth/verify-2fa`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temp_token: adminTempToken, totp_code: '123456' })
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.token);
      assert.strictEqual(data.user.role, 'admin');
      adminFullToken = data.token;
    });

    test('POST /api/auth/login - Standard customer login returns direct token without 2FA', async () => {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'customer@gmail.com', password: 'Customer@123' })
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.token);
      assert.strictEqual(data.require_2fa, undefined);
      assert.strictEqual(data.user.role, 'customer');
      customerToken = data.token;
    });

    test('GET /api/auth/me - Authenticates valid admin token', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${adminFullToken}` }
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.user.role, 'admin');
      assert.strictEqual(data.user.email, 'admin@fastcar.vn');
    });

    test('GET /api/auth/me - Rejects temp_token with 401 REQUIRE_2FA (Prevents 2FA Gating Bypass)', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${adminTempToken}` }
      });
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.success, false);
      assert.strictEqual(data.code, 'REQUIRE_2FA');
    });
  });

  describe('3. Social & Biometrics Mock Authentication (FR01, FR02)', () => {
    test('POST /api/auth/social-login - Provisions new Google user and returns token', async () => {
      const res = await fetch(`${baseUrl}/api/auth/social-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'google',
          email: 'google_user@gmail.com',
          name: 'Google VIP Customer'
        })
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.ok(data.token);
      assert.strictEqual(data.user.email, 'google_user@gmail.com');
      assert.strictEqual(data.user.role, 'customer');
    });

    test('POST /api/auth/social-login - Rejects invalid provider with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/social-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'invalid_provider', email: 'test@invalid.com' })
      });
      assert.strictEqual(res.status, 400);
    });

    test('POST /api/auth/social-login - Rejects takeover of admin account with 403 Forbidden', async () => {
      const res = await fetch(`${baseUrl}/api/auth/social-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'google', email: 'admin@fastcar.vn', name: 'Fake Admin' })
      });
      assert.strictEqual(res.status, 403);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    test('POST /api/auth/biometrics/mock - Customer login succeeds with direct JWT token', async () => {
      const res = await fetch(`${baseUrl}/api/auth/biometrics/mock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: 3, biometric_token: 'bio_valid_faceid_signature' })
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.token);
      assert.strictEqual(data.user.id, 3);
      assert.strictEqual(data.user.role, 'customer');
    });

    test('POST /api/auth/biometrics/mock - Admin account enforces 2FA gating (returns require_2fa and temp_token)', async () => {
      const res = await fetch(`${baseUrl}/api/auth/biometrics/mock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: 1, biometric_token: 'bio_valid_faceid_signature' })
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.require_2fa, true);
      assert.ok(data.temp_token);
      assert.strictEqual(data.token, undefined); // Full token must not be leaked
    });

    test('POST /api/auth/biometrics/mock - Rejects invalid biometric token with 401', async () => {
      const res = await fetch(`${baseUrl}/api/auth/biometrics/mock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: 1, biometric_token: 'invalid_token' })
      });
      assert.strictEqual(res.status, 401);
    });

    test('POST /api/auth/biometrics/mock - Rejects missing parameters with 400', async () => {
      const res = await fetch(`${baseUrl}/api/auth/biometrics/mock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.strictEqual(res.status, 400);
    });
  });

  describe('4. Protected Routes & RBAC Middleware Enforcement', () => {
    test('GET /api/auth/me - Rejects requests without Authorization header with 401', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`);
      assert.strictEqual(res.status, 401);
    });

    test('GET /api/auth/me - Rejects malformed / tampered token with 401', async () => {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: 'Bearer tampered.invalid.jwt.token' }
      });
      assert.strictEqual(res.status, 401);
    });

    test('GET /api/auth/admin-check - Regular customer token receives 403 Forbidden', async () => {
      const res = await fetch(`${baseUrl}/api/auth/admin-check`, {
        headers: { Authorization: `Bearer ${customerToken}` }
      });
      assert.strictEqual(res.status, 403);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    test('GET /api/auth/admin-check - Admin token receives 200 OK', async () => {
      const res = await fetch(`${baseUrl}/api/auth/admin-check`, {
        headers: { Authorization: `Bearer ${adminFullToken}` }
      });
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.role, 'admin');
    });

    test('GET /api/auth/admin-check - Intermediate 2FA temp_token receives 401 Unauthorized', async () => {
      const res = await fetch(`${baseUrl}/api/auth/admin-check`, {
        headers: { Authorization: `Bearer ${adminTempToken}` }
      });
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.code, 'REQUIRE_2FA');
    });

    test('GET /api/health - Returns 200 and ok status', async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.status, 'ok');
      assert.strictEqual(data.service, 'FastCar API');
    });

    test('GET /api/nonexistent - Returns 404 for unknown route', async () => {
      const res = await fetch(`${baseUrl}/api/nonexistent`);
      assert.strictEqual(res.status, 404);
      const data = await res.json();
      assert.strictEqual(data.code, 'NOT_FOUND');
    });
  });

  describe('5. Database Seeding Idempotency Verification', () => {
    test('seedDatabase() can be run repeatedly without constraint errors', () => {
      const db = getDb();
      assert.doesNotThrow(() => {
        seedDatabase(db);
        seedDatabase(db);
      });
    });
  });
});
