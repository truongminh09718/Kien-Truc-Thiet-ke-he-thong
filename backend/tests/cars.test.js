/**
 * FastCar Mucardi Automated Car Catalog, Comparison & Admin Inventory Test Suite
 * Covers Milestone 2: FR03 (Catalog & 360 Details), FR05 (Head-to-head Comparison), FR09 (Admin Inventory & Accessories)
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
let temp2faToken;

// Reusable HTTP helpers using native fetch
function authHeaders(token) {
  return token ? { 'Authorization': `Bearer ${token}` } : {};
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

async function apiDelete(endpoint, token) {
  return fetch(`${baseUrl}${endpoint}`, {
    method: 'DELETE',
    headers: authHeaders(token)
  });
}

before(async () => {
  process.env.NODE_ENV = 'test';
  const db = getDb();
  initDatabase(db);
  seedDatabase(db);

  // Generate tokens directly for deterministic test execution
  adminToken = jwt.sign({ id: 1, email: 'admin@fastcar.vn', role: 'admin' }, JWT_SECRET, { expiresIn: '2h' });
  customerToken = jwt.sign({ id: 3, email: 'customer@gmail.com', role: 'customer' }, JWT_SECRET, { expiresIn: '2h' });
  temp2faToken = jwt.sign({ id: 1, email: 'admin@fastcar.vn', purpose: '2fa_verification' }, JWT_SECRET, { expiresIn: '15m' });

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

describe('FastCar Cars & Admin API Suite (Milestone 2: FR03, FR05, FR09)', () => {

  // =========================================================================
  // 1. PUBLIC CAR CATALOG & MULTI-FILTERING (FR03)
  // =========================================================================
  describe('1. Public Car Catalog & Multi-Filtering (FR03)', () => {
    test('GET /api/cars - Returns default paginated cars catalog with expected schema', async () => {
      const res = await apiGet('/api/cars');
      assert.strictEqual(res.status, 200);
      const data = await res.json();

      assert.strictEqual(typeof data.total, 'number');
      assert.ok(data.total >= 12, 'Catalog should contain at least 12 seeded cars');
      assert.strictEqual(data.page, 1);
      assert.ok(Array.isArray(data.cars), 'Expected cars array');
      assert.ok(data.cars.length > 0);

      const firstCar = data.cars[0];
      assert.ok(firstCar.id, 'Car must have id');
      assert.ok(firstCar.name, 'Car must have name');
      assert.ok(firstCar.price !== undefined, 'Car must have price');
      assert.ok(firstCar.thumbnail, 'Car must have thumbnail');
      assert.ok(firstCar.body_type, 'Car must have body_type');
      assert.ok(firstCar.fuel_type, 'Car must have fuel_type');
      assert.ok(firstCar.condition, 'Car must have condition');
    });

    test('GET /api/cars - Custom pagination (page=2, limit=5)', async () => {
      const res1 = await apiGet('/api/cars?page=1&limit=5');
      assert.strictEqual(res1.status, 200);
      const data1 = await res1.json();
      assert.strictEqual(data1.cars.length, 5);

      const res2 = await apiGet('/api/cars?page=2&limit=5');
      assert.strictEqual(res2.status, 200);
      const data2 = await res2.json();
      assert.strictEqual(data2.page, 2);
      assert.strictEqual(data2.limit, 5);
      assert.strictEqual(data2.cars.length, 5);
      assert.notStrictEqual(data1.cars[0].id, data2.cars[0].id, 'Page 2 first car must differ from Page 1 first car');
    });

    test('GET /api/cars - Filter by Brand slug (brand=vinfast)', async () => {
      const res = await apiGet('/api/cars?brand=vinfast');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.cars.length >= 1);
      data.cars.forEach(c => {
        assert.ok(c.brand_id === 1 || (c.brand_slug && c.brand_slug === 'vinfast') || c.brand_name === 'VinFast' || c.brand === 'VinFast');
      });
    });

    test('GET /api/cars - Filter by Body Type (body=SUV)', async () => {
      const res = await apiGet('/api/cars?body=SUV');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.cars.length >= 5);
      data.cars.forEach(c => {
        assert.strictEqual(c.body_type, 'SUV');
      });
    });

    test('GET /api/cars - Filter by Fuel Type (fuel=Điện)', async () => {
      const res = await apiGet('/api/cars?fuel=Điện');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.cars.length >= 4);
      data.cars.forEach(c => {
        assert.strictEqual(c.fuel_type, 'Điện');
      });
    });

    test('GET /api/cars - Filter by Condition (condition=used)', async () => {
      const res = await apiGet('/api/cars?condition=used');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.cars.length >= 3);
      data.cars.forEach(c => {
        assert.strictEqual(c.condition, 'used');
      });
    });

    test('GET /api/cars - Filter by Price Range (min_price=1000000000 & max_price=2000000000)', async () => {
      const res = await apiGet('/api/cars?min_price=1000000000&max_price=2000000000');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.cars.length >= 2);
      data.cars.forEach(c => {
        assert.ok(c.price >= 1000000000 && c.price <= 2000000000, `Car price ${c.price} must be within range`);
      });
    });

    test('GET /api/cars - Combinatorial Filter: body=SUV & fuel=Điện & condition=new', async () => {
      const res = await apiGet('/api/cars?body=SUV&fuel=Điện&condition=new');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.ok(data.cars.length >= 2);
      data.cars.forEach(c => {
        assert.strictEqual(c.body_type, 'SUV');
        assert.strictEqual(c.fuel_type, 'Điện');
        assert.strictEqual(c.condition, 'new');
      });
    });

    test('GET /api/cars - Boundary: Out-of-bounds price returns empty list with 200 OK', async () => {
      const res = await apiGet('/api/cars?min_price=90000000000');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.total, 0);
      assert.strictEqual(data.cars.length, 0);
    });
  });

  // =========================================================================
  // 2. CAR SORTING (FR03)
  // =========================================================================
  describe('2. Car Sorting (FR03)', () => {
    test('GET /api/cars?sort=price-asc - Correct ascending price sort order', async () => {
      const res = await apiGet('/api/cars?sort=price-asc&limit=12');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      for (let i = 0; i < data.cars.length - 1; i++) {
        assert.ok(data.cars[i].price <= data.cars[i + 1].price, `Price ${data.cars[i].price} must be <= ${data.cars[i+1].price}`);
      }
    });

    test('GET /api/cars?sort=price-desc - Correct descending price sort order', async () => {
      const res = await apiGet('/api/cars?sort=price-desc&limit=12');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      for (let i = 0; i < data.cars.length - 1; i++) {
        assert.ok(data.cars[i].price >= data.cars[i + 1].price, `Price ${data.cars[i].price} must be >= ${data.cars[i+1].price}`);
      }
    });

    test('GET /api/cars?sort=year-desc - Correct newest year sort order', async () => {
      const res = await apiGet('/api/cars?sort=year-desc&limit=12');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      for (let i = 0; i < data.cars.length - 1; i++) {
        assert.ok(data.cars[i].year >= data.cars[i + 1].year, `Year ${data.cars[i].year} must be >= ${data.cars[i+1].year}`);
      }
    });

    test('GET /api/cars?sort=rating-desc - Correct highest rating sort order', async () => {
      const res = await apiGet('/api/cars?sort=rating-desc&limit=12');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      for (let i = 0; i < data.cars.length - 1; i++) {
        const r1 = data.cars[i].rating_avg || 0;
        const r2 = data.cars[i + 1].rating_avg || 0;
        assert.ok(r1 >= r2, `Rating ${r1} must be >= ${r2}`);
      }
    });
  });

  // =========================================================================
  // 3. BRANDS AGGREGATION (FR03)
  // =========================================================================
  describe('3. Brands Aggregation (FR03)', () => {
    test('GET /api/cars/brands - Returns brand list with accurate car counts', async () => {
      const res = await apiGet('/api/cars/brands');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      const brands = Array.isArray(data) ? data : (data.brands || []);

      assert.ok(brands.length >= 9, 'Must return all 9 seeded brands');
      const vf = brands.find(b => b.slug === 'vinfast' || b.name === 'VinFast');
      assert.ok(vf, 'VinFast brand must be present');
      const count = vf.car_count !== undefined ? vf.car_count : vf.count;
      assert.ok(count >= 1, 'VinFast should have at least 1 car count');

      const mb = brands.find(b => b.slug === 'mercedes-benz' || b.name === 'Mercedes-Benz');
      assert.ok(mb, 'Mercedes-Benz brand must be present');
      const mbCount = mb.car_count !== undefined ? mb.car_count : mb.count;
      assert.ok(mbCount >= 2, 'Mercedes-Benz should have at least 2 cars');
    });
  });

  // =========================================================================
  // 4. CAR DETAILS & 360 VIEWS STUDIO (FR03)
  // =========================================================================
  describe('4. Car Details & 360 Studio (FR03)', () => {
    test('GET /api/cars/:id - Returns full car detail with categorized specs and 360 views', async () => {
      const res = await apiGet('/api/cars/1');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      const car = data.car || data;

      assert.strictEqual(car.id, 1);
      assert.strictEqual(car.name, 'VinFast VF 8 Plus 2026');
      assert.strictEqual(car.price, 1250000000);
      assert.ok(car.video_url, 'Must provide video review URL');
      assert.strictEqual(car.rating_avg, 5, 'Seeded review rating should be 5');

      // Verify specs
      assert.ok(Array.isArray(car.specs), 'Car details must provide specs array');
      assert.ok(car.specs.length >= 10, 'VF 8 should have 10+ specs');
      const hasPower = car.specs.some(s => s.spec_name.includes('Công suất') && s.spec_value.includes('402 HP'));
      assert.ok(hasPower, 'Expected spec: Công suất tối đa 402 HP');

      // Verify 360 views
      assert.ok(Array.isArray(car.views_360), 'Car details must provide views_360 array');
      assert.ok(car.views_360.length >= 9, 'Must have 8 exterior angle frames + 1 interior panorama');
      const exteriorFrames = car.views_360.filter(v => v.view_type === 'exterior');
      const interiorFrames = car.views_360.filter(v => v.view_type === 'interior');
      assert.strictEqual(exteriorFrames.length, 8, 'Expected 8 exterior angles');
      assert.strictEqual(interiorFrames.length, 1, 'Expected 1 interior panorama');
    });

    test('GET /api/cars/:id - Returns 404 for non-existent car ID', async () => {
      const res = await apiGet('/api/cars/99999');
      assert.strictEqual(res.status, 404);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    test('GET /api/cars/:id - Returns 404 for malformed ID string', async () => {
      const res = await apiGet('/api/cars/unknown-car-slug-xyz');
      assert.strictEqual(res.status, 404);
    });
  });

  // =========================================================================
  // 5. HEAD-TO-HEAD CAR COMPARISON (FR05)
  // =========================================================================
  describe('5. Head-to-Head Car Comparison (FR05)', () => {
    test('GET /api/cars/compare?ids=1,2 - Dynamic comparison with winner computation', async () => {
      const res = await apiGet('/api/cars/compare?ids=1,2');
      assert.strictEqual(res.status, 200);
      const data = await res.json();

      assert.ok(Array.isArray(data.cars), 'Expected cars array');
      assert.strictEqual(data.cars.length, 2);
      assert.strictEqual(data.cars[0].id, 1);
      assert.strictEqual(data.cars[1].id, 2);

      assert.ok(Array.isArray(data.comparisons), 'Expected comparisons array');
      assert.ok(data.comparisons.length > 0);

      // Verify price comparison winner: VF 8 (1.25B) vs EQE (3.999B) -> Car 1 wins
      const priceComp = data.comparisons.find(c => c.spec_name.toLowerCase().includes('giá'));
      assert.ok(priceComp, 'Expected price comparison row');
      assert.strictEqual(priceComp.winner, 1, 'Car 1 should win on price (more affordable)');
      assert.ok(priceComp.highlight_note, 'Expected highlight note for price winner');

      // Verify torque comparison winner: VF 8 (620 Nm) vs EQE (858 Nm) -> Car 2 wins
      const torqueComp = data.comparisons.find(c => c.spec_name.toLowerCase().includes('mô-men xoắn'));
      assert.ok(torqueComp, 'Expected torque comparison row');
      assert.strictEqual(torqueComp.winner, 2, 'Car 2 should win on torque (858 Nm > 620 Nm)');
    });

    test('GET /api/cars/compare - Rejects missing ids query param with 400', async () => {
      const res = await apiGet('/api/cars/compare');
      assert.strictEqual(res.status, 400);
      const data = await res.json();
      assert.strictEqual(data.success, false);
    });

    test('GET /api/cars/compare?ids=1 - Rejects single car ID with 400 (requires at least 2 cars)', async () => {
      const res = await apiGet('/api/cars/compare?ids=1');
      assert.strictEqual(res.status, 400);
    });

    test('GET /api/cars/compare?ids=1,2,3,4 - Rejects > 3 cars comparison with 400', async () => {
      const res = await apiGet('/api/cars/compare?ids=1,2,3,4');
      assert.strictEqual(res.status, 400);
    });

    test('GET /api/cars/compare?ids=99998,99999 - Returns 404 for non-existent cars', async () => {
      const res = await apiGet('/api/cars/compare?ids=99998,99999');
      assert.ok(res.status === 404 || res.status === 400);
    });
  });

  // =========================================================================
  // 6. ACCESSORIES CATALOG & COMPATIBILITY (FR09)
  // =========================================================================
  describe('6. Accessories Catalog & Compatibility (FR09)', () => {
    test('GET /api/cars/accessories - Returns all seeded accessories', async () => {
      const res = await apiGet('/api/cars/accessories');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.accessories || []);
      assert.ok(list.length >= 7, 'Expected at least 7 seeded accessories');

      const item = list[0];
      assert.ok(item.id);
      assert.ok(item.name);
      assert.ok(item.category);
      assert.ok(item.price);
    });

    test('GET /api/cars/accessories?category=Sạc điện - Filters by category', async () => {
      const res = await apiGet('/api/cars/accessories?category=Sạc điện');
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      const list = Array.isArray(data) ? data : (data.accessories || []);
      assert.ok(list.length >= 2);
      list.forEach(a => {
        assert.strictEqual(a.category, 'Sạc điện');
      });
    });
  });

  // =========================================================================
  // 7. ADMIN RBAC & GATING ENFORCEMENT (FR02, FR09)
  // =========================================================================
  describe('7. Admin RBAC & Gating Enforcement (FR02, FR09)', () => {
    test('POST /api/admin/cars - Rejects unauthenticated request with 401', async () => {
      const res = await apiPost('/api/admin/cars', { name: 'Unauthorized Car' });
      assert.strictEqual(res.status, 401);
    });

    test('PUT /api/admin/cars/1 - Rejects unauthenticated request with 401', async () => {
      const res = await apiPut('/api/admin/cars/1', { price: 999999 });
      assert.strictEqual(res.status, 401);
    });

    test('DELETE /api/admin/cars/1 - Rejects unauthenticated request with 401', async () => {
      const res = await apiDelete('/api/admin/cars/1');
      assert.strictEqual(res.status, 401);
    });

    test('POST /api/admin/cars - Rejects intermediate 2FA staging token with 401 REQUIRE_2FA', async () => {
      const res = await apiPost('/api/admin/cars', { name: '2FA Bypassed Car' }, temp2faToken);
      assert.strictEqual(res.status, 401);
      const data = await res.json();
      assert.strictEqual(data.code, 'REQUIRE_2FA');
    });

    test('POST /api/admin/cars - Rejects regular customer token with 403 Forbidden', async () => {
      const res = await apiPost('/api/admin/cars', { name: 'Customer Injected Car' }, customerToken);
      assert.strictEqual(res.status, 403);
    });

    test('PUT /api/admin/cars/1 - Rejects customer token with 403 Forbidden', async () => {
      const res = await apiPut('/api/admin/cars/1', { price: 1000 }, customerToken);
      assert.strictEqual(res.status, 403);
    });

    test('DELETE /api/admin/cars/1 - Rejects customer token with 403 Forbidden', async () => {
      const res = await apiDelete('/api/admin/cars/1', customerToken);
      assert.strictEqual(res.status, 403);
    });

    test('POST /api/admin/accessories - Rejects customer token with 403 Forbidden', async () => {
      const res = await apiPost('/api/admin/accessories', { name: 'Unauthorized Acc' }, customerToken);
      assert.strictEqual(res.status, 403);
    });
  });

  // =========================================================================
  // 8. ADMIN CAR & ACCESSORY CRUD LIFECYCLE (FR09)
  // =========================================================================
  describe('8. Admin Car & Accessory CRUD Lifecycle (FR09)', () => {
    let createdCarId;
    let createdAccId;

    test('POST /api/admin/cars - Admin creates a new luxury car with full specs', async () => {
      const newCarPayload = {
        name: 'FastCar Hyperion GT 2026',
        brand_id: 1,
        body_type: 'Coupe',
        fuel_type: 'Điện',
        condition: 'new',
        year: 2026,
        price: 3200000000,
        original_price: 3400000000,
        discount_percent: 5.8,
        badge: 'Siêu xe điện',
        thumbnail: 'https://images.unsplash.com/photo-1542282088-72c9c27ed0cd?w=800',
        video_url: 'https://youtube.com/watch?v=hyperion_gt',
        description: 'Mẫu siêu xe điện thể thao phiên bản giới hạn kỷ niệm thành lập FastCar Mucardi.',
        stock_quantity: 3,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '650 HP', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '2.8 giây', is_highlight: 1 }
        ]
      };

      const res = await apiPost('/api/admin/cars', newCarPayload, adminToken);
      assert.ok(res.status === 200 || res.status === 201, `Expected 200/201, got ${res.status}`);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      createdCarId = data.car_id || data.id || (data.car && data.car.id);
      assert.ok(createdCarId, 'Expected created car ID');
    });

    test('GET /api/cars/:id - Verify created car appears in public catalog with specs', async () => {
      assert.ok(createdCarId);
      const res = await apiGet(`/api/cars/${createdCarId}`);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      const car = data.car || data;
      assert.strictEqual(car.name, 'FastCar Hyperion GT 2026');
      assert.strictEqual(car.price, 3200000000);
      assert.ok(car.specs.some(s => s.spec_name === 'Công suất tối đa' && s.spec_value === '650 HP'));
    });

    test('PUT /api/admin/cars/:id - Admin updates price, stock, and badge', async () => {
      assert.ok(createdCarId);
      const updatePayload = {
        price: 3100000000,
        stock_quantity: 2,
        badge: 'Ưu đãi đặc quyền VIP'
      };

      const res = await apiPut(`/api/admin/cars/${createdCarId}`, updatePayload, adminToken);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);

      // Verify update in catalog
      const verifyRes = await apiGet(`/api/cars/${createdCarId}`);
      const verifyData = await verifyRes.json();
      const car = verifyData.car || verifyData;
      assert.strictEqual(car.price, 3100000000);
      assert.strictEqual(car.badge, 'Ưu đãi đặc quyền VIP');
    });

    test('POST /api/admin/cars/:id/360-views - Admin manages 360 view frame sets', async () => {
      assert.ok(createdCarId);
      const viewsPayload = {
        views: [
          { view_type: 'exterior', color_name: 'Xanh Titan', color_code: '#003366', angle_step: 0, frame_order: 0, image_url: 'https://test.com/360_0.jpg' },
          { view_type: 'exterior', color_name: 'Xanh Titan', color_code: '#003366', angle_step: 90, frame_order: 1, image_url: 'https://test.com/360_90.jpg' }
        ]
      };

      const res = await apiPost(`/api/admin/cars/${createdCarId}/360-views`, viewsPayload, adminToken);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
    });

    test('DELETE /api/admin/cars/:id - Admin deletes car and verifies cascade deletion', async () => {
      assert.ok(createdCarId);
      const res = await apiDelete(`/api/admin/cars/${createdCarId}`, adminToken);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);

      // Verify car no longer exists
      const verifyRes = await apiGet(`/api/cars/${createdCarId}`);
      assert.strictEqual(verifyRes.status, 404);
    });

    test('DELETE /api/admin/cars/:id - Returns 404 when deleting non-existent car', async () => {
      const res = await apiDelete('/api/admin/cars/99999', adminToken);
      assert.strictEqual(res.status, 404);
    });

    test('POST /api/admin/accessories - Admin creates new accessory', async () => {
      const accPayload = {
        name: 'Thảm cốp xe thông minh FastCar VIP',
        category: 'Nội thất',
        price: 1800000,
        stock_quantity: 15,
        image_url: 'https://test.com/acc.jpg',
        description: 'Chống trầy xước và chống thấm nước cao cấp',
        compatible_models: 'all'
      };

      const res = await apiPost('/api/admin/accessories', accPayload, adminToken);
      assert.ok(res.status === 200 || res.status === 201);
      const data = await res.json();
      assert.strictEqual(data.success, true);
      createdAccId = data.accessory_id || data.id;
      assert.ok(createdAccId);
    });

    test('PUT /api/admin/accessories/:id - Admin updates accessory price & stock', async () => {
      assert.ok(createdAccId);
      const res = await apiPut(`/api/admin/accessories/${createdAccId}`, { price: 1750000, stock_quantity: 10 }, adminToken);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
    });

    test('DELETE /api/admin/accessories/:id - Admin deletes accessory', async () => {
      assert.ok(createdAccId);
      const res = await apiDelete(`/api/admin/accessories/${createdAccId}`, adminToken);
      assert.strictEqual(res.status, 200);
      const data = await res.json();
      assert.strictEqual(data.success, true);
    });
  });
});
