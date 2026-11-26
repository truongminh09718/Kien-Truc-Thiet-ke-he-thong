const express = require('express');
const router = express.Router({ mergeParams: true });
const { getDb } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');

function isSafeMediaUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return /^(https?:\/\/|\/uploads\/|assets\/|data:image\/(png|jpeg|jpg|gif|webp);)/i.test(trimmed);
}

function normalizeMediaUrls(input) {
  let arr = [];
  if (Array.isArray(input)) {
    arr = input;
  } else if (typeof input === 'string' && input.trim()) {
    const trimmed = input.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) arr = parsed;
      } catch {
        arr = [];
      }
    } else {
      arr = [trimmed];
    }
  }
  return arr
    .filter(u => typeof u === 'string' && u.trim() && isSafeMediaUrl(u))
    .map(u => u.trim());
}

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

/**
 * 1. POST /api/cars/:id/reviews - Submit customer review (FR08, Auth required)
 */
router.post('/', authenticateToken, (req, res, next) => {
  try {
    const db = getDb();
    const carId = parseInt(req.params.id, 10);
    const userId = req.user.id;
    const { rating, title, comment, media_urls } = req.body;

    // Validate car existence
    const car = db.prepare('SELECT id, name FROM cars WHERE id = ?').get(carId);
    if (!car) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy xe yêu cầu',
        message: 'Không tìm thấy xe yêu cầu',
        code: 'CAR_NOT_FOUND'
      });
    }

    // Boundary B15: Rating must be between 1 and 5
    if (rating === undefined || rating === null || rating === '' || isNaN(rating)) {
      return res.status(400).json({
        success: false,
        error: 'Số sao đánh giá là thông tin bắt buộc (1 - 5 sao)',
        code: 'INVALID_RATING'
      });
    }

    const numRating = Number(rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      return res.status(400).json({
        success: false,
        error: 'Số sao đánh giá phải là số nguyên từ 1 đến 5',
        code: 'RATING_OUT_OF_BOUNDS'
      });
    }

    // Comment validation
    if (!comment || !String(comment).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Nội dung nhận xét đánh giá không được để trống',
        code: 'COMMENT_REQUIRED'
      });
    }

    // Auto-detect Verified Buyer: Customer has a 'completed' order containing this car
    const completedPurchase = db.prepare(`
      SELECT 1 FROM orders o
      JOIN order_items oi ON oi.order_id = o.id
      WHERE o.user_id = ?
        AND o.status = 'completed'
        AND ((oi.item_type = 'car' AND oi.item_id = ?) OR (oi.item_id = ?))
      LIMIT 1;
    `).get(userId, carId, carId);

    const isVerifiedBuyer = completedPurchase ? 1 : 0;
    const normalizedMedia = normalizeMediaUrls(media_urls !== undefined ? media_urls : req.body.media);
    const mediaUrlsJson = normalizedMedia.length > 0 ? JSON.stringify(normalizedMedia) : null;

    const stmt = db.prepare(`
      INSERT INTO reviews (car_id, user_id, rating, title, comment, media_urls, is_verified_buyer, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending');
    `);

    const result = stmt.run(
      carId,
      userId,
      numRating,
      title ? String(title).trim() : null,
      String(comment).trim(),
      mediaUrlsJson,
      isVerifiedBuyer
    );

    const reviewId = result.lastInsertRowid;
    const isVerified = isVerifiedBuyer === 1;

    res.status(201).json({
      success: true,
      message: 'Đánh giá đã được gửi thành công và đang chờ ban quản trị kiểm duyệt',
      review_id: reviewId,
      is_verified_buyer: isVerified,
      review: {
        id: reviewId,
        car_id: carId,
        user_id: userId,
        rating: numRating,
        title: title || '',
        comment: String(comment).trim(),
        media_urls: normalizedMedia,
        is_verified_buyer: isVerified,
        status: 'pending'
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 2. GET /api/cars/:id/reviews - Public list of approved reviews with rating breakdown
 */
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const carId = parseInt(req.params.id, 10);

    // Validate car existence
    const car = db.prepare('SELECT id, name FROM cars WHERE id = ?').get(carId);
    if (!car) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy xe yêu cầu',
        message: 'Không tìm thấy xe yêu cầu',
        code: 'CAR_NOT_FOUND'
      });
    }

    const reviews = db.prepare(`
      SELECT r.id, r.car_id, r.user_id, r.rating, r.title, r.comment,
             r.media_urls, r.is_verified_buyer, r.status, r.admin_reply, r.created_at,
             u.full_name AS user_name, u.avatar AS user_avatar
      FROM reviews r
      JOIN users u ON r.user_id = u.id
      WHERE r.car_id = ? AND r.status = 'approved'
      ORDER BY r.created_at DESC, r.id DESC;
    `).all(carId);

    // Parse media_urls and format
    const formattedReviews = reviews.map(r => ({
      ...r,
      is_verified_buyer: Boolean(r.is_verified_buyer),
      media_urls: safeParseMediaUrls(r.media_urls)
    }));

    // Calculate rating distribution
    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    formattedReviews.forEach(r => {
      if (distribution[r.rating] !== undefined) {
        distribution[r.rating]++;
      }
      sum += r.rating;
    });

    const totalReviews = formattedReviews.length;
    const avgRating = totalReviews > 0 ? Math.round((sum / totalReviews) * 10) / 10 : 5.0;

    res.json({
      success: true,
      car_id: carId,
      car_name: car.name,
      total_reviews: totalReviews,
      avg_rating: avgRating,
      rating_avg: avgRating,
      distribution,
      rating_distribution: distribution,
      reviews: formattedReviews
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
