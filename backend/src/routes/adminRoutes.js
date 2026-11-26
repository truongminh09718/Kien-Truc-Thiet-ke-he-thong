const express = require('express');
const router = express.Router();
const { getDb, transaction } = require('../config/database');
const { authenticateToken, requireRole } = require('../middleware/auth');

function safeParseMediaUrls(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val !== 'string') return [];
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
const {
  getDemandForecast,
  getRevenueAnalytics,
  getTopSellers,
  getAdminDashboardSummary
} = require('../services/aiForecastService');

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parsePositiveIntId(rawId) {
  const str = String(rawId || '').trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

// All admin routes require authentication
router.use(authenticateToken);

// ==========================================
// 1. CAR MANAGEMENT (FR09)
// ==========================================

/**
 * GET /api/admin/cars - List all cars for inventory management
 */
router.get('/cars', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const cars = db.prepare(`
      SELECT c.*, b.name AS brand, b.slug AS brand_slug
      FROM cars c
      JOIN brands b ON c.brand_id = b.id
      ORDER BY c.id DESC;
    `).all();

    res.json({
      success: true,
      cars
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/cars - Create a new car
 */
router.post('/cars', requireRole('admin'), (req, res, next) => {
  try {
    const db = getDb();
    const {
      name,
      brand,
      model,
      year,
      body_type,
      fuel_type,
      transmission,
      price,
      original_price,
      discount_percent,
      stock,
      stock_quantity,
      condition,
      badge,
      thumbnail,
      video_url,
      description,
      color,
      seats,
      specs
    } = req.body;

    if (!name || price === undefined || price === null) {
      return res.status(400).json({
        success: false,
        error: 'Tên xe và giá bán là thông tin bắt buộc'
      });
    }

    // Resolve brand ID
    let brandId = req.body.brand_id;
    if (!brandId && brand) {
      const existingBrand = db.prepare('SELECT id FROM brands WHERE name = ? OR slug = ?').get(brand, slugify(brand));
      if (existingBrand) {
        brandId = existingBrand.id;
      } else {
        const brandSlug = slugify(brand) || `brand-${Date.now()}`;
        const insertBrand = db.prepare(`
          INSERT INTO brands (name, slug, country, description)
          VALUES (?, ?, 'Việt Nam', 'Thương hiệu ô tô');
        `).run(brand, brandSlug);
        brandId = insertBrand.lastInsertRowid;
      }
    } else if (!brandId) {
      brandId = 1; // Default to first brand (VinFast)
    }

    const carSlug = slugify(name) + '-' + Date.now();
    const finalStock = stock_quantity !== undefined ? parseInt(stock_quantity, 10) : (stock !== undefined ? parseInt(stock, 10) : 5);
    const finalThumbnail = thumbnail || '/uploads/cars/default.png';
    const finalBodyType = body_type || 'SUV';
    const finalFuelType = fuel_type || 'Điện';
    const finalCondition = condition || 'new';
    const finalYear = year ? parseInt(year, 10) : 2026;
    const finalModel = model || '';
    const finalTransmission = transmission || 'Tự động';
    const finalSeats = seats ? parseInt(seats, 10) : 5;
    const finalColor = color || 'Trắng';

    const insertCarStmt = db.prepare(`
      INSERT INTO cars (
        brand_id, name, slug, model, body_type, fuel_type, condition, year,
        price, original_price, discount_percent, badge, thumbnail, video_url,
        description, transmission, seats, color, stock_quantity, is_featured, status
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, 'available'
      );
    `);

    const result = insertCarStmt.run(
      brandId,
      name,
      carSlug,
      finalModel,
      finalBodyType,
      finalFuelType,
      finalCondition,
      finalYear,
      price,
      original_price || price,
      discount_percent || 0,
      badge || null,
      finalThumbnail,
      video_url || null,
      description || null,
      finalTransmission,
      finalSeats,
      finalColor,
      finalStock,
      req.body.is_featured ? 1 : 0
    );

    const newCarId = Number(result.lastInsertRowid);

    // Insert specs if provided
    if (Array.isArray(specs) && specs.length > 0) {
      const specStmt = db.prepare(`
        INSERT INTO car_specifications (car_id, category, spec_name, spec_value, unit, is_highlight, is_highlighted)
        VALUES (?, ?, ?, ?, ?, ?, ?);
      `);
      for (const s of specs) {
        specStmt.run(
          newCarId,
          s.category || 'Thông số chung',
          s.spec_name,
          String(s.spec_value || ''),
          s.unit || null,
          s.is_highlight ? 1 : 0,
          s.is_highlighted ? 1 : 0
        );
      }
    }

    // Auto-create standard 360 views (8 exterior angles + 1 interior panorama)
    const viewStmt = db.prepare(`
      INSERT INTO car_360_views (car_id, view_type, color_name, color_code, angle_step, frame_order, image_url, display_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    `);

    const angles = [0, 45, 90, 135, 180, 225, 270, 315];
    angles.forEach((angle, idx) => {
      viewStmt.run(
        newCarId,
        'exterior',
        finalColor,
        '#1B365D',
        angle,
        idx,
        finalThumbnail,
        idx
      );
    });

    viewStmt.run(
      newCarId,
      'interior',
      'Nội thất Nappa',
      '#2C2C2C',
      0,
      8,
      'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?w=1200',
      8
    );

    res.status(201).json({
      success: true,
      message: 'Thêm xe mới thành công',
      id: newCarId,
      car_id: newCarId,
      car: {
        id: newCarId,
        name,
        slug: carSlug,
        model: finalModel,
        price,
        stock_quantity: finalStock
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/admin/cars/:id - Update car details & stock
 */
router.put('/cars/:id', requireRole('admin'), (req, res, next) => {
  try {
    const db = getDb();
    const carId = parsePositiveIntId(req.params.id);
    if (!carId) {
      return res.status(400).json({
        success: false,
        error: 'ID xe không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const existing = db.prepare('SELECT id FROM cars WHERE id = ?').get(carId);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy xe yêu cầu để cập nhật'
      });
    }

    const {
      name,
      price,
      original_price,
      discount_percent,
      stock,
      stock_quantity,
      badge,
      status,
      body_type,
      fuel_type,
      condition,
      year,
      model,
      description,
      thumbnail,
      video_url
    } = req.body;

    const resolvedStock = stock_quantity !== undefined ? stock_quantity : stock;

    db.prepare(`
      UPDATE cars SET
        name = COALESCE(?, name),
        price = COALESCE(?, price),
        original_price = COALESCE(?, original_price),
        discount_percent = COALESCE(?, discount_percent),
        stock_quantity = COALESCE(?, stock_quantity),
        badge = COALESCE(?, badge),
        status = COALESCE(?, status),
        body_type = COALESCE(?, body_type),
        fuel_type = COALESCE(?, fuel_type),
        condition = COALESCE(?, condition),
        year = COALESCE(?, year),
        model = COALESCE(?, model),
        description = COALESCE(?, description),
        thumbnail = COALESCE(?, thumbnail),
        video_url = COALESCE(?, video_url),
        updated_at = datetime('now')
      WHERE id = ?;
    `).run(
      name || null,
      price !== undefined ? price : null,
      original_price !== undefined ? original_price : null,
      discount_percent !== undefined ? discount_percent : null,
      resolvedStock !== undefined ? resolvedStock : null,
      badge !== undefined ? badge : null,
      status || null,
      body_type || null,
      fuel_type || null,
      condition || null,
      year !== undefined ? year : null,
      model !== undefined ? model : null,
      description !== undefined ? description : null,
      thumbnail || null,
      video_url || null,
      carId
    );

    res.json({
      success: true,
      message: 'Cập nhật thông tin xe thành công'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/admin/cars/:id - Delete car and associated data
 */
router.delete('/cars/:id', requireRole('admin'), (req, res, next) => {
  try {
    const db = getDb();
    const carId = parsePositiveIntId(req.params.id);
    if (!carId) {
      return res.status(400).json({
        success: false,
        error: 'ID xe không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const existing = db.prepare('SELECT id FROM cars WHERE id = ?').get(carId);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy xe để xóa'
      });
    }

    transaction(db, () => {
      db.prepare('DELETE FROM car_specifications WHERE car_id = ?').run(carId);
      db.prepare('DELETE FROM car_360_views WHERE car_id = ?').run(carId);
      db.prepare('DELETE FROM car_accessories WHERE car_id = ?').run(carId);
      db.prepare('DELETE FROM cars WHERE id = ?').run(carId);
    });

    res.json({
      success: true,
      message: 'Xóa xe thành công'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/cars/:id/360-views - Update 360 views set
 */
router.post('/cars/:id/360-views', requireRole('admin'), (req, res, next) => {
  try {
    const db = getDb();
    const carId = parsePositiveIntId(req.params.id);
    if (!carId) {
      return res.status(400).json({
        success: false,
        error: 'ID xe không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const existing = db.prepare('SELECT id FROM cars WHERE id = ?').get(carId);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy xe để cập nhật bộ ảnh 360'
      });
    }

    const { views } = req.body;
    if (!Array.isArray(views) || views.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'views phải là danh sách các frame ảnh 360'
      });
    }

    // Replace view frames inside ACID transaction (delete exterior frames first to prevent duplicates)
    transaction(db, () => {
      db.prepare("DELETE FROM car_360_views WHERE car_id = ? AND view_type = 'exterior'").run(carId);
      const insertStmt = db.prepare(`
        INSERT INTO car_360_views (
          car_id, view_type, color_name, color_code, angle_step, frame_order, image_url, display_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
      `);

      for (const v of views) {
        insertStmt.run(
          carId,
          v.view_type || 'exterior',
          v.color_name || 'Tiêu chuẩn',
          v.color_code || '#1B365D',
          v.angle_step || 0,
          v.frame_order || 0,
          v.image_url,
          v.display_order || v.frame_order || 0
        );
      }
    });

    res.json({
      success: true,
      message: 'Cập nhật bộ ảnh 360 thành công'
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. ACCESSORY MANAGEMENT (FR09)
// ==========================================

/**
 * GET /api/admin/accessories - List all accessories
 */
router.get('/accessories', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const accessories = db.prepare('SELECT * FROM accessories ORDER BY id DESC;').all();
    res.json({
      success: true,
      accessories
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/admin/accessories - Create an accessory
 */
router.post('/accessories', requireRole('admin'), (req, res, next) => {
  try {
    const db = getDb();
    const {
      name,
      category,
      price,
      stock_quantity,
      image_url,
      description,
      compatible_models,
      compatible_cars
    } = req.body;

    if (!name || price === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Tên phụ kiện và giá bán là thông tin bắt buộc'
      });
    }

    const result = db.prepare(`
      INSERT INTO accessories (
        name, category, price, stock_quantity, image_url,
        description, compatible_models, compatible_cars
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    `).run(
      name,
      category || 'Điện tử',
      price,
      stock_quantity !== undefined ? stock_quantity : 20,
      image_url || null,
      description || null,
      compatible_models || 'all',
      typeof compatible_cars === 'object' ? JSON.stringify(compatible_cars) : (compatible_cars || 'all')
    );

    const newId = Number(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      message: 'Thêm phụ kiện thành công',
      id: newId,
      accessory_id: newId
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/admin/accessories/:id - Update accessory
 */
router.put('/accessories/:id', requireRole('admin'), (req, res, next) => {
  try {
    const db = getDb();
    const accId = parsePositiveIntId(req.params.id);
    if (!accId) {
      return res.status(400).json({
        success: false,
        error: 'ID phụ kiện không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const existing = db.prepare('SELECT id FROM accessories WHERE id = ?').get(accId);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy phụ kiện để cập nhật'
      });
    }

    const {
      name,
      category,
      price,
      stock_quantity,
      image_url,
      description,
      compatible_models,
      compatible_cars
    } = req.body;

    db.prepare(`
      UPDATE accessories SET
        name = COALESCE(?, name),
        category = COALESCE(?, category),
        price = COALESCE(?, price),
        stock_quantity = COALESCE(?, stock_quantity),
        image_url = COALESCE(?, image_url),
        description = COALESCE(?, description),
        compatible_models = COALESCE(?, compatible_models),
        compatible_cars = COALESCE(?, compatible_cars)
      WHERE id = ?;
    `).run(
      name || null,
      category || null,
      price !== undefined ? price : null,
      stock_quantity !== undefined ? stock_quantity : null,
      image_url || null,
      description || null,
      compatible_models || null,
      typeof compatible_cars === 'object' ? JSON.stringify(compatible_cars) : (compatible_cars || null),
      accId
    );

    res.json({
      success: true,
      message: 'Cập nhật phụ kiện thành công'
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/admin/accessories/:id - Delete accessory
 */
router.delete('/accessories/:id', requireRole('admin'), (req, res, next) => {
  try {
    const db = getDb();
    const accId = parsePositiveIntId(req.params.id);
    if (!accId) {
      return res.status(400).json({
        success: false,
        error: 'ID phụ kiện không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const existing = db.prepare('SELECT id FROM accessories WHERE id = ?').get(accId);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy phụ kiện để xóa'
      });
    }

    db.prepare('DELETE FROM car_accessories WHERE accessory_id = ?').run(accId);
    db.prepare('DELETE FROM accessories WHERE id = ?').run(accId);

    res.json({
      success: true,
      message: 'Xóa phụ kiện thành công'
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. TEST DRIVE BOOKINGS MANAGEMENT (FR06 / Admin)
// ==========================================

/**
 * GET /api/admin/bookings - List all test drive bookings with filters
 */
router.get('/bookings', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const { status, car_id, date, page = 1, limit = 50 } = req.query;

    let whereClauses = ['1=1'];
    let params = [];

    if (status && status !== 'all') {
      whereClauses.push('b.status = ?');
      params.push(status);
    }
    if (car_id) {
      whereClauses.push('b.car_id = ?');
      params.push(parseInt(car_id, 10));
    }
    if (date) {
      whereClauses.push('b.booking_date = ?');
      params.push(date);
    }

    const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);
    const sql = `
      SELECT b.*,
             c.name AS car_name, c.thumbnail AS car_thumbnail, c.price AS car_price,
             br.name AS brand_name,
             s.name AS showroom_name, s.address AS showroom_address
      FROM test_drive_bookings b
      JOIN cars c ON b.car_id = c.id
      JOIN brands br ON c.brand_id = br.id
      LEFT JOIN showrooms s ON b.showroom_id = s.id
      WHERE ${whereClauses.join(' AND ')}
      ORDER BY b.id DESC
      LIMIT ? OFFSET ?;
    `;

    const countSql = `
      SELECT COUNT(*) AS total
      FROM test_drive_bookings b
      WHERE ${whereClauses.join(' AND ')};
    `;

    const bookings = db.prepare(sql).all(...params, parseInt(limit, 10), offset);
    const totalRow = db.prepare(countSql).get(...params);

    res.json({
      success: true,
      count: bookings.length,
      total: totalRow ? totalRow.total : bookings.length,
      bookings,
      data: bookings
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/admin/bookings/:id/status - Update booking status
 */
const updateBookingStatusHandler = (req, res, next) => {
  try {
    const db = getDb();
    const id = parsePositiveIntId(req.params.id);
    if (!id) {
      return res.status(400).json({
        success: false,
        error: 'ID lịch hẹn không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const { status, notes } = req.body;

    const validStatuses = ['pending', 'confirmed', 'completed', 'cancelled'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        error: `Trạng thái không hợp lệ. Phải là một trong: ${validStatuses.join(', ')}`
      });
    }

    const existing = db.prepare('SELECT id FROM test_drive_bookings WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy lịch hẹn lái thử'
      });
    }

    if (notes !== undefined) {
      db.prepare(`
        UPDATE test_drive_bookings
        SET status = ?, notes = ?, updated_at = datetime('now')
        WHERE id = ?;
      `).run(status, notes, id);
    } else {
      db.prepare(`
        UPDATE test_drive_bookings
        SET status = ?, updated_at = datetime('now')
        WHERE id = ?;
      `).run(status, id);
    }

    const updated = db.prepare(`
      SELECT b.*, c.name AS car_name, s.name AS showroom_name
      FROM test_drive_bookings b
      JOIN cars c ON b.car_id = c.id
      LEFT JOIN showrooms s ON b.showroom_id = s.id
      WHERE b.id = ?;
    `).get(id);

    res.json({
      success: true,
      message: 'Cập nhật trạng thái lịch hẹn thành công',
      booking: updated,
      data: updated
    });
  } catch (err) {
    next(err);
  }
};

router.put('/bookings/:id/status', requireRole('admin', 'staff'), updateBookingStatusHandler);
router.patch('/bookings/:id/status', requireRole('admin', 'staff'), updateBookingStatusHandler);

// ==========================================
// 4. REVIEW MODERATION (FR08)
// ==========================================

/**
 * GET /api/admin/reviews - Moderation queue with status filtering
 */
router.get('/reviews', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const { status } = req.query;

    let sql = `
      SELECT r.*, c.name AS car_name, c.thumbnail AS car_thumbnail,
             u.full_name AS user_name, u.email AS user_email
      FROM reviews r
      JOIN cars c ON r.car_id = c.id
      JOIN users u ON r.user_id = u.id
    `;
    const params = [];

    if (status && status !== 'all') {
      sql += ' WHERE r.status = ?';
      params.push(status);
    }

    sql += ' ORDER BY r.created_at DESC, r.id DESC;';

    const reviews = db.prepare(sql).all(...params);
    const formatted = reviews.map(r => ({
      ...r,
      is_verified_buyer: Boolean(r.is_verified_buyer),
      media_urls: safeParseMediaUrls(r.media_urls)
    }));

    res.json({
      success: true,
      count: formatted.length,
      reviews: formatted,
      data: formatted
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/admin/reviews/:id/status - Update review status (approve/reject)
 */
const updateReviewStatusHandler = (req, res, next) => {
  try {
    const db = getDb();
    const reviewId = parsePositiveIntId(req.params.id);
    if (!reviewId) {
      return res.status(400).json({
        success: false,
        error: 'ID đánh giá không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const { status } = req.body;

    const validStatuses = ['pending', 'approved', 'rejected'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        error: `Trạng thái kiểm duyệt không hợp lệ. Phải là một trong: ${validStatuses.join(', ')}`,
        code: 'INVALID_STATUS'
      });
    }

    const existing = db.prepare('SELECT id FROM reviews WHERE id = ?').get(reviewId);
    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy đánh giá yêu cầu',
        code: 'REVIEW_NOT_FOUND'
      });
    }

    db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, reviewId);

    const updated = db.prepare(`
      SELECT r.*, c.name AS car_name, u.full_name AS user_name
      FROM reviews r
      JOIN cars c ON r.car_id = c.id
      JOIN users u ON r.user_id = u.id
      WHERE r.id = ?;
    `).get(reviewId);

    res.json({
      success: true,
      message: `Cập nhật trạng thái đánh giá thành: ${status}`,
      review: {
        ...updated,
        is_verified_buyer: Boolean(updated.is_verified_buyer)
      }
    });
  } catch (err) {
    next(err);
  }
};

router.put('/reviews/:id/status', requireRole('admin', 'staff'), updateReviewStatusHandler);
router.patch('/reviews/:id/status', requireRole('admin', 'staff'), updateReviewStatusHandler);

/**
 * POST /api/admin/reviews/:id/reply - Add official admin response to review
 */
router.post('/reviews/:id/reply', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const reviewId = parsePositiveIntId(req.params.id);
    if (!reviewId) {
      return res.status(400).json({
        success: false,
        error: 'ID đánh giá không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const replyText = req.body.reply_text || req.body.reply || req.body.admin_reply;

    if (!replyText || !String(replyText).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Nội dung phản hồi không được để trống',
        code: 'EMPTY_REPLY'
      });
    }

    const existing = db.prepare('SELECT id FROM reviews WHERE id = ?').get(reviewId);
    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy đánh giá yêu cầu',
        code: 'REVIEW_NOT_FOUND'
      });
    }

    const cleanReply = String(replyText).trim();
    db.prepare('UPDATE reviews SET admin_reply = ? WHERE id = ?').run(cleanReply, reviewId);

    const updated = db.prepare(`
      SELECT r.*, c.name AS car_name, u.full_name AS user_name
      FROM reviews r
      JOIN cars c ON r.car_id = c.id
      JOIN users u ON r.user_id = u.id
      WHERE r.id = ?;
    `).get(reviewId);

    res.json({
      success: true,
      message: 'Gửi phản hồi đánh giá thành công',
      review: {
        ...updated,
        is_verified_buyer: Boolean(updated.is_verified_buyer)
      }
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 5. ORDERS STATUS MANAGEMENT (FR10)
// ==========================================

/**
 * PUT /api/admin/orders/:id/status - Update order lifecycle status & inventory adjustment
 */
const updateOrderStatusHandler = (req, res, next) => {
  try {
    const db = getDb();
    const orderId = parsePositiveIntId(req.params.id);
    if (!orderId) {
      return res.status(400).json({
        success: false,
        error: 'ID đơn hàng không hợp lệ',
        code: 'INVALID_ID'
      });
    }
    const { status, notes } = req.body || {};

    const validStatuses = ['pending', 'confirmed', 'processing', 'shipping', 'delivering', 'completed', 'cancelled'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        error: `Trạng thái đơn hàng không hợp lệ. Phải là một trong: ${validStatuses.join(', ')}`,
        code: 'INVALID_STATUS'
      });
    }

    // Execute update and inventory adjustment atomically inside transaction
    const notFound = transaction(db, () => {
      const currentOrder = db.prepare('SELECT id, status, stock_deducted FROM orders WHERE id = ?').get(orderId);
      if (!currentOrder) {
        return true;
      }

      if (notes !== undefined) {
        db.prepare(`
          UPDATE orders
          SET status = ?, notes = ?, updated_at = datetime('now')
          WHERE id = ?;
        `).run(status, notes, orderId);
      } else {
        db.prepare(`
          UPDATE orders
          SET status = ?, updated_at = datetime('now')
          WHERE id = ?;
        `).run(status, orderId);
      }

      // Decrement stock only once per order when transitioning to 'completed'
      if (status === 'completed' && currentOrder.status !== 'completed' && !currentOrder.stock_deducted) {
        const items = db.prepare('SELECT item_id, quantity, item_type FROM order_items WHERE order_id = ?').all(orderId);
        for (const it of items) {
          if (it.item_type === 'car') {
            db.prepare('UPDATE cars SET stock_quantity = MAX(0, stock_quantity - ?) WHERE id = ?').run(it.quantity || 1, it.item_id);
          } else if (it.item_type === 'accessory') {
            db.prepare('UPDATE accessories SET stock_quantity = MAX(0, stock_quantity - ?) WHERE id = ?').run(it.quantity || 1, it.item_id);
          }
        }
        db.prepare('UPDATE orders SET stock_deducted = 1 WHERE id = ?').run(orderId);
      } else if (status === 'cancelled' && currentOrder.stock_deducted === 1) {
        const items = db.prepare('SELECT item_id, quantity, item_type FROM order_items WHERE order_id = ?').all(orderId);
        for (const it of items) {
          if (it.item_type === 'car') {
            db.prepare('UPDATE cars SET stock_quantity = stock_quantity + ? WHERE id = ?').run(it.quantity || 1, it.item_id);
          } else if (it.item_type === 'accessory') {
            db.prepare('UPDATE accessories SET stock_quantity = stock_quantity + ? WHERE id = ?').run(it.quantity || 1, it.item_id);
          }
        }
        db.prepare('UPDATE orders SET stock_deducted = 0 WHERE id = ?').run(orderId);
      }

      return false;
    });

    if (notFound) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy đơn hàng yêu cầu',
        code: 'ORDER_NOT_FOUND'
      });
    }

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    const invoice = db.prepare('SELECT id, invoice_number, lookup_code FROM invoices WHERE order_id = ?').get(orderId);

    res.json({
      success: true,
      message: `Cập nhật trạng thái đơn hàng thành: ${status}`,
      order: {
        ...updated,
        items,
        invoice: invoice || null
      }
    });
  } catch (err) {
    next(err);
  }
};

router.put('/orders/:id/status', requireRole('admin', 'staff'), updateOrderStatusHandler);
router.patch('/orders/:id/status', requireRole('admin', 'staff'), updateOrderStatusHandler);

// ==========================================
// 6. ANALYTICS & AI FORECASTING (FR11)
// ==========================================

/**
 * GET /api/admin/analytics/revenue - Historical revenue metrics & chart data
 */
router.get('/analytics/revenue', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const data = getRevenueAnalytics(db);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/analytics/top-sellers - Top selling cars leaderboard
 */
router.get('/analytics/top-sellers', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const data = getTopSellers(db);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/analytics/demand-forecast - AI demand prediction and stock alerts
 */
router.get('/analytics/demand-forecast', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const data = getDemandForecast(db);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/analytics/dashboard - Executive overview summary
 */
router.get('/analytics/dashboard', requireRole('admin', 'staff'), (req, res, next) => {
  try {
    const db = getDb();
    const data = getAdminDashboardSummary(db);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
