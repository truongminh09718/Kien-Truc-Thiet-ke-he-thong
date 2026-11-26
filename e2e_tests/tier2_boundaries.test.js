/**
 * Tier 2: Boundary & Corner Cases E2E Tests
 * Mucardi FastCar Vietnam - Automated Opaque-box Test Suite
 *
 * Covers >= 16 boundary, negative, and edge-case scenarios checking strict HTTP status codes
 */

const { test, describe } = require('node:test');
const {
  get,
  post,
  put,
  del,
  randomEmail,
  randomPhone,
  randomFutureDate,
  randomTimeSlot,
  cancelBookingForCleanup,
  uniqueId,
  authHeaders,
  registerAndVerifyUser,
  loginAdmin,
  skipIfServerOffline,
  assert,
  assertStatus,
  assertXmlCircular78,
  ADMIN_EMAIL,
  ADMIN_PASSWORD
} = require('./utils');

describe('Tier 2: Boundary & Corner Cases', () => {

  // ==========================================
  // Auth Boundary Tests (B01 - B09)
  // ==========================================

  test('B01: Register with malformed email (expects 400 Bad Request)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const res = await post('/api/auth/register', {
      full_name: 'Nguyễn Lỗi',
      email: 'not-a-valid-email-format',
      phone: randomPhone(),
      password: 'ValidPassword123!'
    });

    assertStatus(res, 400, 'Registering with malformed email must fail with 400');
  });

  test('B02: Register with missing required fields (expects 400 Bad Request)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Missing password and full_name
    const res = await post('/api/auth/register', {
      email: randomEmail('missing_fields')
    });

    assertStatus(res, 400, 'Registering with missing required fields must return 400');
  });

  test('B03: Verify OTP with invalid 6-digit code (expects 400 Bad Request)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const email = randomEmail('invalid_otp');
    await post('/api/auth/register', {
      full_name: 'Trần Văn Sai',
      email,
      phone: randomPhone(),
      password: 'Password@123'
    });

    // Provide completely incorrect OTP code
    const res = await post('/api/auth/verify-otp', {
      identifier: email,
      code: '000000'
    });

    assert.ok(
      res.status === 400 || res.status === 401,
      `Expected 400 or 401 for invalid OTP, received ${res.status}`
    );
  });

  test('B04: Verify OTP with non-existent identifier / expired code (expects 400/404)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const nonExistentEmail = `ghost_user_${Date.now()}@nonexistent.domain.vn`;
    const res = await post('/api/auth/verify-otp', {
      identifier: nonExistentEmail,
      code: '123456'
    });

    assert.ok(
      res.status === 400 || res.status === 404,
      `Expected 400 or 404 for non-existent identifier, received ${res.status}`
    );
  });

  test('B05: Login with wrong password (expects 401 Unauthorized)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const { email } = await registerAndVerifyUser();
    const res = await post('/api/auth/login', {
      identifier: email,
      password: 'CompletelyWrongPassword!999'
    });

    assertStatus(res, 401, 'Login with incorrect password must return 401 Unauthorized');
  });

  test('B06: 2FA verification with invalid TOTP code (expects 401 Unauthorized)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const loginRes = await post('/api/auth/login', {
      identifier: ADMIN_EMAIL,
      password: ADMIN_PASSWORD
    });

    if (loginRes.data && loginRes.data.require_2fa) {
      const tempToken = loginRes.data.temp_token;
      const verifyRes = await post('/api/auth/verify-2fa', {
        temp_token: tempToken,
        totp_code: '999999' // Invalid TOTP
      });

      assertStatus(verifyRes, 401, '2FA verification with invalid TOTP code must return 401 Unauthorized');
    } else {
      // If direct login, test verify-2fa with invalid dummy temp_token
      const verifyRes = await post('/api/auth/verify-2fa', {
        temp_token: 'fake_temp_token_invalid',
        totp_code: '999999'
      });
      assert.ok(
        verifyRes.status === 400 || verifyRes.status === 401,
        `Expected 400 or 401 for invalid 2FA token, got ${verifyRes.status}`
      );
    }
  });

  test('B07: Biometrics login with invalid biometric token (expects 401 Unauthorized)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const res = await post('/api/auth/biometrics/mock', {
      user_id: 1,
      biometric_token: 'forged_fake_biometric_signature_xyz'
    });

    assert.ok(
      res.status === 401 || res.status === 400,
      `Expected 401 or 400 for forged biometric token, got ${res.status}`
    );
  });

  test('B08: Access protected user endpoint without JWT (expects 401 Unauthorized)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Attempting to post an order or get invoice without Authorization header
    const res = await post('/api/orders', {
      items: [{ car_id: 1, quantity: 1, price: 1000000 }]
    }, {}); // empty headers

    assertStatus(res, 401, 'Accessing protected endpoint without token must return 401 Unauthorized');
  });

  test('B09: Access admin endpoint with regular customer token (expects 403 Forbidden)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const customer = await registerAndVerifyUser();
    const res = await get('/api/admin/analytics/revenue', authHeaders(customer.token));

    assertStatus(res, 403, 'Customer token accessing admin route must return 403 Forbidden');
  });

  // ==========================================
  // Booking Boundaries (B10, B11)
  // ==========================================

  test('B10: Booking collision prevention (expects 409 Conflict with suggested alternate slots)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Dynamically generate random targetDate and unique time slot to prevent collision on rerun
    const targetDate = randomFutureDate();
    const targetSlot = randomTimeSlot();
    const carId = 1;

    const bookingPayload = {
      car_id: carId,
      location_type: 'showroom',
      showroom_id: 1,
      booking_date: targetDate,
      time_slot: targetSlot,
      customer_name: 'Khách Đặt Đầu',
      customer_phone: randomPhone(),
      customer_email: randomEmail('booking1'),
      license_file: 'gplx1.jpg'
    };

    let firstBookingId = null;
    try {
      // First booking reservation
      const firstRes = await post('/api/bookings', bookingPayload);
      assert.ok(firstRes.status === 200 || firstRes.status === 201, 'Initial booking should succeed');
      firstBookingId = firstRes.data.id || (firstRes.data.data && firstRes.data.data.id) || null;

      // Second booking reservation on EXACT same car, date and time slot
      const secondPayload = {
        ...bookingPayload,
        customer_name: 'Khách Đặt Trùng',
        customer_phone: randomPhone(),
        customer_email: randomEmail('booking2')
      };

      const conflictRes = await post('/api/bookings', secondPayload);
      assertStatus(conflictRes, 409, 'Booking same car at same time slot must return 409 Conflict');

      // Assert suggested alternate slots are provided
      assert.ok(conflictRes.data, 'Conflict response should have body');
      const hasSuggestions = conflictRes.data.suggested_slots || conflictRes.data.alternate_slots || conflictRes.data.message;
      assert.ok(hasSuggestions, 'Expected suggested alternate slots or explanation message in 409 response');
    } finally {
      await cancelBookingForCleanup(firstBookingId);
    }
  });

  test('B11: Booking with missing required fields or invalid phone number (expects 400 Bad Request)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Invalid phone number and missing date
    const invalidPayload = {
      car_id: 1,
      customer_name: 'Khách Thiếu Dữ Liệu',
      customer_phone: '123' // Invalid phone format
    };

    const res = await post('/api/bookings', invalidPayload);
    assertStatus(res, 400, 'Booking with invalid parameters must return 400 Bad Request');
  });

  // ==========================================
  // AI & Search Boundaries (B12, B13)
  // ==========================================

  test('B12: Voice search with empty query / unrecognized text (expects graceful empty fallback or 400)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const res = await post('/api/ai/voice-search', { speech_text: '' });
    assert.ok(
      res.status === 400 || (res.status === 200 && Array.isArray(res.data.matched_cars) && res.data.matched_cars.length === 0),
      `Expected 400 or 200 with empty results for empty speech_text, received ${res.status}`
    );
  });

  test('B13: Image search with invalid mime type / empty payload (expects 400 Bad Request)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const res = await post('/api/ai/image-search', {});
    assertStatus(res, 400, 'Image search with empty payload must return 400 Bad Request');
  });

  // ==========================================
  // Comparison & Review Boundaries (B14, B15)
  // ==========================================

  test('B14: Compare cars with invalid or non-existent IDs (expects 404, 400, or error in body)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const res = await get('/api/cars/compare?ids=999999,999998');
    if (res.status === 200) {
      assert.ok(
        res.data && (res.data.error || res.data.message),
        'If HTTP 200 is returned for non-existent IDs, res.data.error or message must be present'
      );
    } else {
      assert.ok(
        res.status === 404 || res.status === 400,
        `Expected 404 Not Found or 400 Bad Request for non-existent IDs, received HTTP ${res.status}`
      );
    }
  });

  test('B15: Submit review with rating outside bounds (e.g. 0 or 6 stars) (expects 400 Bad Request)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const user = await registerAndVerifyUser();
    const headers = authHeaders(user.token);

    // Rating 0 (below 1 star)
    const resLow = await post('/api/cars/1/reviews', {
      rating: 0,
      title: 'Quá tệ',
      comment: 'Không hợp lệ'
    }, headers);
    assertStatus(resLow, 400, 'Submitting 0 stars rating must return 400 Bad Request');

    // Rating 6 (above 5 stars)
    const resHigh = await post('/api/cars/1/reviews', {
      rating: 6,
      title: 'Quá tuyệt',
      comment: 'Vượt quá giới hạn sao'
    }, headers);
    assertStatus(resHigh, 400, 'Submitting 6 stars rating must return 400 Bad Request');
  });

  // ==========================================
  // E-Invoicing Boundaries (B16, B17)
  // ==========================================

  test('B16: Export invoice for non-existent order ID (expects 404 Not Found)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const user = await registerAndVerifyUser();
    const res = await get('/api/invoices/9999999/xml', authHeaders(user.token));

    assertStatus(res, 404, 'Exporting invoice for non-existent order must return 404 Not Found');
  });

  test('B17: Cross-user unauthorized invoice access boundary (expects 403 Forbidden or 404 Not Found)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Customer A creates an order
    const customerA = await registerAndVerifyUser();
    const orderRes = await post('/api/orders', {
      items: [{ car_id: 1, quantity: 1, price: 1500000000 }],
      payment_method: 'bank_transfer',
      shipping_address: 'Hồ Chí Minh',
      customer_name: customerA.full_name,
      customer_phone: customerA.phone,
      customer_email: customerA.email
    }, authHeaders(customerA.token));
    const orderId = orderRes.data.id || (orderRes.data.order && orderRes.data.order.id) || 1;

    // Customer B (different user) attempts to access Customer A's invoice XML
    const customerB = await registerAndVerifyUser();
    const unauthorizedRes = await get(`/api/invoices/${orderId}/xml`, authHeaders(customerB.token));

    assert.ok(
      unauthorizedRes.status === 403 || unauthorizedRes.status === 404,
      `Unauthorized cross-user invoice access must return 403 Forbidden or 404 Not Found, received HTTP ${unauthorizedRes.status}`
    );
  });

  // ==========================================
  // Adversarial Hardening (B18, B19)
  // ==========================================

  test('B18: Duplicate user registration with same email (expects 400 or 409)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const email = randomEmail('duplicate_user');
    const firstRes = await post('/api/auth/register', {
      full_name: 'Người dùng 1',
      email,
      phone: randomPhone(),
      password: 'Password123!'
    });
    assert.ok(firstRes.status === 200 || firstRes.status === 201, 'First registration should succeed');

    const duplicateRes = await post('/api/auth/register', {
      full_name: 'Người dùng Trùng Email',
      email,
      phone: randomPhone(),
      password: 'Password123!'
    });

    assert.ok(
      duplicateRes.status === 400 || duplicateRes.status === 409,
      `Expected 400 or 409 for duplicate email registration, got ${duplicateRes.status}`
    );
  });

  test('B19: Tampered JWT token access (expects 401 Unauthorized)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const tamperedHeaders = {
      'Authorization': 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.tampered_payload_data.fake_signature'
    };

    const res = await get('/api/invoices/1/pdf', tamperedHeaders);
    assertStatus(res, 401, 'Tampered JWT token must be rejected with 401 Unauthorized');
  });

});
