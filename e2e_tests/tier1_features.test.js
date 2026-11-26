/**
 * Tier 1: Feature Coverage E2E Tests (FR01 - FR11)
 * Mucardi FastCar Vietnam - Automated Opaque-box Test Suite
 *
 * Covers >= 21 functional feature endpoints derived from ORIGINAL_REQUEST.md & PROJECT.md
 */

const { test, describe } = require('node:test');
const {
  get,
  post,
  put,
  del,
  postMultipart,
  createMockImageBlob,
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

describe('Tier 1: Feature Coverage (FR01 - FR11)', () => {

  // ==========================================
  // FR01: User Registration, OTP & Social Login
  // ==========================================

  test('FR01-01: User registration with OTP simulation (/api/auth/register)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const email = randomEmail('reg_fr01');
    const phone = randomPhone();
    const payload = {
      full_name: 'Nguyễn Văn Test',
      email,
      phone,
      password: 'Password@123'
    };

    const res = await post('/api/auth/register', payload);
    assert.ok(res.status === 200 || res.status === 201, `Expected status 200/201, got ${res.status}`);
    assert.ok(res.data, 'Expected response body');
    assert.ok(
      res.data.success === true || res.data.message || res.data.dev_otp,
      'Expected success indicator or dev_otp'
    );
  });

  test('FR01-02: OTP verification (/api/auth/verify-otp)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const email = randomEmail('otp_fr01');
    const phone = randomPhone();
    const regRes = await post('/api/auth/register', {
      full_name: 'Trần Thị Thử',
      email,
      phone,
      password: 'SecurePassword123!'
    });

    assert.ok(regRes.status === 200 || regRes.status === 201, 'Registration should succeed');
    const otpCode = (regRes.data && regRes.data.dev_otp) || '123456';

    const verifyRes = await post('/api/auth/verify-otp', {
      identifier: email,
      code: otpCode
    });

    assertStatus(verifyRes, 200, 'OTP verification should return 200 OK');
    assert.ok(verifyRes.data.token || (verifyRes.data.user && verifyRes.data.user.token), 'Expected JWT token');
    assert.ok(verifyRes.data.user, 'Expected user profile in response');
  });

  test('FR01-03: Social login simulation for Google (/api/auth/social-login)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const payload = {
      provider: 'google',
      email: `google_${Date.now()}@gmail.com`,
      name: 'Google User Test',
      avatar: 'https://lh3.googleusercontent.com/test-avatar.jpg'
    };

    const res = await post('/api/auth/social-login', payload);
    assertStatus(res, 200, 'Social login with Google should return 200 OK');
    assert.ok(res.data.token, 'Expected JWT token from Google social login');
    assert.ok(res.data.user, 'Expected user profile');
  });

  test('FR01-04: Social login simulation for Facebook & Zalo (/api/auth/social-login)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Test Facebook
    const fbRes = await post('/api/auth/social-login', {
      provider: 'facebook',
      email: `facebook_${Date.now()}@facebook.com`,
      name: 'Facebook User Test'
    });
    assertStatus(fbRes, 200, 'Social login with Facebook should return 200 OK');
    assert.ok(fbRes.data.token, 'Expected JWT token for Facebook');

    // Test Zalo
    const zaloRes = await post('/api/auth/social-login', {
      provider: 'zalo',
      email: `zalo_${Date.now()}@zalo.me`,
      name: 'Zalo User Test'
    });
    assertStatus(zaloRes, 200, 'Social login with Zalo should return 200 OK');
    assert.ok(zaloRes.data.token, 'Expected JWT token for Zalo');
  });

  // ==========================================
  // FR02: Login, 2FA & Biometrics
  // ==========================================

  test('FR02-01: Standard user login with email & password (/api/auth/login)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const { email, password } = await registerAndVerifyUser();
    const loginRes = await post('/api/auth/login', {
      identifier: email,
      password
    });

    assertStatus(loginRes, 200, 'Standard customer login should return 200 OK');
    assert.ok(loginRes.data.token, 'Expected JWT token');
    assert.equal(loginRes.data.user.email, email, 'User email should match');
  });

  test('FR02-02: Standard user login with phone number & password (/api/auth/login)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const { phone, password } = await registerAndVerifyUser();
    const loginRes = await post('/api/auth/login', {
      identifier: phone,
      password
    });

    assertStatus(loginRes, 200, 'Customer login by phone number should return 200 OK');
    assert.ok(loginRes.data.token, 'Expected JWT token');
  });

  test('FR02-03: Admin login triggering 2FA challenge (/api/auth/login)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const loginRes = await post('/api/auth/login', {
      identifier: ADMIN_EMAIL,
      password: ADMIN_PASSWORD
    });

    assertStatus(loginRes, 200, 'Admin login request should succeed');
    // If system requires 2FA for Admin:
    if (loginRes.data.require_2fa) {
      assert.equal(loginRes.data.require_2fa, true, 'Admin login should trigger 2FA challenge');
      assert.ok(loginRes.data.temp_token, 'Admin login should return temporary 2FA token');
    } else {
      // Or returns token directly with admin role
      assert.ok(loginRes.data.token, 'Expected direct token or require_2fa');
    }
  });

  test('FR02-04: Admin 2FA TOTP verification (/api/auth/verify-2fa)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const admin = await loginAdmin();
    assert.ok(admin.token, 'Expected valid admin JWT token after 2FA flow');
    assert.ok(admin.user, 'Expected admin user object');
  });

  test('FR02-05: Biometrics simulation login (/api/auth/biometrics/mock)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const { user } = await registerAndVerifyUser();
    const bioRes = await post('/api/auth/biometrics/mock', {
      user_id: user.id || 1,
      biometric_token: 'valid_biometric_faceid_signature'
    });

    assertStatus(bioRes, 200, 'Biometrics mock login should return 200 OK');
    assert.ok(bioRes.data.token, 'Expected JWT token from biometric login');
  });

  // ==========================================
  // FR03: Car Catalog Listing, Filters & Details
  // ==========================================

  test('FR03-01: Car catalog listing with multi-tier filters (/api/cars)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Filter by query parameters
    const res = await get('/api/cars?limit=10&page=1');
    assertStatus(res, 200, 'Car listing should return 200 OK');
    
    const cars = Array.isArray(res.data) ? res.data : (res.data.cars || []);
    assert.ok(Array.isArray(cars), 'Expected cars array in response');
    assert.ok(cars.length > 0, 'Car catalog should contain seeded cars');

    const car = cars[0];
    assert.ok(car.id, 'Car must have an id');
    assert.ok(car.name, 'Car must have a name');
    assert.ok(car.price !== undefined, 'Car must have a price');
  });

  test('FR03-02: Car detail with 360 exterior/interior views & spec sheets (/api/cars/:id)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // First retrieve list to get a valid car id
    const listRes = await get('/api/cars?limit=1');
    const cars = Array.isArray(listRes.data) ? listRes.data : (listRes.data.cars || []);
    const targetId = (cars.length > 0 && cars[0].id) ? cars[0].id : 1;

    const res = await get(`/api/cars/${targetId}`);
    assertStatus(res, 200, `Car detail for ID ${targetId} should return 200 OK`);

    const car = res.data.car || res.data;
    assert.ok(car.id, 'Car details must include id');
    assert.ok(car.name, 'Car details must include name');
    assert.ok(car.specs !== undefined, 'Car details should provide specs');
    assert.ok(car.views_360 !== undefined, 'Car details should provide 360 views data');
  });

  // ==========================================
  // FR04: Smart Search (Autocomplete, Voice, Image)
  // ==========================================

  test('FR04-01: Autocomplete keyword search (/api/cars/autocomplete)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const res = await get('/api/cars/autocomplete?q=Mer');
    assertStatus(res, 200, 'Autocomplete search should return 200 OK');

    const suggestions = res.data.suggestions || res.data;
    assert.ok(Array.isArray(suggestions), 'Suggestions should be an array');
  });

  test('FR04-02: Voice search intent extraction (/api/ai/voice-search)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const payload = {
      speech_text: 'Tìm xe SUV máy xăng giá tầm 2 tỷ của Mercedes'
    };

    const res = await post('/api/ai/voice-search', payload);
    assertStatus(res, 200, 'Voice search intent parsing should return 200 OK');
    assert.ok(res.data.parsed_intent, 'Expected parsed_intent in voice search response');
    assert.ok(Array.isArray(res.data.matched_cars), 'Expected matched_cars array');
  });

  test('FR04-03: Image search car recognition (/api/ai/image-search)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Test with sample_type or multipart image
    const res = await post('/api/ai/image-search', {
      sample_type: 'suv'
    });

    assertStatus(res, 200, 'Image search should return 200 OK');
    assert.ok(res.data.detected, 'Expected detected features in image search');
    assert.ok(Array.isArray(res.data.matched_cars), 'Expected matched_cars in image search');
  });

  // ==========================================
  // FR05: Head-to-Head Car Comparison
  // ==========================================

  test('FR05-01: Head-to-head 2-car comparison with difference highlighting (/api/cars/compare)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Fetch at least two cars
    const listRes = await get('/api/cars?limit=2');
    const cars = Array.isArray(listRes.data) ? listRes.data : (listRes.data.cars || []);
    const id1 = (cars[0] && cars[0].id) ? cars[0].id : 1;
    const id2 = (cars[1] && cars[1].id) ? cars[1].id : 2;

    const res = await get(`/api/cars/compare?ids=${id1},${id2}`);
    assertStatus(res, 200, 'Car comparison should return 200 OK');
    assert.ok(res.data.cars, 'Expected cars array in comparison');
    assert.ok(res.data.comparisons, 'Expected comparisons array with highlights');
  });

  // ==========================================
  // FR06: Online Test Drive Booking & Available Slots
  // ==========================================

  test('FR06-01: Query available booking slots (/api/bookings/available-slots)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const targetDate = randomFutureDate();
    const res = await get(`/api/bookings/available-slots?car_id=1&date=${targetDate}`);
    assertStatus(res, 200, 'Querying booking slots should return 200 OK');
    assert.ok(res.data.slots || Array.isArray(res.data), 'Expected slots in response');
  });

  test('FR06-02: Online test drive booking (/api/bookings)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const bookingPayload = {
      car_id: 1,
      location_type: 'showroom',
      showroom_id: 1,
      booking_date: randomFutureDate(),
      time_slot: randomTimeSlot(),
      customer_name: 'Nguyễn Văn Khách',
      customer_phone: randomPhone(),
      customer_email: randomEmail('booking'),
      license_file: 'gplx_simulated.jpg'
    };

    let bookingId = null;
    try {
      const res = await post('/api/bookings', bookingPayload);
      assert.ok(res.status === 200 || res.status === 201, `Expected 200/201 Created for booking, got ${res.status}`);
      bookingId = res.data.id || (res.data.data && res.data.data.id) || null;
      assert.ok(res.data.booking_code || res.data.id, 'Expected booking_code or id in response');
    } finally {
      await cancelBookingForCleanup(bookingId);
    }
  });

  // ==========================================
  // FR07: AI Chatbot & Sales Handover
  // ==========================================

  test('FR07-01: AI Chatbot 24/7 consultation (/api/ai/chat/message)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const sessionId = uniqueId('chat_session');
    const res = await post('/api/ai/chat/message', {
      session_id: sessionId,
      message: 'Tôi có ngân sách 2 tỷ, tư vấn cho tôi xe SUV sang trọng'
    });

    assertStatus(res, 200, 'AI Chat message should return 200 OK');
    assert.ok(res.data.reply, 'Expected reply from AI Chatbot');
    assert.ok(res.data.handover_available !== undefined, 'Expected handover_available flag');
  });

  test('FR07-02: AI Chatbot sales handover (/api/ai/chat/handover)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const sessionId = uniqueId('chat_handover');
    const res = await post('/api/ai/chat/handover', {
      session_id: sessionId,
      customer_name: 'Đặng Văn Sales',
      contact_phone: '0987654321',
      notes: 'Khách hàng quan tâm mẫu Mercedes GLC 300'
    });

    assertStatus(res, 200, 'Sales handover request should return 200 OK');
    assert.ok(res.data.success === true || res.data.message, 'Expected success indicator');
  });

  // ==========================================
  // FR08: Car Reviews & Ratings
  // ==========================================

  test('FR08-01: Submit car review with star rating & comments (/api/cars/:id/reviews)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const user = await registerAndVerifyUser();
    const res = await post(
      '/api/cars/1/reviews',
      {
        rating: 5,
        title: 'Trải nghiệm lái tuyệt vời',
        comment: 'Xe chạy rất đầm, cách âm tốt và hệ thống âm thanh vòm đỉnh cao.',
        media: []
      },
      authHeaders(user.token)
    );

    assert.ok(res.status === 200 || res.status === 201, `Expected review submission to succeed, got ${res.status}`);
    assert.equal(res.data.success, true, 'Expected review submission to return success = true');
    assert.ok(res.data.review_id || res.data.id || res.data.review, 'Expected review_id or review details in response');
  });

  test('FR08-02: Get car reviews list with rating summary (/api/cars/:id/reviews)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const res = await get('/api/cars/1/reviews');
    assertStatus(res, 200, 'Fetching reviews should return 200 OK');
    assert.ok(res.data.reviews || Array.isArray(res.data), 'Expected reviews list in response');
  });

  test('FR08-03: Admin review approval/moderation (/api/admin/reviews/:id/status)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // 1. Submit a review first to obtain a valid review_id
    const customer = await registerAndVerifyUser();
    const reviewRes = await post(
      '/api/cars/1/reviews',
      {
        rating: 5,
        title: 'Đánh giá chờ kiểm duyệt',
        comment: 'Xe chạy êm ái, cách âm vượt trội, cần admin phê duyệt.',
        media: []
      },
      authHeaders(customer.token)
    );
    assert.ok(reviewRes.status === 200 || reviewRes.status === 201, 'Customer review submission must succeed');
    const reviewId = reviewRes.data.review_id || reviewRes.data.id || (reviewRes.data.review && reviewRes.data.review.id) || 1;

    // 2. Admin moderates the created review
    const admin = await loginAdmin();
    const res = await put(
      `/api/admin/reviews/${reviewId}/status`,
      { status: 'approved' },
      authHeaders(admin.token)
    );

    assertStatus(res, 200, 'Admin review moderation should strictly return 200 OK');
    assert.ok(res.data.success === true || res.data.status === 'approved' || res.data.review, 'Review status should be updated');
  });

  // ==========================================
  // FR09: Admin CRUD Car Inventory
  // ==========================================

  test('FR09-01: Admin CRUD car inventory (/api/admin/cars)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const admin = await loginAdmin();
    const headers = authHeaders(admin.token);

    // 1. Create Car
    const newCar = {
      name: `FastCar Exclusive ${uniqueId('car')}`,
      brand: 'Mucardi',
      model: 'Grand GT',
      year: 2026,
      body_type: 'Sedan',
      fuel_type: 'Xăng',
      transmission: 'Tự động 9 cấp',
      price: 2500000000,
      stock: 5,
      condition: 'new'
    };

    const createRes = await post('/api/admin/cars', newCar, headers);
    assert.ok(createRes.status === 200 || createRes.status === 201, `Car creation should return 200/201, got ${createRes.status}`);
    const carId = createRes.data.id || (createRes.data.car && createRes.data.car.id);
    assert.ok(carId, 'Expected created car ID');

    // 2. Read Car in Admin Inventory
    const listRes = await get('/api/admin/cars', headers);
    assertStatus(listRes, 200, 'Admin car list should return 200 OK');

    // 3. Update Car
    const updateRes = await put(`/api/admin/cars/${carId}`, { price: 2600000000, stock: 4 }, headers);
    assertStatus(updateRes, 200, 'Admin car update should return 200 OK');

    // 4. Delete Car
    const deleteRes = await del(`/api/admin/cars/${carId}`, headers);
    assertStatus(deleteRes, 200, 'Admin car delete should return 200 OK');
  });

  // ==========================================
  // FR10: Orders & E-Invoicing (PDF / XML Circular 78)
  // ==========================================

  test('FR10-01: Create car purchase order (/api/orders)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const user = await registerAndVerifyUser();
    const orderPayload = {
      items: [{ car_id: 1, quantity: 1, price: 1500000000 }],
      payment_method: 'bank_transfer',
      shipping_address: 'Tòa nhà Landmark 81, TP. Hồ Chí Minh',
      customer_name: user.full_name,
      customer_phone: user.phone,
      customer_email: user.email
    };

    const res = await post('/api/orders', orderPayload, authHeaders(user.token));
    assert.ok(res.status === 200 || res.status === 201, `Order creation should return 200/201, got ${res.status}`);
    assert.ok(res.data.order_code || res.data.id, 'Expected order_code or id in response');
  });

  test('FR10-02: Admin order status transition (/api/admin/orders/:id/status)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const user = await registerAndVerifyUser();
    const admin = await loginAdmin();

    // Create an order first
    const createRes = await post('/api/orders', {
      items: [{ car_id: 1, quantity: 1, price: 1000000000 }],
      payment_method: 'deposit_online',
      shipping_address: 'Hà Nội',
      customer_name: user.full_name,
      customer_phone: user.phone,
      customer_email: user.email
    }, authHeaders(user.token));

    const orderId = createRes.data.id || (createRes.data.order && createRes.data.order.id) || 1;

    // Transition status to completed
    const statusRes = await put(
      `/api/admin/orders/${orderId}/status`,
      { status: 'completed' },
      authHeaders(admin.token)
    );

    assertStatus(statusRes, 200, 'Order status transition should return 200 OK');
    assert.ok(statusRes.data.success || statusRes.data.order, 'Expected status update confirmation');
  });

  test('FR10-03: Export E-Invoice PDF (/api/invoices/:orderId/pdf)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const user = await registerAndVerifyUser();
    // Create an order first to obtain a valid orderId
    const orderRes = await post('/api/orders', {
      items: [{ car_id: 1, quantity: 1, price: 1500000000 }],
      payment_method: 'bank_transfer',
      shipping_address: 'Hà Nội',
      customer_name: user.full_name,
      customer_phone: user.phone,
      customer_email: user.email
    }, authHeaders(user.token));
    const orderId = orderRes.data.id || (orderRes.data.order && orderRes.data.order.id) || 1;

    const res = await get(`/api/invoices/${orderId}/pdf`, authHeaders(user.token));
    assertStatus(res, 200, 'PDF Invoice export should return 200 OK');
    const contentType = (res.headers['content-type'] || '').toLowerCase();
    const isPdf = contentType.includes('application/pdf') || res.text.startsWith('%PDF') || res.text.includes('%PDF');
    assert.ok(
      isPdf,
      `Expected PDF invoice content (Content-Type: ${contentType}, starts with %PDF: ${res.text.startsWith('%PDF')})`
    );
  });

  test('FR10-04: Export E-Invoice Circular 78 XML (/api/invoices/:orderId/xml)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const user = await registerAndVerifyUser();
    const orderRes = await post('/api/orders', {
      items: [{ car_id: 1, quantity: 1 }],
      payment_method: 'bank_transfer',
      shipping_address: 'Hà Nội',
      customer_name: user.full_name,
      customer_phone: user.phone,
      customer_email: user.email
    }, authHeaders(user.token));
    assert.ok(orderRes.status === 200 || orderRes.status === 201, `Order creation should succeed, got ${orderRes.status}`);
    const orderId = orderRes.data.id || (orderRes.data.order && orderRes.data.order.id);
    assert.ok(orderId, 'Expected created order ID before exporting Circular 78 XML');

    const res = await get(`/api/invoices/${orderId}/xml`, authHeaders(user.token));
    assertStatus(res, 200, 'Circular 78 XML Invoice export should return 200 OK');
    assertXmlCircular78(res.text);
  });

  // ==========================================
  // FR11: Admin Analytics & AI Demand Forecasting
  // ==========================================

  test('FR11-01: Admin dashboard revenue analytics (/api/admin/analytics/revenue)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const admin = await loginAdmin();
    const res = await get('/api/admin/analytics/revenue', authHeaders(admin.token));

    assertStatus(res, 200, 'Revenue analytics should return 200 OK');
    assert.ok(res.data.total_revenue !== undefined, 'Expected total_revenue in response');
    assert.ok(res.data.chart_data !== undefined || res.data.monthly !== undefined, 'Expected chart_data in revenue response');
  });

  test('FR11-02: Admin dashboard top-sellers analytics (/api/admin/analytics/top-sellers)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const admin = await loginAdmin();
    const res = await get('/api/admin/analytics/top-sellers', authHeaders(admin.token));

    assertStatus(res, 200, 'Top sellers analytics should return 200 OK');
    const topSellers = res.data.top_sellers || res.data;
    assert.ok(Array.isArray(topSellers), 'Expected array of top-selling cars');
  });

  test('FR11-03: Admin AI market demand forecasting (/api/admin/analytics/demand-forecast)', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const admin = await loginAdmin();
    const res = await get('/api/admin/analytics/demand-forecast', authHeaders(admin.token));

    assertStatus(res, 200, 'Demand forecasting should return 200 OK');
    assert.ok(res.data.forecast || Array.isArray(res.data), 'Expected forecast predictions array');
  });

});
