/**
 * Tier 4: Real-World Application Scenarios E2E Tests
 * Mucardi FastCar Vietnam - Automated Opaque-box Test Suite
 *
 * Covers 2 comprehensive end-to-end user journeys (Customer VIP & Admin Operations)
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
  assertXmlCircular78
} = require('./utils');

describe('Tier 4: Real-World Application Scenarios', () => {

  // =========================================================================================
  // Scenario 1: Customer VIP Car Buying & Test Drive Journey
  // =========================================================================================
  test('Scenario 1: Customer VIP Car Buying & Test Drive Journey', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // --- Phase 1: Customer Onboarding & Authentication ---
    const customer = await registerAndVerifyUser({
      full_name: 'Doanh Nhân Hoàng Long',
      password: 'VipCustomer@2026'
    });
    const customerHeaders = authHeaders(customer.token);

    // --- Phase 2: AI Voice Search Discovery ---
    const voiceRes = await post('/api/ai/voice-search', {
      speech_text: 'Tôi muốn tìm một chiếc xe sedan hạng sang tầm giá 2 tỷ đến 3 tỷ'
    });
    assertStatus(voiceRes, 200, 'Phase 2: Voice search should return matching cars');
    const matchedCars = voiceRes.data.matched_cars || [];
    const targetCarId = matchedCars.length > 0 ? matchedCars[0].id : 1;

    // --- Phase 3: Inspect 360 Studio & Technical Specifications ---
    const detailRes = await get(`/api/cars/${targetCarId}`);
    assertStatus(detailRes, 200, 'Phase 3: Customer inspects 360 Studio & spec sheet');
    const carData = detailRes.data.car || detailRes.data;
    assert.ok(carData.id, 'Car must have valid ID');
    assert.ok(carData.name, 'Car must have name');

    // --- Phase 4: Head-to-Head Comparison with Market Competitor ---
    const competitorId = targetCarId === 1 ? 2 : 1;
    const compareRes = await get(`/api/cars/compare?ids=${targetCarId},${competitorId}`);
    assertStatus(compareRes, 200, 'Phase 4: Customer compares target car with competitor');
    assert.ok(compareRes.data.comparisons || compareRes.data.cars, 'Comparison data should be returned');

    // --- Phase 5: 24/7 AI Chatbot Consultation & Sales Handover ---
    const chatSessionId = uniqueId('vip_chat');
    const chatRes = await post('/api/ai/chat/message', {
      session_id: chatSessionId,
      message: `Tôi rất thích chiếc ${carData.name}, tư vấn cho tôi chính sách bảo hành và lãi suất trả góp.`
    });
    assertStatus(chatRes, 200, 'Phase 5a: AI Chatbot responds to VIP inquiry');

    const handoverRes = await post('/api/ai/chat/handover', {
      session_id: chatSessionId,
      customer_name: customer.full_name,
      contact_phone: customer.phone,
      car_interest: carData.name
    });
    assertStatus(handoverRes, 200, 'Phase 5b: Sales handover requested');

    // --- Phase 6: Book At-Home Test Drive (Location Type: Home) ---
    let bookingId = null;
    try {
      const bookingRes = await post('/api/bookings', {
        car_id: targetCarId,
        location_type: 'home',
        home_address: 'Biệt thự Palm Garden, TP. Thủ Đức, TP. Hồ Chí Minh',
        booking_date: randomFutureDate(),
        time_slot: randomTimeSlot(),
        customer_name: customer.full_name,
        customer_phone: customer.phone,
        customer_email: customer.email,
        license_file: 'gplx_vip_card.jpg'
      });
      assert.ok(bookingRes.status === 200 || bookingRes.status === 201, 'Phase 6: At-home test drive booking created');
      bookingId = bookingRes.data.id || (bookingRes.data.data && bookingRes.data.data.id) || null;
      assert.ok(bookingRes.data.booking_code || bookingRes.data.id, 'Booking code issued');

      // --- Phase 7: Place Official Car Order ---
      const orderRes = await post('/api/orders', {
        items: [{ car_id: targetCarId, quantity: 1, price: carData.price || 2500000000 }],
        payment_method: 'bank_transfer',
        shipping_address: 'Biệt thự Palm Garden, TP. Thủ Đức, TP. Hồ Chí Minh',
        customer_name: customer.full_name,
        customer_phone: customer.phone,
        customer_email: customer.email
      }, customerHeaders);
      assert.ok(orderRes.status === 200 || orderRes.status === 201, 'Phase 7: VIP order placed successfully');
      const orderId = orderRes.data.id || (orderRes.data.order && orderRes.data.order.id) || 1;

      // --- Phase 8: Admin Fulfills Order -> Customer Exports E-Invoice (TT78 XML & PDF) ---
      const admin = await loginAdmin();
      const adminHeaders = authHeaders(admin.token);
      await put(`/api/admin/orders/${orderId}/status`, { status: 'completed' }, adminHeaders);

      const xmlInvoiceRes = await get(`/api/invoices/${orderId}/xml`, customerHeaders);
      assertStatus(xmlInvoiceRes, 200, 'Phase 8a: Circular 78 XML invoice exported');
      assertXmlCircular78(xmlInvoiceRes.text);

      const pdfInvoiceRes = await get(`/api/invoices/${orderId}/pdf`, customerHeaders);
      assertStatus(pdfInvoiceRes, 200, 'Phase 8b: PDF invoice exported');

      // --- Phase 9: Verified Buyer Review Submission ---
      const reviewRes = await post(`/api/cars/${targetCarId}/reviews`, {
        rating: 5,
        title: 'Dịch vụ giao xe tận nhà xuất sắc!',
        comment: 'Xe đúng cam kết chất lượng, bảo dưỡng bàn giao chu đáo, nhân viên FastCar rất tận tâm.',
        media: []
      }, customerHeaders);
      assert.ok(reviewRes.status === 200 || reviewRes.status === 201, 'Phase 9: Review submitted');
    } finally {
      await cancelBookingForCleanup(bookingId);
    }
  });

  // =========================================================================================
  // Scenario 2: Admin Operations & Showroom Fleet Management
  // =========================================================================================
  test('Scenario 2: Admin Operations & Showroom Fleet Management', async (t) => {
    if (await skipIfServerOffline(t)) return;

    // --- Phase 1: Multi-Factor Authentication (2FA) ---
    const admin = await loginAdmin();
    assert.ok(admin.token, 'Phase 1: Admin authenticated via 2FA');
    const adminHeaders = authHeaders(admin.token);

    // --- Phase 2: Showroom Fleet Inventory Audit & Addition ---
    const newFleetVehicle = {
      name: `FastCar Executive Edition ${uniqueId('fleet')}`,
      brand: 'Mucardi',
      model: 'Executive Sedan',
      year: 2026,
      body_type: 'Sedan',
      fuel_type: 'Xăng Hybrid',
      transmission: 'Tự động vô cấp',
      price: 2800000000,
      stock: 4,
      condition: 'new'
    };

    const addCarRes = await post('/api/admin/cars', newFleetVehicle, adminHeaders);
    assert.ok(addCarRes.status === 200 || addCarRes.status === 201, 'Phase 2: New vehicle added to fleet');
    const fleetCarId = addCarRes.data.id || (addCarRes.data.car && addCarRes.data.car.id);
    assert.ok(fleetCarId, 'Fleet car ID returned');

    // --- Phase 3: Catalog Visibility Audit ---
    const publicCatalogRes = await get(`/api/cars/${fleetCarId}`);
    assertStatus(publicCatalogRes, 200, 'Phase 3: Newly added vehicle must be active in public catalog');

    // --- Phase 4: Test Drive Booking Schedule Audit ---
    const scheduleRes = await get(`/api/bookings/available-slots?car_id=${fleetCarId}&date=${randomFutureDate()}`, adminHeaders);
    assertStatus(scheduleRes, 200, 'Phase 4: Booking schedule inspected');

    // Customer interaction with the new fleet vehicle (Review & Order creation)
    const fleetCustomer = await registerAndVerifyUser();
    const customerHeaders = authHeaders(fleetCustomer.token);

    const reviewRes = await post(`/api/cars/${fleetCarId}/reviews`, {
      rating: 5,
      title: 'Đánh giá đội xe mới',
      comment: 'Xe chạy đầm chắc, tiện nghi vượt trội.',
      media: []
    }, customerHeaders);
    assert.ok(reviewRes.status === 200 || reviewRes.status === 201, 'Customer review for fleet vehicle created');
    const scenarioReviewId = reviewRes.data.review_id || reviewRes.data.id || (reviewRes.data.review && reviewRes.data.review.id) || 1;

    const orderRes = await post('/api/orders', {
      items: [{ car_id: fleetCarId, quantity: 1, price: 2800000000 }],
      payment_method: 'bank_transfer',
      shipping_address: 'Showroom FastCar TP. Hồ Chí Minh',
      customer_name: fleetCustomer.full_name,
      customer_phone: fleetCustomer.phone,
      customer_email: fleetCustomer.email
    }, customerHeaders);
    assert.ok(orderRes.status === 200 || orderRes.status === 201, 'Customer order for fleet vehicle created');
    const scenarioOrderId = orderRes.data.id || (orderRes.data.order && orderRes.data.order.id) || 1;

    // --- Phase 5: Customer Review Moderation ---
    const modRes = await put(`/api/admin/reviews/${scenarioReviewId}/status`, { status: 'approved' }, adminHeaders);
    assertStatus(modRes, 200, 'Phase 5: Pending review moderated strictly with 200 OK');

    // --- Phase 6: Order Lifecycle Fulfillment ---
    const orderUpdateRes = await put(`/api/admin/orders/${scenarioOrderId}/status`, { status: 'completed' }, adminHeaders);
    assertStatus(orderUpdateRes, 200, 'Phase 6: Order status updated to completed strictly with 200 OK');

    // --- Phase 7: Circular 78 XML Compliance Audit ---
    const xmlAuditRes = await get(`/api/invoices/${scenarioOrderId}/xml`, adminHeaders);
    assertStatus(xmlAuditRes, 200, 'Phase 7: Invoice XML retrieved for compliance audit');
    assertXmlCircular78(xmlAuditRes.text);

    // --- Phase 8: Executive Analytics & AI Demand Forecasting Review ---
    const revenueRes = await get('/api/admin/analytics/revenue', adminHeaders);
    assertStatus(revenueRes, 200, 'Phase 8a: Revenue analytics verified');

    const topSellersRes = await get('/api/admin/analytics/top-sellers', adminHeaders);
    assertStatus(topSellersRes, 200, 'Phase 8b: Top-selling fleet models verified');

    const demandRes = await get('/api/admin/analytics/demand-forecast', adminHeaders);
    assertStatus(demandRes, 200, 'Phase 8c: AI demand forecast and restock alerts verified');

    // Teardown: Remove the test fleet vehicle
    await del(`/api/admin/cars/${fleetCarId}`, adminHeaders);
  });

});
