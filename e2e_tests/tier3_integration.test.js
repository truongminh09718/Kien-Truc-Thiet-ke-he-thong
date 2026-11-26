/**
 * Tier 3: Cross-Feature Integration E2E Tests
 * Mucardi FastCar Vietnam - Automated Opaque-box Test Suite
 *
 * Covers >= 7 multi-step cross-functional workflow lifecycles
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

describe('Tier 3: Cross-Feature Integration Workflows', () => {

  // =========================================================================
  // Workflow 1: User Signup -> OTP verification -> Login -> JWT validation
  // =========================================================================
  test('Workflow 1: User Signup -> OTP verification -> Login -> JWT validation', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const email = randomEmail('wf1_user');
    const phone = randomPhone();
    const password = 'IntegrationSecurePass@123';
    const fullName = 'Nguyễn Tích Hợp 1';

    // Step 1: Register
    const regRes = await post('/api/auth/register', {
      full_name: fullName,
      email,
      phone,
      password
    });
    assert.ok(regRes.status === 200 || regRes.status === 201, 'Step 1: Registration must succeed');
    const otpCode = (regRes.data && regRes.data.dev_otp) || '123456';

    // Step 2: Verify OTP
    const verifyRes = await post('/api/auth/verify-otp', {
      identifier: email,
      code: otpCode
    });
    assertStatus(verifyRes, 200, 'Step 2: OTP verification must return 200 OK');
    assert.ok(verifyRes.data.token || (verifyRes.data.user && verifyRes.data.user.token), 'Step 2: Must return JWT token');

    // Step 3: Login with newly created credentials
    const loginRes = await post('/api/auth/login', {
      identifier: email,
      password
    });
    assertStatus(loginRes, 200, 'Step 3: Login with verified account must succeed');
    const jwtToken = loginRes.data.token;
    assert.ok(jwtToken, 'Step 3: Login must provide JWT token');

    // Step 4: Validate JWT against protected endpoint
    const protectedRes = await get('/api/cars?limit=1', authHeaders(jwtToken));
    assertStatus(protectedRes, 200, 'Step 4: Authenticated user must access catalog');
  });

  // =======================================================================================
  // Workflow 2: Admin Login -> 2FA challenge -> Add Car to inventory -> Verify in public catalog
  // =======================================================================================
  test('Workflow 2: Admin Login -> 2FA challenge -> Add Car to inventory -> Verify in public catalog', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Step 1 & 2: Admin Login & 2FA
    const admin = await loginAdmin();
    assert.ok(admin.token, 'Step 1-2: Admin must obtain elevated token');
    const headers = authHeaders(admin.token);

    // Step 3: Add new Car to inventory
    const uniqueModelName = `Mucardi Test Phantom ${uniqueId('car')}`;
    const newCarPayload = {
      name: uniqueModelName,
      brand: 'Mucardi',
      model: 'Phantom GT',
      year: 2026,
      body_type: 'Sedan',
      fuel_type: 'Xăng',
      transmission: 'Tự động 8 cấp',
      price: 3200000000,
      stock: 3,
      condition: 'new'
    };

    const createRes = await post('/api/admin/cars', newCarPayload, headers);
    assert.ok(createRes.status === 200 || createRes.status === 201, 'Step 3: Admin must create car successfully');
    const createdCarId = createRes.data.id || (createRes.data.car && createRes.data.car.id);
    assert.ok(createdCarId, 'Step 3: Must return created car ID');

    // Step 4: Verify car appears in public catalog
    const catalogRes = await get(`/api/cars/${createdCarId}`);
    assertStatus(catalogRes, 200, 'Step 4: Created car must be visible via public API');
    const fetchedCar = catalogRes.data.car || catalogRes.data;
    assert.equal(fetchedCar.name, uniqueModelName, 'Step 4: Public catalog name must match newly added car');

    // Teardown: Clean up added car
    await del(`/api/admin/cars/${createdCarId}`, headers);
  });

  // ==================================================================================
  // Workflow 3: Customer search by fuel/price -> Autocomplete -> Inspect 360 -> Compare
  // ==================================================================================
  test('Workflow 3: Customer search by fuel/price -> Autocomplete -> Inspect 360 -> Compare', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Step 1: Filter catalog by fuel and price range
    const searchRes = await get('/api/cars?fuel=Xăng&max_price=4000000000&limit=5');
    assertStatus(searchRes, 200, 'Step 1: Multi-tier filter search must succeed');
    const cars = Array.isArray(searchRes.data) ? searchRes.data : (searchRes.data.cars || []);
    assert.ok(cars.length > 0, 'Step 1: Should return matching cars');

    const selectedCar = cars[0];

    // Step 2: Autocomplete suggestion using first 3 chars of car name
    const queryPrefix = selectedCar.name.slice(0, 3);
    const autoRes = await get(`/api/cars/autocomplete?q=${encodeURIComponent(queryPrefix)}`);
    assertStatus(autoRes, 200, 'Step 2: Autocomplete should succeed');

    // Step 3: Inspect 360 views & spec sheet of selected car
    const detailRes = await get(`/api/cars/${selectedCar.id}`);
    assertStatus(detailRes, 200, 'Step 3: Car details must return 200 OK');
    const carDetails = detailRes.data.car || detailRes.data;
    assert.ok(carDetails.specs !== undefined, 'Step 3: Car should have specifications');

    // Step 4: Compare selected car with another car
    const secondCarId = cars.length > 1 ? cars[1].id : 2;
    const compareRes = await get(`/api/cars/compare?ids=${selectedCar.id},${secondCarId}`);
    assertStatus(compareRes, 200, 'Step 4: Head-to-head comparison must return 200 OK');
    assert.ok(compareRes.data.comparisons || compareRes.data.cars, 'Step 4: Comparison result must contain comparison items');
  });

  // ===============================================================================================
  // Workflow 4: AI Chatbot -> Budget Consultation -> Sales Handover -> Showroom Test Drive Booking
  // ===============================================================================================
  test('Workflow 4: AI Chatbot -> Budget Consultation -> Sales Handover -> Showroom Test Drive Booking', async (t) => {
    if (await skipIfServerOffline(t)) return;

    const sessionId = uniqueId('wf4_chat');

    // Step 1: Chatbot consultation
    const chatRes = await post('/api/ai/chat/message', {
      session_id: sessionId,
      message: 'Gia đình tôi có 5 người, ngân sách 1.8 tỷ, nên chọn mẫu xe SUV nào tốt nhất?'
    });
    assertStatus(chatRes, 200, 'Step 1: AI Chatbot consultation must return response');
    assert.ok(chatRes.data.reply, 'Step 1: Chatbot must return advice reply');

    // Step 2: Customer requests sales handover
    const customerPhone = randomPhone();
    const handoverRes = await post('/api/ai/chat/handover', {
      session_id: sessionId,
      customer_name: 'Khách Hàng Cần Tư Vấn Thêm',
      contact_phone: customerPhone,
      budget_range: '1.8 tỷ'
    });
    assertStatus(handoverRes, 200, 'Step 2: Sales handover must succeed');

    const targetDate = randomFutureDate();
    const targetSlot = randomTimeSlot();

    // Step 3: Check available slots for showroom test drive
    const slotsRes = await get(`/api/bookings/available-slots?car_id=1&date=${targetDate}`);
    assertStatus(slotsRes, 200, 'Step 3: Querying available booking slots must succeed');

    // Step 4: Book showroom test drive
    let bookingId = null;
    try {
      const bookingRes = await post('/api/bookings', {
        car_id: 1,
        location_type: 'showroom',
        showroom_id: 1,
        booking_date: targetDate,
        time_slot: targetSlot,
        customer_name: 'Khách Hàng Cần Tư Vấn Thêm',
        customer_phone: customerPhone,
        customer_email: randomEmail('wf4_booking'),
        license_file: 'gplx_valid.jpg'
      });
      assert.ok(bookingRes.status === 200 || bookingRes.status === 201, 'Step 4: Booking showroom test drive must succeed');
      bookingId = bookingRes.data.id || (bookingRes.data.data && bookingRes.data.data.id) || null;
      assert.ok(bookingRes.data.booking_code || bookingRes.data.id, 'Step 4: Booking must issue booking code');
    } finally {
      await cancelBookingForCleanup(bookingId);
    }
  });

  // ===============================================================================================
  // Workflow 5: Order Creation -> Admin Completion -> Review with "Đã xác thực mua hàng" Badge
  // ===============================================================================================
  test('Workflow 5: Order Creation -> Admin Completion -> Review with "Đã xác thực mua hàng" Badge', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Step 1: Register customer
    const customer = await registerAndVerifyUser();
    const customerHeaders = authHeaders(customer.token);

    // Step 2: Customer places an order for Car ID 1
    const orderRes = await post('/api/orders', {
      items: [{ car_id: 1, quantity: 1, price: 1500000000 }],
      payment_method: 'bank_transfer',
      shipping_address: 'Quận 1, TP. Hồ Chí Minh',
      customer_name: customer.full_name,
      customer_phone: customer.phone,
      customer_email: customer.email
    }, customerHeaders);

    assert.ok(orderRes.status === 200 || orderRes.status === 201, 'Step 2: Order creation must succeed');
    const orderId = orderRes.data.id || (orderRes.data.order && orderRes.data.order.id) || 1;

    // Step 3: Admin confirms and completes order
    const admin = await loginAdmin();
    const adminHeaders = authHeaders(admin.token);
    const updateOrderRes = await put(
      `/api/admin/orders/${orderId}/status`,
      { status: 'completed' },
      adminHeaders
    );
    assertStatus(updateOrderRes, 200, 'Step 3: Admin order completion must succeed');

    // Step 4: Customer submits review for Car ID 1
    const reviewRes = await post(
      '/api/cars/1/reviews',
      {
        rating: 5,
        title: 'Cực kỳ hài lòng sau khi mua xe',
        comment: 'Đã nhận xe từ đại lý, dịch vụ bàn giao xe rất chuyên nghiệp và chu đáo.',
        media: []
      },
      customerHeaders
    );
    assert.ok(reviewRes.status === 200 || reviewRes.status === 201, 'Step 4: Review submission must succeed');

    // Step 5: Check Verified Buyer ("Đã xác thực mua hàng") badge
    // Must strictly indicate verified buyer because user purchased and completed order
    assert.equal(
      reviewRes.data.is_verified_buyer,
      true,
      'Step 5: Review from customer with completed order must have is_verified_buyer = true'
    );
  });

  // ===============================================================================================
  // Workflow 6: Voice search intent parsing -> Car search filter -> Matching results
  // ===============================================================================================
  test('Workflow 6: Voice search intent parsing -> Car search filter -> Matching results', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Step 1: Voice search NLP intent extraction
    const voiceRes = await post('/api/ai/voice-search', {
      speech_text: 'Tìm xe SUV máy xăng tầm giá 2 tỷ'
    });
    assertStatus(voiceRes, 200, 'Step 1: Voice search intent parser must succeed');
    assert.ok(voiceRes.data.parsed_intent, 'Step 1: Must return parsed intent');

    const intent = voiceRes.data.parsed_intent;

    // Step 2: Feed parsed intent into car catalog search filter
    const queryParams = new URLSearchParams();
    if (intent.body || intent.body_type) queryParams.set('body', intent.body || intent.body_type);
    if (intent.fuel || intent.fuel_type) queryParams.set('fuel', intent.fuel || intent.fuel_type);
    if (intent.max_price) queryParams.set('max_price', intent.max_price);

    const catalogRes = await get(`/api/cars?${queryParams.toString()}`);
    assertStatus(catalogRes, 200, 'Step 2: Feeding intent to catalog must return 200 OK');
    const matchedCars = Array.isArray(catalogRes.data) ? catalogRes.data : (catalogRes.data.cars || []);
    assert.ok(Array.isArray(matchedCars), 'Step 2: Catalog response must be an array of cars');
  });

  // ===============================================================================================
  // Workflow 7: Full Admin Showroom Cycle: Bookings -> Review Approval -> Orders -> Analytics
  // ===============================================================================================
  test('Workflow 7: Full Admin Showroom Cycle: Bookings -> Review Approval -> Orders -> Analytics', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // Step 1: Admin 2FA Login
    const admin = await loginAdmin();
    const adminHeaders = authHeaders(admin.token);

    // Step 2: Admin reviews test drive bookings
    const bookingsRes = await get(`/api/bookings/available-slots?car_id=1&date=${randomFutureDate()}`, adminHeaders);
    assertStatus(bookingsRes, 200, 'Step 2: Admin inspecting booking slots must succeed');

    // Setup: Customer creates review and order to establish concrete entities for Admin cycle
    const customer = await registerAndVerifyUser();
    const customerHeaders = authHeaders(customer.token);

    const reviewRes = await post('/api/cars/1/reviews', {
      rating: 4,
      title: 'Đánh giá trong chu trình showroom',
      comment: 'Trải nghiệm mua xe và dịch vụ showroom rất tốt.',
      media: []
    }, customerHeaders);
    assert.ok(reviewRes.status === 200 || reviewRes.status === 201, 'Review submission for showroom cycle must succeed');
    const reviewId = reviewRes.data.review_id || reviewRes.data.id || (reviewRes.data.review && reviewRes.data.review.id) || 1;

    const orderRes = await post('/api/orders', {
      items: [{ car_id: 1, quantity: 1, price: 1800000000 }],
      payment_method: 'bank_transfer',
      shipping_address: 'Hải Phòng',
      customer_name: customer.full_name,
      customer_phone: customer.phone,
      customer_email: customer.email
    }, customerHeaders);
    assert.ok(orderRes.status === 200 || orderRes.status === 201, 'Order creation for showroom cycle must succeed');
    const orderId = orderRes.data.id || (orderRes.data.order && orderRes.data.order.id) || 1;

    // Step 3: Admin moderates pending review
    const moderateRes = await put(`/api/admin/reviews/${reviewId}/status`, { status: 'approved' }, adminHeaders);
    assertStatus(moderateRes, 200, 'Step 3: Review moderation must strictly return 200 OK');

    // Step 4: Admin updates order status
    const orderStatusRes = await put(`/api/admin/orders/${orderId}/status`, { status: 'confirmed' }, adminHeaders);
    assertStatus(orderStatusRes, 200, 'Step 4: Order status update must strictly return 200 OK');

    // Step 5: Admin reviews Analytics & Market Demand Forecasting
    const revenueRes = await get('/api/admin/analytics/revenue', adminHeaders);
    assertStatus(revenueRes, 200, 'Step 5a: Revenue analytics must succeed');

    const topSellersRes = await get('/api/admin/analytics/top-sellers', adminHeaders);
    assertStatus(topSellersRes, 200, 'Step 5b: Top sellers analytics must succeed');

    const forecastRes = await get('/api/admin/analytics/demand-forecast', adminHeaders);
    assertStatus(forecastRes, 200, 'Step 5c: Market demand forecasting must succeed');
  });

});
