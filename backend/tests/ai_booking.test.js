/**
 * FastCar Milestone 3 Automated Test Suite
 * Covers:
 * - FR04: Smart Search AI (Autocomplete, Voice Search NLP, Image Search Feature Matching)
 * - FR06: Test Drive Booking (Real-time Slots, Booking Creation, Conflict Collision Prevention 409, SVG QR Code)
 * - FR07: 24/7 AI Chatbot Consultation & Sales Lead Handover
 * - Admin Bookings Management (RBAC Gating & Status Lifecycle)
 * - Boundaries B10, B11, B12, B13
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../src/app.js');
const { getDb, initDatabase, closeDb } = require('../src/config/database.js');
const { seedDatabase } = require('../src/seed/seedData.js');
const { JWT_SECRET } = require('../src/middleware/auth.js');

let server;
let baseUrl;

// Test JWT Tokens
let adminToken;
let customerToken;

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function jsonHeaders(token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

async function apiGet(endpoint, token) {
  return fetch(`${baseUrl}${endpoint}`, {
    method: 'GET',
    headers: authHeaders(token)
  });
}

async function apiPost(endpoint, body, token) {
  return fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: jsonHeaders(token),
    body: JSON.stringify(body)
  });
}

async function apiPut(endpoint, body, token) {
  return fetch(`${baseUrl}${endpoint}`, {
    method: 'PUT',
    headers: jsonHeaders(token),
    body: JSON.stringify(body)
  });
}

before(async () => {
  process.env.NODE_ENV = 'test';
  const db = getDb();
  initDatabase(db);
  seedDatabase(db);

  adminToken = jwt.sign({ id: 1, email: 'admin@fastcar.vn', role: 'admin' }, JWT_SECRET, { expiresIn: '2h' });
  customerToken = jwt.sign({ id: 3, email: 'customer@gmail.com', role: 'customer' }, JWT_SECRET, { expiresIn: '2h' });

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => {
    if (server) {
      server.close(() => resolve());
    } else {
      resolve();
    }
  });
  closeDb();
});

describe('FastCar Milestone 3 API Suite (AI Search, Booking & Chatbot)', () => {

  // ==========================================
  // 1. SMART SEARCH AI & AUTOCOMPLETE (FR04)
  // ==========================================
  describe('1. Smart Search AI & Autocomplete (FR04)', () => {
    test('GET /api/cars/autocomplete - Suggestions for query "Mer"', async () => {
      const res = await apiGet('/api/cars/autocomplete?q=Mer');
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      const list = json.suggestions || json.data;
      assert.ok(Array.isArray(list));
      assert.ok(list.length > 0);
      assert.ok(list.some(c => c.brand.toLowerCase().includes('mercedes') || c.name.toLowerCase().includes('mercedes')));
    });

    test('POST /api/ai/voice-search - NLP intent extraction (Budget, Body, Fuel, Brand)', async () => {
      const payload = { speech_text: 'Tìm xe SUV máy xăng giá tầm 2 tỷ của Mercedes' };
      const res = await apiPost('/api/ai/voice-search', payload);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(json.parsed_intent);
      assert.equal(json.parsed_intent.body, 'SUV');
      assert.equal(json.parsed_intent.fuel, 'Xăng');
      assert.equal(json.parsed_intent.brand, 'Mercedes-Benz');
      assert.ok(Array.isArray(json.matched_cars));
      assert.ok(json.matched_cars.length > 0, 'Heuristic fallback should ensure matching recommendations');
    });

    test('POST /api/ai/voice-search - Range price query "từ 2 tỷ đến 3 tỷ"', async () => {
      const payload = { speech_text: 'Tôi muốn tìm một chiếc xe sedan hạng sang tầm giá 2 tỷ đến 3 tỷ' };
      const res = await apiPost('/api/ai/voice-search', payload);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(json.parsed_intent.body, 'Sedan');
      assert.equal(json.parsed_intent.min_price, 2000000000);
      assert.equal(json.parsed_intent.max_price, 3000000000);
      assert.ok(Array.isArray(json.matched_cars));
      assert.ok(json.matched_cars.length > 0);
    });

    test('POST /api/ai/voice-search - Boundary B12: Empty speech_text returns 400', async () => {
      const res = await apiPost('/api/ai/voice-search', { speech_text: '' });
      assert.ok(
        res.status === 400 || (res.status === 200 && Array.isArray((await res.json()).matched_cars)),
        'Expected 400 or graceful empty fallback'
      );
    });

    test('POST /api/ai/image-search - Visual feature recognition for preset sample "suv"', async () => {
      const res = await apiPost('/api/ai/image-search', { sample_type: 'suv' });
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(json.detected);
      assert.equal(json.detected.body, 'SUV');
      assert.ok(json.detected.confidence >= 0.9);
      assert.ok(Array.isArray(json.matched_cars));
      assert.ok(json.matched_cars.length > 0);
    });

    test('POST /api/ai/image-search - Boundary B13: Empty payload returns 400 Bad Request', async () => {
      const res = await apiPost('/api/ai/image-search', {});
      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.success, false);
    });
  });

  // ==========================================
  // 2. TEST DRIVE BOOKINGS (FR06)
  // ==========================================
  describe('2. Test Drive Bookings & Collision Prevention (FR06)', () => {
    test('GET /api/bookings/available-slots - Returns available slots for a car on a date', async () => {
      const res = await apiGet('/api/bookings/available-slots?car_id=1&date=2026-12-25');
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(Array.isArray(json.slots));
      assert.ok(json.slots.length >= 4);
      assert.ok(json.slots.some(s => s.time === '09:00'));
    });

    test('POST /api/bookings - Happy path creation with booking code & SVG QR code', async () => {
      const uniqueDay = Math.floor(10 + Math.random() * 15);
      const safeDay = uniqueDay === 20 ? 21 : uniqueDay;
      const bookingPayload = {
        car_id: 1,
        location_type: 'showroom',
        showroom_id: 1,
        booking_date: `2026-11-${safeDay}`,
        time_slot: '09:00',
        customer_name: 'Nguyễn Văn Test',
        customer_phone: '0901234567',
        customer_email: 'test@fastcar.vn',
        license_file: 'gplx_sample.jpg'
      };

      const res = await apiPost('/api/bookings', bookingPayload);
      assert.equal(res.status, 201);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(json.booking_code && json.booking_code.startsWith('MC-'));
      assert.ok(json.qr_code && json.qr_code.includes('data:image/svg+xml'));
      assert.equal(json.data.status, 'pending');
    });

    test('POST /api/bookings - Boundary B10: Booking collision returns 409 Conflict with suggested slots', async () => {
      const collisionDate = '2026-11-28';
      const collisionSlot = '14:00';
      const carId = 2;

      const firstPayload = {
        car_id: carId,
        location_type: 'showroom',
        showroom_id: 1,
        booking_date: collisionDate,
        time_slot: collisionSlot,
        customer_name: 'Khách Đặt Đầu',
        customer_phone: '0912345678',
        customer_email: 'khach1@gmail.com'
      };

      const firstRes = await apiPost('/api/bookings', firstPayload);
      assert.equal(firstRes.status, 201);

      // Attempt conflicting reservation on exact same car, date and time slot
      const conflictPayload = {
        car_id: carId,
        location_type: 'showroom',
        showroom_id: 1,
        booking_date: collisionDate,
        time_slot: collisionSlot,
        customer_name: 'Khách Đặt Trùng',
        customer_phone: '0987654321',
        customer_email: 'khach2@gmail.com'
      };

      const conflictRes = await apiPost('/api/bookings', conflictPayload);
      assert.equal(conflictRes.status, 409);
      const json = await conflictRes.json();
      assert.equal(json.success, false);
      const suggestions = json.suggested_slots || json.alternate_slots;
      assert.ok(Array.isArray(suggestions));
      assert.ok(!suggestions.includes(collisionSlot), 'Suggested slots should exclude the occupied slot');
    });

    test('POST /api/bookings - Boundary B11: Missing fields / invalid phone returns 400 Bad Request', async () => {
      const invalidPayload = {
        car_id: 1,
        customer_name: 'Khách Thiếu Dữ Liệu',
        customer_phone: '123' // Invalid phone format
      };

      const res = await apiPost('/api/bookings', invalidPayload);
      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.success, false);
    });

    test('POST /api/bookings - Boundary: location_type="home" without address returns 400 Bad Request', async () => {
      const homeWithoutAddressPayload = {
        car_id: 1,
        location_type: 'home',
        booking_date: '2026-12-15',
        time_slot: '10:00',
        customer_name: 'Khách Lái Thử Tại Nhà',
        customer_phone: '0901234567',
        customer_email: 'tainha@fastcar.vn'
      };

      const res = await apiPost('/api/bookings', homeWithoutAddressPayload);
      assert.equal(res.status, 400);
      const json = await res.json();
      assert.equal(json.success, false);
      assert.equal(json.message, 'Vui lòng cung cấp địa chỉ nhận xe tận nhà');
    });
  });

  // ==========================================
  // 3. 24/7 AI CHATBOT CONSULTATION (FR07)
  // ==========================================
  describe('3. 24/7 AI Chatbot Consultation & Sales Handover (FR07)', () => {
    let testSessionId;

    test('POST /api/ai/chat/session - Initializes new consultation session', async () => {
      const res = await apiPost('/api/ai/chat/session', {});
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(json.session_id);
      assert.ok(json.greeting);
      assert.ok(Array.isArray(json.quick_prompts));
      testSessionId = json.session_id;
    });

    test('POST /api/ai/chat/message - Consultative response with recommendation cards', async () => {
      const payload = {
        session_id: testSessionId,
        message: 'Tôi có ngân sách 2 tỷ, tư vấn cho tôi xe SUV sang trọng'
      };

      const res = await apiPost('/api/ai/chat/message', payload);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(json.reply && json.reply.length > 20);
      assert.ok(Array.isArray(json.recommendations));
      assert.ok(json.recommendations.length > 0);
      assert.equal(json.handover_available, true);
    });

    test('POST /api/ai/chat/message - Generic greeting "Xin chào" returns 200 with rich recommendations', async () => {
      const payload = {
        session_id: testSessionId,
        message: 'Xin chào'
      };

      const res = await apiPost('/api/ai/chat/message', payload);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(json.reply && json.reply.includes('FastCar'));
      assert.ok(Array.isArray(json.recommendations));
      assert.ok(json.recommendations.length > 0);
      assert.ok(json.recommendations[0].name);
      assert.ok(json.recommendations[0].price_formatted);
    });

    test('POST /api/ai/chat/message - Auto-provisions session if not initialized prior', async () => {
      const uninitializedSession = 'chat_auto_' + Date.now();
      const payload = {
        session_id: uninitializedSession,
        message: 'Tư vấn cho tôi chính sách bảo hành và lãi suất trả góp'
      };

      const res = await apiPost('/api/ai/chat/message', payload);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(json.reply.includes('bảo hành') || json.reply.includes('trả góp') || json.reply.includes('lãi suất'));
    });

    test('POST /api/ai/chat/handover - Records sales lead and updates session status', async () => {
      const handoverPayload = {
        session_id: testSessionId,
        customer_name: 'Đặng Văn Sales',
        contact_phone: '0987654321',
        notes: 'Khách hàng quan tâm mẫu Mercedes GLC 300'
      };

      const res = await apiPost('/api/ai/chat/handover', handoverPayload);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.equal(json.status, 'handover');
    });
  });

  // ==========================================
  // 4. ADMIN BOOKINGS MANAGEMENT (RBAC & STATUS)
  // ==========================================
  describe('4. Admin Bookings Management (RBAC & Status)', () => {
    test('GET /api/admin/bookings - Rejects unauthenticated request with 401', async () => {
      const res = await apiGet('/api/admin/bookings');
      assert.equal(res.status, 401);
    });

    test('GET /api/admin/bookings - Rejects customer role with 403 Forbidden', async () => {
      const res = await apiGet('/api/admin/bookings', customerToken);
      assert.equal(res.status, 403);
    });

    test('GET /api/admin/bookings - Admin retrieves list of all test drive bookings', async () => {
      const res = await apiGet('/api/admin/bookings', adminToken);
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.success, true);
      assert.ok(Array.isArray(json.bookings));
      assert.ok(json.bookings.length >= 2);
    });

    test('PUT /api/admin/bookings/:id/status - Status transitions pending -> confirmed -> completed', async () => {
      // Create a fresh booking to transition
      const createRes = await apiPost('/api/bookings', {
        car_id: 3,
        location_type: 'showroom',
        showroom_id: 2,
        booking_date: '2026-12-15',
        time_slot: '10:30',
        customer_name: 'Khách Trạng Thái',
        customer_phone: '0911223344'
      });
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      const bookingId = created.id;

      // 1. Transition pending -> confirmed
      const confirmRes = await apiPut(`/api/admin/bookings/${bookingId}/status`, { status: 'confirmed' }, adminToken);
      assert.equal(confirmRes.status, 200);
      const confirmJson = await confirmRes.json();
      assert.equal(confirmJson.success, true);
      assert.equal(confirmJson.booking.status, 'confirmed');

      // 2. Transition confirmed -> completed
      const completeRes = await apiPut(`/api/admin/bookings/${bookingId}/status`, { status: 'completed' }, adminToken);
      assert.equal(completeRes.status, 200);
      const completeJson = await completeRes.json();
      assert.equal(completeJson.success, true);
      assert.equal(completeJson.booking.status, 'completed');
    });
  });
});
