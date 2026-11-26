const express = require('express');
const router = express.Router();
const { getDb } = require('../config/database');

/**
 * 1. GET /api/cars/brands - Brand list with vehicle count
 */
router.get('/brands', (req, res, next) => {
  try {
    const db = getDb();
    const rows = db.prepare(`
      SELECT b.id, b.name, b.name AS brand, b.slug, b.country, b.logo_url, b.description,
             COUNT(c.id) AS count,
             COUNT(c.id) AS car_count
      FROM brands b
      LEFT JOIN cars c ON c.brand_id = b.id AND c.status != 'discontinued'
      GROUP BY b.id
      ORDER BY count DESC, b.name ASC;
    `).all();

    res.json(rows);
  } catch (err) {
    next(err);
  }
});

/**
 * 2. GET /api/cars/autocomplete - Suggestions for search
 */
router.get('/autocomplete', (req, res, next) => {
  try {
    const db = getDb();
    const q = (req.query.q || '').trim();
    if (!q) {
      return res.json({ success: true, count: 0, suggestions: [], data: [] });
    }

    const pattern = `%${q}%`;
    const prefixPattern = `${q}%`;
    const rows = db.prepare(`
      SELECT c.id, c.name, c.price, c.thumbnail, c.body_type, c.fuel_type, b.name AS brand
      FROM cars c
      JOIN brands b ON c.brand_id = b.id
      WHERE c.status != 'discontinued'
        AND (c.name LIKE ? OR b.name LIKE ? OR c.body_type LIKE ? OR c.fuel_type LIKE ?)
      ORDER BY
        CASE
          WHEN c.name LIKE ? THEN 1
          WHEN b.name LIKE ? THEN 2
          WHEN c.body_type LIKE ? THEN 3
          ELSE 4
        END,
        c.price ASC
      LIMIT 8;
    `).all(pattern, pattern, pattern, pattern, prefixPattern, prefixPattern, prefixPattern);

    res.json({
      success: true,
      count: rows.length,
      suggestions: rows,
      data: rows
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Helper to parse numbers from strings like "402 HP", "620 Nm", "2.8 giây"
 */
function extractNumber(val) {
  if (typeof val === 'number') return val;
  if (!val) return null;
  const match = String(val).replace(/,/g, '.').match(/-?\d+(\.\d+)?/);
  return match ? parseFloat(match[0]) : null;
}

/**
 * 3. GET /api/cars/compare - Head-to-head comparison
 */
router.get('/compare', (req, res, next) => {
  try {
    const db = getDb();
    const idsParam = req.query.ids;
    if (!idsParam) {
      return res.status(400).json({
        success: false,
        error: 'Yêu cầu cung cấp ít nhất 2 ID xe để so sánh (?ids=1,2)'
      });
    }

    const ids = (Array.isArray(idsParam) ? idsParam : idsParam.split(','))
      .map(id => parseInt(id.trim(), 10))
      .filter(id => !isNaN(id));

    if (ids.length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Cần ít nhất 2 xe để thực hiện so sánh đối đầu'
      });
    }

    if (ids.length > 3) {
      return res.status(400).json({
        success: false,
        error: 'Chỉ hỗ trợ so sánh tối đa 3 xe đối đầu cùng lúc'
      });
    }

    const cars = [];
    for (const id of ids) {
      const car = db.prepare(`
        SELECT c.*, b.name AS brand, b.slug AS brand_slug, b.logo_url AS brand_logo
        FROM cars c
        JOIN brands b ON c.brand_id = b.id
        WHERE c.id = ? AND c.status != 'discontinued';
      `).get(id);

      if (!car) {
        return res.status(404).json({
          success: false,
          error: `Không tìm thấy xe có ID: ${id}`
        });
      }

      const specs = db.prepare(`
        SELECT id, category, spec_name, spec_value, unit, is_highlight, is_highlighted
        FROM car_specifications
        WHERE car_id = ?
        ORDER BY id ASC;
      `).all(id);

      car.specs = specs;
      cars.push(car);
    }

    // Comparison logic
    const car1 = cars[0];
    const car2 = cars[1];
    const comparisons = [];

    // Format helper VND
    const formatVND = num => {
      if (num >= 1e9) {
        return (num / 1e9).toFixed(num % 1e9 === 0 ? 0 : 2) + ' tỷ VNĐ';
      }
      return (num / 1e6).toFixed(0) + ' triệu VNĐ';
    };

    // 1. Compare Price (lower is better)
    let priceWinner = 0;
    let priceNote = 'Giá bán tương đương';
    if (car1.price < car2.price) {
      priceWinner = 1;
      const diff = car2.price - car1.price;
      priceNote = `${car1.name} có giá bán tiết kiệm hơn ${formatVND(diff)}`;
    } else if (car2.price < car1.price) {
      priceWinner = 2;
      const diff = car1.price - car2.price;
      priceNote = `${car2.name} có giá bán tiết kiệm hơn ${formatVND(diff)}`;
    }
    comparisons.push({
      category: 'Giá bán & Tình trạng',
      spec_name: 'Giá niêm yết',
      val1: formatVND(car1.price),
      val2: formatVND(car2.price),
      winner: priceWinner,
      highlight_note: priceNote
    });

    // 2. Compare Year
    let yearWinner = 0;
    let yearNote = 'Cùng năm sản xuất';
    if (car1.year > car2.year) {
      yearWinner = 1;
      yearNote = `${car1.name} đời mới hơn (${car1.year} so với ${car2.year})`;
    } else if (car2.year > car1.year) {
      yearWinner = 2;
      yearNote = `${car2.name} đời mới hơn (${car2.year} so với ${car1.year})`;
    }
    comparisons.push({
      category: 'Giá bán & Tình trạng',
      spec_name: 'Năm sản xuất',
      val1: String(car1.year),
      val2: String(car2.year),
      winner: yearWinner,
      highlight_note: yearNote
    });

    // 3. Compare Condition
    let condWinner = 0;
    if (car1.condition === 'new' && car2.condition === 'used') {
      condWinner = 1;
    } else if (car2.condition === 'new' && car1.condition === 'used') {
      condWinner = 2;
    }
    comparisons.push({
      category: 'Giá bán & Tình trạng',
      spec_name: 'Tình trạng xe',
      val1: car1.condition === 'new' ? 'Xe mới 100%' : 'Đã qua sử dụng',
      val2: car2.condition === 'new' ? 'Xe mới 100%' : 'Đã qua sử dụng',
      winner: condWinner,
      highlight_note: condWinner === 0 ? 'Tình trạng tương đương' : (condWinner === 1 ? `${car1.name} là xe mới nguyên bản` : `${car2.name} là xe mới nguyên bản`)
    });

    // 4. Compare Fuel Type & Body Type
    comparisons.push({
      category: 'Thông số chung',
      spec_name: 'Loại nhiên liệu',
      val1: car1.fuel_type,
      val2: car2.fuel_type,
      winner: 0,
      highlight_note: car1.fuel_type === car2.fuel_type ? 'Cùng loại nhiên liệu' : `${car1.fuel_type} vs ${car2.fuel_type}`
    });

    comparisons.push({
      category: 'Thông số chung',
      spec_name: 'Kiểu dáng thân xe',
      val1: car1.body_type,
      val2: car2.body_type,
      winner: 0,
      highlight_note: car1.body_type === car2.body_type ? 'Cùng phân khúc' : `${car1.body_type} vs ${car2.body_type}`
    });

    // 5. Compare Specs from car_specifications
    const specs1Map = new Map();
    car1.specs.forEach(s => specs1Map.set(s.spec_name.toLowerCase().trim(), s));

    const specs2Map = new Map();
    car2.specs.forEach(s => specs2Map.set(s.spec_name.toLowerCase().trim(), s));

    // Combine unique spec names
    const allSpecKeys = new Set([...specs1Map.keys(), ...specs2Map.keys()]);

    for (const key of allSpecKeys) {
      const s1 = specs1Map.get(key);
      const s2 = specs2Map.get(key);

      const category = (s1 && s1.category) || (s2 && s2.category) || 'Thông số chi tiết';
      const specName = (s1 && s1.spec_name) || (s2 && s2.spec_name);
      const val1 = s1 ? `${s1.spec_value}${s1.unit ? ' ' + s1.unit : ''}` : 'Chưa có thông số';
      const val2 = s2 ? `${s2.spec_value}${s2.unit ? ' ' + s2.unit : ''}` : 'Chưa có thông số';

      let winner = 0;
      let note = '';

      const num1 = s1 ? extractNumber(s1.spec_value) : null;
      const num2 = s2 ? extractNumber(s2.spec_value) : null;

      const lowerName = specName.toLowerCase();

      if (num1 !== null && num2 !== null && num1 !== num2) {
        if (lowerName.includes('tăng tốc') || lowerName.includes('0-100') || lowerName.includes('tiêu hao')) {
          // Lower is better
          if (num1 < num2) {
            winner = 1;
            note = `${car1.name} vượt trội hơn (${(num2 - num1).toFixed(1)} ${s1.unit || ''})`;
          } else {
            winner = 2;
            note = `${car2.name} vượt trội hơn (${(num1 - num2).toFixed(1)} ${s2.unit || ''})`;
          }
        } else if (
          lowerName.includes('công suất') ||
          lowerName.includes('mô-men xoắn') ||
          lowerName.includes('mô men xoắn') ||
          lowerName.includes('quãng đường') ||
          lowerName.includes('dung lượng') ||
          lowerName.includes('túi khí') ||
          lowerName.includes('khoang hành lý')
        ) {
          // Higher is better
          if (num1 > num2) {
            winner = 1;
            note = `${car1.name} vượt trội hơn (+${(num1 - num2).toFixed(0)} ${s1.unit || ''})`;
          } else {
            winner = 2;
            note = `${car2.name} vượt trội hơn (+${(num2 - num1).toFixed(0)} ${s2.unit || ''})`;
          }
        }
      }

      if (!note) {
        if (val1 === val2) {
          note = 'Tương đương nhau';
        } else if (winner === 1) {
          note = `${car1.name} vượt trội hơn`;
        } else if (winner === 2) {
          note = `${car2.name} vượt trội hơn`;
        } else {
          note = 'Khác biệt về trang bị';
        }
      }

      comparisons.push({
        category,
        spec_name: specName,
        val1,
        val2,
        winner,
        highlight_note: note
      });
    }

    res.json({
      success: true,
      cars: cars.map(c => ({
        id: c.id,
        name: c.name,
        brand: c.brand,
        model: c.model,
        price: c.price,
        thumbnail: c.thumbnail,
        body_type: c.body_type,
        fuel_type: c.fuel_type,
        year: c.year,
        condition: c.condition
      })),
      comparisons
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 4. GET /api/cars/accessories - Accessory catalog
 */
router.get('/accessories', (req, res, next) => {
  try {
    const db = getDb();
    const category = req.query.category;
    const carId = req.query.car_id ? parseInt(req.query.car_id, 10) : null;

    let sql = 'SELECT * FROM accessories WHERE 1=1';
    const params = [];

    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }

    sql += ' ORDER BY id ASC;';
    let rows = db.prepare(sql).all(...params);

    if (carId) {
      rows = rows.filter(acc => {
        if (!acc.compatible_cars || acc.compatible_cars === 'all') return true;
        try {
          const parsed = JSON.parse(acc.compatible_cars);
          return Array.isArray(parsed) ? parsed.includes(carId) : true;
        } catch (e) {
          return true;
        }
      });
    }

    res.json(rows);
  } catch (err) {
    next(err);
  }
});

/**
 * 5. GET /api/cars - Filterable & paginated catalog
 */
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const {
      brand,
      body,
      body_type,
      fuel,
      fuel_type,
      condition,
      min_price,
      max_price,
      year,
      seats,
      sort,
      q
    } = req.query;

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;

    const conditions = ["c.status != 'discontinued'"];
    const params = [];

    // Brand filter
    if (brand) {
      const brandId = parseInt(brand, 10);
      if (!isNaN(brandId)) {
        conditions.push('(c.brand_id = ? OR b.slug = ? OR b.name = ?)');
        params.push(brandId, brand, brand);
      } else {
        conditions.push('(b.slug = ? OR b.name = ?)');
        params.push(brand.toLowerCase(), brand);
      }
    }

    // Body type filter
    const selectedBody = body || body_type;
    if (selectedBody) {
      conditions.push('c.body_type = ?');
      params.push(selectedBody);
    }

    // Fuel type filter
    const selectedFuel = fuel || fuel_type;
    if (selectedFuel) {
      conditions.push('c.fuel_type = ?');
      params.push(selectedFuel);
    }

    // Condition filter
    if (condition) {
      conditions.push('c.condition = ?');
      params.push(condition);
    }

    // Price range
    if (min_price) {
      const minP = parseFloat(min_price);
      if (!isNaN(minP)) {
        conditions.push('c.price >= ?');
        params.push(minP);
      }
    }
    if (max_price) {
      const maxP = parseFloat(max_price);
      if (!isNaN(maxP)) {
        conditions.push('c.price <= ?');
        params.push(maxP);
      }
    }

    // Year
    if (year) {
      const y = parseInt(year, 10);
      if (!isNaN(y)) {
        conditions.push('c.year = ?');
        params.push(y);
      }
    }

    // Seats
    if (seats) {
      const s = parseInt(seats, 10);
      if (!isNaN(s)) {
        conditions.push('c.seats = ?');
        params.push(s);
      }
    }

    // Search keyword
    if (q && q.trim()) {
      const term = `%${q.trim()}%`;
      conditions.push('(c.name LIKE ? OR b.name LIKE ? OR c.description LIKE ?)');
      params.push(term, term, term);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Total count
    const countSql = `
      SELECT COUNT(*) AS total
      FROM cars c
      JOIN brands b ON c.brand_id = b.id
      ${whereClause};
    `;
    const totalRow = db.prepare(countSql).get(...params);
    const total = totalRow ? totalRow.total : 0;

    // Sorting
    let orderBy = 'c.is_featured DESC, c.id ASC';
    switch (sort) {
      case 'price-asc':
      case 'price_asc':
        orderBy = 'c.price ASC';
        break;
      case 'price-desc':
      case 'price_desc':
        orderBy = 'c.price DESC';
        break;
      case 'year-desc':
      case 'year_desc':
        orderBy = 'c.year DESC';
        break;
      case 'rating-desc':
      case 'rating_desc':
        orderBy = 'rating_avg DESC, c.price ASC';
        break;
      case 'newest':
        orderBy = 'c.created_at DESC, c.id DESC';
        break;
      default:
        orderBy = 'c.is_featured DESC, c.id ASC';
    }

    const selectSql = `
      SELECT c.*,
             b.name AS brand,
             b.name AS brand_name,
             b.slug AS brand_slug,
             b.logo_url AS brand_logo,
             COALESCE(
               (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.car_id = c.id AND r.status = 'approved'),
               5.0
             ) AS rating_avg,
             (SELECT COUNT(*) FROM reviews r WHERE r.car_id = c.id AND r.status = 'approved') AS total_reviews
      FROM cars c
      JOIN brands b ON c.brand_id = b.id
      ${whereClause}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?;
    `;

    const cars = db.prepare(selectSql).all(...params, limit, offset);

    res.json({
      success: true,
      total,
      page,
      limit,
      total_pages: Math.ceil(total / limit),
      cars
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 6. Nested Review Routes for Cars (FR08)
 */
const reviewRoutes = require('./reviewRoutes');
router.use('/:id/reviews', reviewRoutes);

/**
 * 7. GET /api/cars/:id - Full details with specs & 360 views
 */
router.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const idParam = req.params.id;
    const isNum = /^\d+$/.test(idParam);

    let car;
    if (isNum) {
      car = db.prepare(`
        SELECT c.*, b.name AS brand, b.slug AS brand_slug, b.logo_url AS brand_logo
        FROM cars c
        JOIN brands b ON c.brand_id = b.id
        WHERE c.id = ? AND c.status != 'discontinued';
      `).get(parseInt(idParam, 10));
    } else {
      car = db.prepare(`
        SELECT c.*, b.name AS brand, b.slug AS brand_slug, b.logo_url AS brand_logo
        FROM cars c
        JOIN brands b ON c.brand_id = b.id
        WHERE c.slug = ? AND c.status != 'discontinued';
      `).get(idParam);
    }

    if (!car) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy xe yêu cầu',
        message: 'Không tìm thấy xe yêu cầu',
        code: 'CAR_NOT_FOUND'
      });
    }

    // Increment view count
    try {
      db.prepare('UPDATE cars SET view_count = view_count + 1 WHERE id = ?').run(car.id);
    } catch (e) {
      // Non-fatal
    }

    // Fetch specifications
    const specs = db.prepare(`
      SELECT id, category, spec_name, spec_value, unit, is_highlight, is_highlighted
      FROM car_specifications
      WHERE car_id = ?
      ORDER BY id ASC;
    `).all(car.id);

    // Fetch 360 views
    const views360 = db.prepare(`
      SELECT id, view_type, color_name, color_code, angle_step, frame_order, image_url, display_order
      FROM car_360_views
      WHERE car_id = ?
      ORDER BY display_order ASC, frame_order ASC;
    `).all(car.id);

    // Fetch review rating
    const reviewStats = db.prepare(`
      SELECT COUNT(id) AS total_reviews, COALESCE(AVG(rating), 5.0) AS avg_rating
      FROM reviews
      WHERE car_id = ? AND status = 'approved';
    `).get(car.id);

    car.specs = specs;
    car.views_360 = views360;
    car.rating_avg = reviewStats ? Math.round(reviewStats.avg_rating * 10) / 10 : 5.0;
    car.total_reviews = reviewStats ? reviewStats.total_reviews : 0;

    res.json({
      success: true,
      car
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
