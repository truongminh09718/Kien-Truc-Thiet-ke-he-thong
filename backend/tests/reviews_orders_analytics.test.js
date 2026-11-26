/**
 * FastCar Milestone 4 Automated Test Suite
 * Covers:
 * - FR08: Product Reviews, Star Ratings, Verified Buyer Auto-Detection & Moderation
 * - FR10: Order Management, Lifecycle Transitions, Circular 78 XML & PDF E-Invoicing
 * - FR11: Executive Analytics Dashboard & Heuristic AI Demand Forecasting
 * - Boundaries B14, B15, B16, B17 & Cross-User Security Access Controls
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
let staffToken;
let customerAToken; // User ID: 3
let customerBToken; // User ID: 4
let createdOrderId = 2;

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

function assertXmlCircular78(xmlString) {
  assert.ok(typeof xmlString === 'string', 'Expected XML response to be a string');
  assert.ok(xmlString.trim().length > 50, 'Expected XML content to be non-empty');
  assert.ok(xmlString.includes('<?xml') && xmlString.includes('?>'), 'Expected XML declaration');
  assert.ok(xmlString.includes('<HDon') && xmlString.includes('</HDon>'), 'Expected <HDon> root');
  assert.ok(xmlString.includes('<DLHDon') && xmlString.includes('</DLHDon>'), 'Expected <DLHDon>');
  assert.ok(xmlString.includes('<TTChung>') && xmlString.includes('</TTChung>'), 'Expected <TTChung>');
  assert.ok(xmlString.includes('<NDHDon>') && xmlString.includes('</NDHDon>'), 'Expected <NDHDon>');
  assert.ok(xmlString.includes('<TToan>') && xmlString.includes('</TToan>'), 'Expected <TToan>');
  assert.ok(xmlString.includes('<DSCKS>') && xmlString.includes('</DSCKS>'), 'Expected <DSCKS>');
  assert.ok(xmlString.includes('0316888999'), 'Expected seller MST 0316888999');
  assert.ok(xmlString.includes('VND'), 'Expected currency VND');
}

before(async () => {
  process.env.NODE_ENV = 'test';
  const db = getDb();
  initDatabase(db);
  seedDatabase(db);

  // Setup test customer B in DB if not existing
  const customerB = db.prepare('SELECT id FROM users WHERE id = 4').get();
  if (!customerB) {
    db.prepare(`
      INSERT INTO users (id, email, phone, password_hash, full_name, role)
      VALUES (4, 'customerb@gmail.com', '0933445566', 'hash', 'Customer B', 'customer');
    `).run();
  }

  adminToken = jwt.sign({ id: 1, email: 'admin@fastcar.vn', role: 'admin' }, JWT_SECRET, { expiresIn: '2h' });
  staffToken = jwt.sign({ id: 2, email: 'staff@fastcar.vn', role: 'staff' }, JWT_SECRET, { expiresIn: '2h' });
  customerAToken = jwt.sign({ id: 3, email: 'customer@gmail.com', role: 'customer' }, JWT_SECRET, { expiresIn: '2h' });
  customerBToken = jwt.sign({ id: 4, email: 'customerb@gmail.com', role: 'customer' }, JWT_SECRET, { expiresIn: '2h' });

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

describe('FastCar Milestone 4 API Suite (Reviews, Orders, E-Invoicing & AI Analytics)', () => {

  // ==========================================
  // SUITE 1: PRODUCT REVIEWS & VERIFIED BUYER (FR08)
  // ==========================================
  describe('1. Product Reviews & Verified Buyer Auto-Detection (FR08)', () => {

    test('1.1 POST /api/cars/1/reviews - Rejects unauthenticated submission with 401', async () => {
      const res = await apiPost('/api/cars/1/reviews', { rating: 5, comment: 'Tuyệt vời' });
      assert.equal(res.status, 401);
    });

    test('1.2 POST /api/cars/1/reviews - Boundary B15: Rejects rating out of bounds (0, 6, -1) with 400', async () => {
      const res0 = await apiPost('/api/cars/1/reviews', { rating: 0, comment: 'Xe tệ' }, customerAToken);
      assert.equal(res0.status, 400);

      const res6 = await apiPost('/api/cars/1/reviews', { rating: 6, comment: 'Xe siêu đỉnh' }, customerAToken);
      assert.equal(res6.status, 400);

      const resNegative = await apiPost('/api/cars/1/reviews', { rating: -1, comment: 'Xe lỗi' }, customerAToken);
      assert.equal(resNegative.status, 400);
    });

    test('1.3 POST /api/cars/1/reviews - Rejects empty comment with 400 Bad Request', async () => {
      const res = await apiPost('/api/cars/1/reviews', { rating: 5, comment: '   ' }, customerAToken);
      assert.equal(res.status, 400);
    });

    test('1.4 POST /api/cars/99999/reviews - Rejects non-existent car with 404 Not Found', async () => {
      const res = await apiPost('/api/cars/99999/reviews', { rating: 5, comment: 'Xe khong ton tai' }, customerAToken);
      assert.equal(res.status, 404);
    });

    test('1.5 POST /api/cars/2/reviews - Customer B without completed order submits review -> is_verified_buyer: false, status: pending', async () => {
      const res = await apiPost('/api/cars/2/reviews', {
        rating: 4,
        title: 'Cảm giác lái tốt',
        comment: 'Tôi vừa chạy thử mẫu EQS, cảm giác đầm chắc và cách âm tốt.',
        media_urls: ['https://images.unsplash.com/photo-1542282088-72c9c27ed0cd']
      }, customerBToken);

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.is_verified_buyer, false);
      assert.equal(data.review.status, 'pending');
    });

    test('1.6 POST /api/cars/1/reviews - Verified buyer auto-detection: Customer A with completed order for Car 1 submits review -> is_verified_buyer: true', async () => {
      // Ensure order 1 is completed for user_id = 3 (Customer A) containing Car 1 (VF8)
      getDb().prepare("UPDATE orders SET status = 'completed' WHERE id = 1").run();

      const res = await apiPost('/api/cars/1/reviews', {
        rating: 5,
        title: 'Chính chủ sở hữu đánh giá VF8',
        comment: 'Sau 1 tháng nhận xe từ FastCar Mucardi, xe vận hành cực kỳ ổn định, tiết kiệm chi phí sạc pin.',
        media_urls: ['https://images.unsplash.com/photo-1542282088-72c9c27ed0cd']
      }, customerAToken);

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.is_verified_buyer, true);
      assert.equal(data.review.is_verified_buyer, true);
    });

    test('1.7 GET /api/cars/1/reviews - Public reviews endpoint returns star distribution and approved reviews list', async () => {
      const res = await apiGet('/api/cars/1/reviews');
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.total_reviews >= 1);
      assert.ok(data.avg_rating >= 1 && data.avg_rating <= 5);
      assert.ok(data.distribution !== undefined);
      assert.ok(Array.isArray(data.reviews));
    });

    test('1.8 GET /api/cars/1/reviews - Public reviews endpoint hides unapproved (pending) reviews', async () => {
      const res = await apiGet('/api/cars/1/reviews');
      const data = await res.json();
      // Any reviews returned must have status 'approved'
      for (const r of data.reviews) {
        assert.equal(r.status, 'approved');
      }
    });

    test('1.9 GET /api/cars/1 - Car detail endpoint calculates rating_avg and total_reviews correctly from approved reviews', async () => {
      const res = await apiGet('/api/cars/1');
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.car.rating_avg >= 1 && data.car.rating_avg <= 5);
      assert.ok(data.car.total_reviews >= 1);
    });
  });

  // ==========================================
  // SUITE 2: ADMIN REVIEW MODERATION & REPLY (FR08, FR02)
  // ==========================================
  describe('2. Admin Review Moderation & Official Reply (FR08, FR02)', () => {

    test('2.1 GET /api/admin/reviews - Rejects unauthenticated request with 401', async () => {
      const res = await apiGet('/api/admin/reviews');
      assert.equal(res.status, 401);
    });

    test('2.2 GET /api/admin/reviews - Rejects regular customer role with 403 Forbidden', async () => {
      const res = await apiGet('/api/admin/reviews', customerAToken);
      assert.equal(res.status, 403);
    });

    test('2.3 GET /api/admin/reviews - Admin retrieves list of all reviews with status filtering', async () => {
      const resAll = await apiGet('/api/admin/reviews', adminToken);
      assert.equal(resAll.status, 200);
      const dataAll = await resAll.json();
      assert.ok(dataAll.reviews.length >= 2);

      const resPending = await apiGet('/api/admin/reviews?status=pending', adminToken);
      assert.equal(resPending.status, 200);
      const dataPending = await resPending.json();
      for (const r of dataPending.reviews) {
        assert.equal(r.status, 'pending');
      }
    });

    test('2.4 PUT /api/admin/reviews/:id/status - Admin approves pending review -> updates status to approved', async () => {
      // Find a pending review
      const resPending = await apiGet('/api/admin/reviews?status=pending', adminToken);
      const dataPending = await resPending.json();
      const targetReview = dataPending.reviews[0];

      if (targetReview) {
        const res = await apiPut(`/api/admin/reviews/${targetReview.id}/status`, { status: 'approved' }, adminToken);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.success, true);
        assert.equal(data.review.status, 'approved');
      }
    });

    test('2.5 PUT /api/admin/reviews/:id/status - Admin rejects review -> updates status to rejected', async () => {
      const res = await apiPut('/api/admin/reviews/1/status', { status: 'rejected' }, adminToken);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.review.status, 'rejected');

      // Re-approve for downstream tests
      await apiPut('/api/admin/reviews/1/status', { status: 'approved' }, adminToken);
    });

    test('2.6 PUT /api/admin/reviews/:id/status - Rejects invalid status value with 400', async () => {
      const res = await apiPut('/api/admin/reviews/1/status', { status: 'invalid_status' }, adminToken);
      assert.equal(res.status, 400);
    });

    test('2.7 PUT /api/admin/reviews/99999/status - Returns 404 for non-existent review', async () => {
      const res = await apiPut('/api/admin/reviews/99999/status', { status: 'approved' }, adminToken);
      assert.equal(res.status, 404);
    });

    test('2.8 POST /api/admin/reviews/:id/reply - Admin submits official reply -> updates admin_reply with 200 OK', async () => {
      const res = await apiPost('/api/admin/reviews/1/reply', {
        reply_text: 'FastCar Mucardi cảm ơn quý khách đã tin tưởng và đồng hành cùng chúng tôi!'
      }, adminToken);

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.review.admin_reply.includes('FastCar Mucardi cảm ơn quý khách'));
    });

    test('2.9 POST /api/admin/reviews/:id/reply - Rejects empty reply with 400 Bad Request', async () => {
      const res = await apiPost('/api/admin/reviews/1/reply', { reply_text: '   ' }, adminToken);
      assert.equal(res.status, 400);
    });
  });

  // ==========================================
  // SUITE 3: ORDER MANAGEMENT & LIFECYCLE (FR10)
  // ==========================================
  describe('3. Order Management & Lifecycle Transitions (FR10)', () => {

    test('3.1 POST /api/orders - Rejects unauthenticated order creation with 401', async () => {
      const res = await apiPost('/api/orders', { customer_name: 'Nguyen Van A' });
      assert.equal(res.status, 401);
    });

    test('3.2 POST /api/orders - Rejects empty items array or missing customer info with 400', async () => {
      const resEmptyItems = await apiPost('/api/orders', {
        customer_name: 'Nguyen Van A',
        customer_phone: '0987654321',
        shipping_address: 'Hanoi',
        items: []
      }, customerAToken);
      assert.equal(resEmptyItems.status, 400);

      const resMissingInfo = await apiPost('/api/orders', {
        customer_name: '',
        items: [{ item_type: 'car', item_id: 1, quantity: 1 }]
      }, customerAToken);
      assert.equal(resMissingInfo.status, 400);
    });

    test('3.3 POST /api/orders - Customer creates car deposit order -> returns 201 Created with order_code and pending status', async () => {
      const res = await apiPost('/api/orders', {
        customer_name: 'Tran Customer A',
        customer_phone: '0988776655',
        customer_email: 'customerA@gmail.com',
        shipping_address: 'Showroom FastCar Pham Hung, Ha Noi',
        payment_method: 'deposit_online',
        deposit_amount: 50000000,
        items: [
          { item_type: 'car', item_id: 2, quantity: 1, color: 'Đen Obsidian' }
        ]
      }, customerAToken);

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.order_code.startsWith('ORD-'));
      assert.ok(data.order.total_amount > 0);
      assert.equal(data.order.deposit_amount, 50000000);
      assert.equal(data.order.status, 'pending');

      createdOrderId = data.id || data.order_id;
    });

    test('3.4 POST /api/orders - Customer creates accessories order -> accurately computes quantity * price subtotal', async () => {
      const res = await apiPost('/api/orders', {
        customer_name: 'Tran Customer A',
        customer_phone: '0988776655',
        shipping_address: 'Keangnam Tower Hanoi',
        payment_method: 'card',
        items: [
          { item_type: 'accessory', item_id: 1, quantity: 2 },
          { item_type: 'accessory', item_id: 2, quantity: 1 }
        ]
      }, customerAToken);

      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.equal(data.order.items.length, 2);
      assert.ok(data.order.total_amount > 0);
    });

    test('3.5 GET /api/orders - Customer lists own orders; Admin lists all orders', async () => {
      const resCust = await apiGet('/api/orders', customerAToken);
      assert.equal(resCust.status, 200);
      const dataCust = await resCust.json();
      assert.ok(dataCust.orders.length >= 1);
      for (const o of dataCust.orders) {
        assert.equal(o.user_id, 3);
      }

      const resAdmin = await apiGet('/api/orders', adminToken);
      assert.equal(resAdmin.status, 200);
      const dataAdmin = await resAdmin.json();
      assert.ok(dataAdmin.orders.length >= dataCust.orders.length);
    });

    test('3.6 GET /api/orders/:id - Customer retrieves order detail; rejects cross-user access (Customer B viewing Customer A) with 403', async () => {
      // Customer A views own order
      const resA = await apiGet(`/api/orders/${createdOrderId}`, customerAToken);
      assert.equal(resA.status, 200);
      const dataA = await resA.json();
      assert.equal(dataA.order.id, createdOrderId);

      // Customer B tries to view Customer A's order -> 403 Forbidden
      const resB = await apiGet(`/api/orders/${createdOrderId}`, customerBToken);
      assert.equal(resB.status, 403);
    });

    test('3.7 PUT /api/admin/orders/:id/status - Admin cycles order through lifecycle transitions: pending -> confirmed -> processing -> delivering -> completed', async () => {
      const transitions = ['confirmed', 'processing', 'delivering', 'completed'];

      for (const st of transitions) {
        const res = await apiPut(`/api/admin/orders/${createdOrderId}/status`, { status: st }, adminToken);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.order.status, st);
      }
    });

    test('3.8 PUT /api/admin/orders/:id/status - Rejects invalid status with 400 and non-existent order with 404', async () => {
      const resInv = await apiPut(`/api/admin/orders/${createdOrderId}/status`, { status: 'flying' }, adminToken);
      assert.equal(resInv.status, 400);

      const res404 = await apiPut('/api/admin/orders/99999/status', { status: 'confirmed' }, adminToken);
      assert.equal(res404.status, 404);
    });
  });

  // ==========================================
  // SUITE 4: CIRCULAR 78 XML E-INVOICE GENERATION (FR10)
  // ==========================================
  describe('4. Circular 78 XML E-Invoice Generation (FR10)', () => {

    test('4.1 GET /api/invoices/:orderId/xml - Rejects unauthenticated request with 401; returns 404 for non-existent order (B16)', async () => {
      const resUnauth = await apiGet('/api/invoices/1/xml');
      assert.equal(resUnauth.status, 401);

      const res404 = await apiGet('/api/invoices/99999/xml', adminToken);
      assert.equal(res404.status, 404);
    });

    test('4.2 GET /api/invoices/:orderId/xml - Boundary B17: Customer B requesting Customer A invoice returns 403 Forbidden', async () => {
      // Customer A's created order belongs to user 3. Customer B (user 4) requests it:
      const resCross = await apiGet(`/api/invoices/${createdOrderId}/xml`, customerBToken);
      assert.equal(resCross.status, 403);
    });

    test('4.3 GET /api/invoices/:orderId/xml - Order owner and Admin export Circular 78 XML with 200 OK and valid fiscal tags', async () => {
      // Owner (Customer A)
      const resOwner = await apiGet('/api/invoices/1/xml', customerAToken);
      assert.equal(resOwner.status, 200);
      assert.ok(resOwner.headers.get('content-type').includes('application/xml'));
      const xmlOwner = await resOwner.text();
      assertXmlCircular78(xmlOwner);

      // Admin
      const resAdmin = await apiGet('/api/invoices/1/xml', adminToken);
      assert.equal(resAdmin.status, 200);
      const xmlAdmin = await resAdmin.text();
      assertXmlCircular78(xmlAdmin);
    });
  });

  // ==========================================
  // SUITE 5: PDF E-INVOICE GENERATION (FR10)
  // ==========================================
  describe('5. ISO PDF 1.4 Binary E-Invoice Generation (FR10)', () => {

    test('5.1 GET /api/invoices/:orderId/pdf - Cross-user access is blocked with 403 Forbidden', async () => {
      const resCross = await apiGet(`/api/invoices/${createdOrderId}/pdf`, customerBToken);
      assert.equal(resCross.status, 403);
    });

    test('5.2 GET /api/invoices/:orderId/pdf - Order owner and Admin export valid PDF stream (%PDF-1.4)', async () => {
      const res = await apiGet('/api/invoices/1/pdf', customerAToken);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'application/pdf');

      const arrayBuf = await res.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      assert.ok(buf.length > 500, 'PDF buffer size should be substantial');

      // Verify magic bytes
      const header = buf.subarray(0, 8).toString('utf8');
      assert.ok(header.startsWith('%PDF-1.4'), 'Expected %PDF-1.4 header');

      // Verify EOF marker
      const tail = buf.subarray(buf.length - 20).toString('utf8');
      assert.ok(tail.includes('%%EOF'), 'Expected %%EOF marker');
    });
  });

  // ==========================================
  // SUITE 6: AI ANALYTICS DASHBOARD & FORECASTING (FR11)
  // ==========================================
  describe('6. AI Analytics Dashboard & Demand Forecasting (FR11)', () => {

    test('6.1 GET /api/admin/analytics/revenue - Rejects customer with 403; Admin retrieves revenue stats and chart_data', async () => {
      const resCust = await apiGet('/api/admin/analytics/revenue', customerAToken);
      assert.equal(resCust.status, 403);

      const resAdmin = await apiGet('/api/admin/analytics/revenue', adminToken);
      assert.equal(resAdmin.status, 200);
      const data = await resAdmin.json();
      assert.equal(data.success, true);
      assert.ok(data.total_revenue !== undefined);
      assert.ok(data.chart_data !== undefined || data.monthly !== undefined);
      assert.ok(data.completed_orders !== undefined);
    });

    test('6.2 GET /api/admin/analytics/top-sellers - Admin retrieves top-sellers leaderboard', async () => {
      const res = await apiGet('/api/admin/analytics/top-sellers', adminToken);
      assert.equal(res.status, 200);
      const data = await res.json();
      const list = data.top_sellers || data.data || data;
      assert.ok(Array.isArray(list));
      assert.ok(list.length >= 1);
      assert.ok(list[0].car_name !== undefined || list[0].name !== undefined);
    });

    test('6.3 GET /api/admin/analytics/demand-forecast - Admin retrieves market demand predictions and restock alerts', async () => {
      const res = await apiGet('/api/admin/analytics/demand-forecast', adminToken);
      assert.equal(res.status, 200);
      const data = await res.json();
      const forecasts = data.forecast || data.forecasts || data;
      assert.ok(Array.isArray(forecasts));
      assert.ok(forecasts.length >= 1);

      const first = forecasts[0];
      assert.ok(first.name !== undefined || first.car_name !== undefined);
      assert.ok(first.predicted_demand !== undefined || first.predicted_sales !== undefined);
      assert.ok(first.restock_recommended !== undefined || first.restock_alert !== undefined);
      assert.ok(['high', 'medium', 'low'].includes(first.urgency));
    });

    test('6.4 GET /api/admin/analytics/dashboard - Admin retrieves consolidated executive dashboard summary', async () => {
      const res = await apiGet('/api/admin/analytics/dashboard', adminToken);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok(data.kpi !== undefined);
      assert.ok(data.top_sellers !== undefined);
      assert.ok(data.revenue_chart !== undefined);
    });
  });

  // ==========================================
  // SUITE 7: INTEGRATION WORKFLOW & BOUNDARY INTEGRITY
  // ==========================================
  describe('7. Integration Workflow & Boundary Integrity', () => {

    test('7.1 End-to-end cycle: Order -> Completed -> Verified Review -> Admin Approval -> Rating Average Update', async () => {
      // 1. Customer B creates order for Car 2
      const orderRes = await apiPost('/api/orders', {
        customer_name: 'Customer B E2E',
        customer_phone: '0977665544',
        shipping_address: 'Showroom Da Nang',
        payment_method: 'full_cash',
        items: [{ item_type: 'car', item_id: 2, quantity: 1 }]
      }, customerBToken);
      assert.equal(orderRes.status, 201);
      const orderData = await orderRes.json();
      const orderId = orderData.id || orderData.order_id;

      // 2. Admin completes the order
      const completeRes = await apiPut(`/api/admin/orders/${orderId}/status`, { status: 'completed' }, adminToken);
      assert.equal(completeRes.status, 200);

      // 3. Customer B posts review for Car 2 -> is_verified_buyer MUST BE true
      const reviewRes = await apiPost('/api/cars/2/reviews', {
        rating: 5,
        title: 'Trải nghiệm mua xe tuyệt hảo',
        comment: 'Quy trình đặt cọc và nhận hóa đơn điện tử Circular 78 tại FastCar rất nhanh chóng.'
      }, customerBToken);
      assert.equal(reviewRes.status, 201);
      const reviewData = await reviewRes.json();
      assert.equal(reviewData.is_verified_buyer, true);
      const reviewId = reviewData.review_id || reviewData.review.id;

      // 4. Admin approves the review
      const approveRes = await apiPut(`/api/admin/reviews/${reviewId}/status`, { status: 'approved' }, adminToken);
      assert.equal(approveRes.status, 200);

      // 5. Check Car 2 details: rating_avg is updated and review is counted
      const carRes = await apiGet('/api/cars/2');
      assert.equal(carRes.status, 200);
      const carData = await carRes.json();
      assert.ok(carData.car.total_reviews >= 1);
      assert.equal(carData.car.rating_avg, 5.0);
    });
  });
});
