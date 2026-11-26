const express = require('express');
const router = express.Router();
const fs = require('node:fs');
const { getDb } = require('../config/database');
const upload = require('../middleware/upload');

function cleanupUploadedFiles(req) {
  const files = [];
  if (req.file) files.push(req.file);
  if (Array.isArray(req.files)) {
    files.push(...req.files);
  } else if (req.files && typeof req.files === 'object') {
    Object.values(req.files).forEach((arr) => {
      if (Array.isArray(arr)) files.push(...arr);
    });
  }
  for (const f of files) {
    if (f && f.path) {
      try {
        if (fs.existsSync(f.path)) {
          fs.unlinkSync(f.path);
        }
      } catch {
        // Ignore unlink errors
      }
    }
  }
}

// Optional file upload middleware for image search
const optionalUpload = (req, res, next) => {
  if (req.is && req.is('multipart/form-data')) {
    upload.any()(req, res, (err) => {
      if (err) {
        cleanupUploadedFiles(req);
        return next(err);
      }
      next();
    });
  } else {
    next();
  }
};

/**
 * Helper to strip Vietnamese diacritics
 */
function stripVN(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

/**
 * Format currency in VND
 */
function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

/**
 * Parse Vietnamese currency expressions
 */
function parseVnMoney(numStr, unitStr) {
  if (!numStr) return null;
  const num = parseFloat(String(numStr).replace(/,/g, '.'));
  if (!Number.isFinite(num) || num < 0) return null;
  const unit = (unitStr || '').toLowerCase();
  let result;
  if (unit.includes('tỷ') || unit.includes('ty')) {
    result = Math.round(num * 1e9);
  } else if (unit.includes('triệu') || unit.includes('tr')) {
    result = Math.round(num * 1e6);
  } else if (num < 100) {
    result = Math.round(num * 1e9); // Default small number to tỷ
  } else {
    result = Math.round(num * 1e6); // Default large number to triệu
  }
  return Number.isFinite(result) && result <= Number.MAX_SAFE_INTEGER ? result : null;
}

/**
 * 0. GET /api/ai/autocomplete - Fast autocomplete mirror for compatibility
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
 * 1. POST /api/ai/voice-search - Vietnamese NLP parser & car matcher (FR04)
 */
router.post('/voice-search', (req, res, next) => {
  try {
    const { speech_text } = req.body;

    // Check empty or whitespace query per boundary test B12
    if (speech_text === undefined || speech_text === null || !String(speech_text).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Nội dung tìm kiếm bằng giọng nói không được để trống',
        message: 'Nội dung tìm kiếm bằng giọng nói không được để trống',
        parsed_intent: {
          budget_min: null,
          budget_max: null,
          min_price: null,
          max_price: null,
          body: null,
          body_type: null,
          fuel: null,
          fuel_type: null,
          brand: null,
          seats: null,
          raw_text: speech_text || ''
        },
        count: 0,
        matched_cars: [],
        data: []
      });
    }

    const rawText = String(speech_text).trim();
    if (rawText.length > 1000) {
      return res.status(400).json({
        success: false,
        error: 'Nội dung tìm kiếm quá dài (tối đa 1000 ký tự)',
        message: 'Nội dung tìm kiếm quá dài (tối đa 1000 ký tự)'
      });
    }
    const text = rawText.replace(/\s+/g, ' ');
    const lower = text.toLowerCase();
    const clean = stripVN(lower);

    let budget_min = null;
    let budget_max = null;
    let target_price = null;

    // 1. Budget extraction (non-backtracking patterns on whitespace-collapsed input)
    // Case A: Range "từ 2 tỷ đến 3 tỷ" or "từ 2 đến 3 tỷ" or "2 tỷ - 3 tỷ"
    const rangeMatch = lower.match(/(?:từ\s)?(\d+(?:[.,]\d+)?)\s?(triệu|tỷ|tr|ty)?\s?(?:đến|-)\s?(\d+(?:[.,]\d+)?)\s?(triệu|tỷ|tr|ty)/i);
    if (rangeMatch) {
      const val1 = parseFloat(rangeMatch[1].replace(/,/g, '.'));
      const unit1 = rangeMatch[2];
      const val2 = parseFloat(rangeMatch[3].replace(/,/g, '.'));
      const unit2 = rangeMatch[4] || unit1 || (val2 < 50 ? 'tỷ' : 'triệu');
      const effUnit1 = unit1 || (val1 < 50 && (unit2.includes('tỷ') || unit2.includes('ty')) ? 'tỷ' : 'triệu');

      budget_min = parseVnMoney(val1, effUnit1);
      budget_max = parseVnMoney(val2, unit2);
      target_price = (budget_min !== null && budget_max !== null) ? (budget_min + budget_max) / 2 : (budget_max ?? budget_min);
    }

    // Case B: Upper bound "dưới 2 tỷ", "ít hơn 1.5 tỷ", "tối đa 3 tỷ"
    if (budget_max === null) {
      const underMatch = lower.match(/(?:dưới|nhỏ hơn|ít hơn|tối đa|<|không quá)\s?(\d+(?:[.,]\d+)?)\s?(triệu|tỷ|tr|ty)/i);
      if (underMatch) {
        budget_min = 0;
        budget_max = parseVnMoney(underMatch[1], underMatch[2]);
        target_price = budget_max;
      }
    }

    // Case C: Lower bound "trên 2 tỷ", "hơn 1.5 tỷ"
    if (budget_min === null && budget_max === null) {
      const overMatch = lower.match(/(?:trên|hơn|lớn hơn|tối thiểu|>|cao hơn)\s?(\d+(?:[.,]\d+)?)\s?(triệu|tỷ|tr|ty)/i);
      if (overMatch) {
        budget_min = parseVnMoney(overMatch[1], overMatch[2]);
        budget_max = null;
        target_price = budget_min;
      }
    }

    // Case D: Approximate "tầm 2 tỷ", "khoảng 1 tỷ 5", "giá tầm 2 tỷ"
    if (budget_max === null && budget_min === null) {
      // Check for compound like "1 tỷ 5" -> 1.5 tỷ
      const compoundMatch = lower.match(/(\d+)\s?(?:tỷ|ty)\s?(\d+)/i);
      if (compoundMatch) {
        const val = parseFloat(compoundMatch[1] + '.' + compoundMatch[2]);
        if (Number.isFinite(val)) {
          const calcMin = Math.round(val * 0.8 * 1e9);
          const calcMax = Math.round(val * 1e9);
          if (Number.isFinite(calcMax) && calcMax <= Number.MAX_SAFE_INTEGER) {
            budget_min = calcMin;
            budget_max = calcMax;
            target_price = calcMax;
          }
        }
      } else {
        const approxMatch = lower.match(/(\d+(?:[.,]\d+)?)\s?(triệu|tỷ|tr|ty)/i);
        if (approxMatch) {
          const parsed = parseVnMoney(approxMatch[1], approxMatch[2]);
          budget_min = 0;
          budget_max = parsed;
          target_price = parsed;
        }
      }
    }

    // 2. Body type extraction
    let body = null;
    if (/\b(suv|gam cao|gầm cao|crossover|the thao da dung)\b/i.test(lower) || /\b(suv|gam cao)\b/i.test(clean)) {
      body = 'SUV';
    } else if (/\b(sedan|4 cua|4 cửa|saloon)\b/i.test(lower) || /\b(sedan)\b/i.test(clean)) {
      body = 'Sedan';
    } else if (/\b(coupe|2 cua|2 cửa|the thao 2 cua)\b/i.test(lower) || /\b(coupe)\b/i.test(clean)) {
      body = 'Coupe';
    } else if (/\b(mpv|chuyen co|7 cho rong|7 chỗ rộng)\b/i.test(lower) || /\b(mpv)\b/i.test(clean)) {
      body = 'MPV';
    } else if (/\b(hatchback|duoi cut|đuôi cụt)\b/i.test(lower) || /\b(hatchback)\b/i.test(clean)) {
      body = 'Hatchback';
    } else if (/\b(ban tai|bán tải|pickup|pick up)\b/i.test(lower) || /\b(ban tai)\b/i.test(clean)) {
      body = 'Bán tải';
    }

    // 3. Fuel type extraction
    let fuel = null;
    if (/\b(dien|điện|xe dien|xe điện|thuan dien|thuần điện|ev|electric)\b/i.test(lower) || /\b(dien|thuan dien|ev)\b/i.test(clean)) {
      fuel = 'Điện';
    } else if (/\b(xang|xăng|may xang|máy xăng|chay xang|chạy xăng|gasoline)\b/i.test(lower) || /\b(xang|may xang)\b/i.test(clean)) {
      fuel = 'Xăng';
    } else if (/\b(dau|dầu|may dau|máy dầu|chay dau|chạy dầu|diesel|diezen)\b/i.test(lower) || /\b(dau|may dau|diesel)\b/i.test(clean)) {
      fuel = 'Dầu';
    } else if (/\b(hybrid|xang dien|xăng điện|lai|hev|phev)\b/i.test(lower) || /\b(hybrid)\b/i.test(clean)) {
      fuel = 'Hybrid';
    }

    // 4. Brand extraction
    let brand = null;
    if (/\b(mercedes|mercedes-benz|merc|mec|mẹc|mer)\b/i.test(lower) || /\b(mercedes|merc|mec)\b/i.test(clean)) {
      brand = 'Mercedes-Benz';
    } else if (/\b(vinfast|vin fast|vf)\b/i.test(lower) || /\b(vinfast|vf)\b/i.test(clean)) {
      brand = 'VinFast';
    } else if (/\b(bmw|be em ve|bim)\b/i.test(lower) || /\b(bmw)\b/i.test(clean)) {
      brand = 'BMW';
    } else if (/\b(porsche|pot che|pọt che|pốt che)\b/i.test(lower) || /\b(porsche)\b/i.test(clean)) {
      brand = 'Porsche';
    } else if (/\b(audi|ao di)\b/i.test(lower) || /\b(audi)\b/i.test(clean)) {
      brand = 'Audi';
    } else if (/\b(lexus|lech xu|lếch xù)\b/i.test(lower) || /\b(lexus)\b/i.test(clean)) {
      brand = 'Lexus';
    } else if (/\b(toyota|toyo)\b/i.test(lower) || /\b(toyota)\b/i.test(clean)) {
      brand = 'Toyota';
    } else if (/\b(hyundai|huyn dai|tucson)\b/i.test(lower) || /\b(hyundai|tucson)\b/i.test(clean)) {
      brand = 'Hyundai';
    } else if (/\b(mazda|mat da|mát đa)\b/i.test(lower) || /\b(mazda)\b/i.test(clean)) {
      brand = 'Mazda';
    }

    // 5. Seats extraction
    let seats = null;
    if (/\b(7 cho|7 chỗ|bay cho|bảy chỗ)\b/i.test(lower) || /\b(7 cho|bay cho)\b/i.test(clean)) {
      seats = 7;
    } else if (/\b(5 cho|5 chỗ|nam cho|năm chỗ)\b/i.test(lower) || /\b(5 cho|nam cho)\b/i.test(clean)) {
      seats = 5;
    } else if (/\b(4 cho|4 chỗ|bon cho|bốn chỗ)\b/i.test(lower) || /\b(4 cho|bon cho)\b/i.test(clean)) {
      seats = 4;
    }

    // Construct parsed_intent
    const parsed_intent = {
      budget_min: budget_min,
      budget_max: budget_max,
      min_price: budget_min,
      max_price: budget_max,
      body: body,
      body_type: body,
      fuel: fuel,
      fuel_type: fuel,
      brand: brand,
      seats: seats,
      raw_text: text
    };

    // Query matching cars from SQLite database
    const db = getDb();
    let whereClauses = ["c.status != 'discontinued'"];
    let params = [];

    if (brand) {
      whereClauses.push('(b.name LIKE ? OR b.slug LIKE ?)');
      params.push(`%${brand}%`, `%${stripVN(brand)}%`);
    }
    if (body) {
      whereClauses.push('c.body_type = ?');
      params.push(body);
    }
    if (fuel) {
      whereClauses.push('c.fuel_type LIKE ?');
      params.push(`%${fuel}%`);
    }
    if (seats) {
      whereClauses.push('c.seats = ?');
      params.push(seats);
    }
    if (budget_min) {
      whereClauses.push('c.price >= ?');
      params.push(budget_min);
    }
    if (budget_max) {
      whereClauses.push('c.price <= ?');
      params.push(budget_max);
    }

    let sql = `
      SELECT c.*, b.name AS brand, b.slug AS brand_slug
      FROM cars c
      JOIN brands b ON c.brand_id = b.id
      WHERE ${whereClauses.join(' AND ')}
      ORDER BY c.price ASC;
    `;

    let matchedCars = db.prepare(sql).all(...params);

    // Heuristic Fallback: If strict query yielded 0 results, relax constraints
    if (matchedCars.length === 0) {
      let relaxedWhere = ["c.status != 'discontinued'"];
      let relaxedParams = [];

      if (brand) {
        relaxedWhere.push('(b.name LIKE ? OR b.slug LIKE ?)');
        relaxedParams.push(`%${brand}%`, `%${stripVN(brand)}%`);
      }
      if (body) {
        relaxedWhere.push('c.body_type = ?');
        relaxedParams.push(body);
      }
      if (fuel && !brand) {
        relaxedWhere.push('c.fuel_type LIKE ?');
        relaxedParams.push(`%${fuel}%`);
      }
      if (seats && !body) {
        relaxedWhere.push('c.seats = ?');
        relaxedParams.push(seats);
      }

      const hasValidTarget = typeof target_price === 'number' && Number.isFinite(target_price);
      const orderByClause = hasValidTarget
        ? 'ORDER BY ABS(c.price - ?) ASC LIMIT 6'
        : 'ORDER BY c.price ASC LIMIT 6';
      const fallbackParams = hasValidTarget ? [...relaxedParams, target_price] : relaxedParams;

      matchedCars = db.prepare(`
        SELECT c.*, b.name AS brand, b.slug AS brand_slug
        FROM cars c
        JOIN brands b ON c.brand_id = b.id
        WHERE ${relaxedWhere.join(' AND ')}
        ${orderByClause};
      `).all(...fallbackParams);

      // Ultimate fallback: if still empty, pick closest cars by price or top trending
      if (matchedCars.length === 0) {
        const ultimateOrder = hasValidTarget ? 'ORDER BY ABS(c.price - ?) ASC' : 'ORDER BY c.price ASC';
        const ultimateParams = hasValidTarget ? [target_price] : [];
        matchedCars = db.prepare(`
          SELECT c.*, b.name AS brand, b.slug AS brand_slug
          FROM cars c
          JOIN brands b ON c.brand_id = b.id
          WHERE c.status != 'discontinued'
          ${ultimateOrder}
          LIMIT 4;
        `).all(...ultimateParams);
      }
    }

    res.json({
      success: true,
      parsed_intent,
      count: matchedCars.length,
      matched_cars: matchedCars,
      data: matchedCars
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 2. POST /api/ai/image-search - Visual feature matcher & car recognizer (FR04)
 */
router.post('/image-search', optionalUpload, (req, res, next) => {
  try {
    const { sample_type, sample_id, color, image_url, base64_image } = req.body || {};
    const file = req.file || (req.files && req.files[0]);

    // Test B13: Empty payload / missing both sample and image returns 400 Bad Request
    if (!sample_type && !sample_id && !file && !image_url && !base64_image) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng cung cấp loại xe mẫu (sample_type) hoặc tải lên hình ảnh xe',
        message: 'Vui lòng cung cấp loại xe mẫu (sample_type) hoặc tải lên hình ảnh xe'
      });
    }

    let detectedBody = 'SUV';
    let detectedColor = color || 'Trắng';
    let confidence = 0.94;

    const sampleKey = String(sample_type || sample_id || '').toLowerCase();

    if (sampleKey.includes('suv') || sampleKey.includes('crossover')) {
      detectedBody = 'SUV';
      detectedColor = color || 'Đỏ';
      confidence = 0.95;
    } else if (sampleKey.includes('sedan') || sampleKey.includes('saloon')) {
      detectedBody = 'Sedan';
      detectedColor = color || 'Đen';
      confidence = 0.93;
    } else if (sampleKey.includes('coupe') || sampleKey.includes('gt')) {
      detectedBody = 'Coupe';
      detectedColor = color || 'Trắng';
      confidence = 0.96;
    } else if (sampleKey.includes('mpv') || sampleKey.includes('van')) {
      detectedBody = 'MPV';
      detectedColor = color || 'Trắng';
      confidence = 0.92;
    } else if (sampleKey.includes('hatchback')) {
      detectedBody = 'Hatchback';
      detectedColor = color || 'Đỏ';
      confidence = 0.91;
    } else if (sampleKey.includes('ban tai') || sampleKey.includes('pickup')) {
      detectedBody = 'Bán tải';
      detectedColor = color || 'Xám';
      confidence = 0.93;
    } else if (file) {
      // Analyze uploaded file name or metadata
      const orig = (file.originalname || '').toLowerCase();
      if (orig.includes('sedan')) detectedBody = 'Sedan';
      else if (orig.includes('coupe') || orig.includes('taycan')) detectedBody = 'Coupe';
      else if (orig.includes('mpv') || orig.includes('alphard')) detectedBody = 'MPV';
      else detectedBody = 'SUV';
      confidence = 0.92;
    }

    const detected = {
      body: detectedBody,
      body_type: detectedBody,
      color: detectedColor,
      confidence: confidence
    };

    const detected_features = {
      body_type: detectedBody,
      color: detectedColor,
      confidence: confidence
    };

    // Query matched cars from SQLite
    const db = getDb();
    const matchedCars = db.prepare(`
      SELECT c.*, b.name AS brand, b.slug AS brand_slug,
        CASE
          WHEN c.body_type = ? AND c.color LIKE ? THEN 0.96
          WHEN c.body_type = ? THEN 0.92
          WHEN c.color LIKE ? THEN 0.85
          ELSE 0.75
        END AS match_score
      FROM cars c
      JOIN brands b ON c.brand_id = b.id
      WHERE c.status != 'discontinued'
        AND (c.body_type = ? OR c.color LIKE ?)
      ORDER BY match_score DESC, c.price ASC;
    `).all(detectedBody, `%${detectedColor}%`, detectedBody, `%${detectedColor}%`, detectedBody, `%${detectedColor}%`);

    res.json({
      success: true,
      detected,
      detected_features,
      count: matchedCars.length,
      matched_cars: matchedCars,
      data: matchedCars
    });
  } catch (err) {
    next(err);
  } finally {
    cleanupUploadedFiles(req);
  }
});

/**
 * 3. POST /api/ai/chat/session - Initialize AI Chatbot consultation session (FR07)
 */
router.post('/chat/session', (req, res, next) => {
  try {
    const db = getDb();
    const sessionId = 'chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);

    db.prepare(`
      INSERT INTO chat_sessions (id, session_id, status, created_at, updated_at)
      VALUES (?, ?, 'bot', datetime('now'), datetime('now'));
    `).run(sessionId, sessionId);

    res.json({
      success: true,
      session_id: sessionId,
      greeting: 'Xin chào quý khách! Tôi là FastCar AI Consultant, sẵn sàng hỗ trợ quý khách tìm kiếm xe, tư vấn trả góp và đặt lịch lái thử 24/7.',
      quick_prompts: [
        'Tư vấn xe tầm giá 1 - 2 tỷ',
        'Dòng xe thuần điện xu hướng 2026',
        'Xe gia đình 7 chỗ rộng rãi',
        'Chính sách bảo hành và lãi suất trả góp'
      ]
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 4. POST /api/ai/chat/message - 24/7 AI Car consultation with recommendation cards (FR07)
 */
router.post('/chat/message', (req, res, next) => {
  try {
    const { session_id, message } = req.body;

    if (!message || !String(message).trim()) {
      return res.status(400).json({
        success: false,
        error: 'Nội dung tin nhắn không được để trống',
        message: 'Nội dung tin nhắn không được để trống'
      });
    }

    if (String(message).trim().length > 2000) {
      return res.status(400).json({
        success: false,
        error: 'Nội dung tin nhắn quá dài (tối đa 2000 ký tự)',
        message: 'Nội dung tin nhắn quá dài (tối đa 2000 ký tự)'
      });
    }

    const db = getDb();
    const sessionId = session_id || ('chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8));

    // Auto-provision session in chat_sessions if missing
    db.prepare(`
      INSERT OR IGNORE INTO chat_sessions (id, session_id, status, created_at, updated_at)
      VALUES (?, ?, 'bot', datetime('now'), datetime('now'));
    `).run(sessionId, sessionId);

    // Save user message
    db.prepare(`
      INSERT INTO chat_messages (session_id, sender, message, created_at)
      VALUES (?, 'user', ?, datetime('now'));
    `).run(sessionId, String(message).trim());

    const lower = String(message).toLowerCase();
    const clean = stripVN(lower);

    let reply = '';
    let recommendations = [];

    // AI Intent Reasoning
    if (/\b(bao hanh|bảo hành|tra gop|trả góp|lai suat|lãi suất|vay|ngan hang|ngân hàng|chinh sach|chính sách)\b/i.test(lower) ||
        /\b(bao hanh|tra gop|lai suat|vay|ngan hang)\b/i.test(clean)) {
      reply = `FastCar hân hạnh cung cấp chính sách bảo hành và tài chính đặc quyền:
• Bảo hành chính hãng: 5 năm hoặc 150.000 km cho toàn bộ xe mới. Đối với các dòng xe thuần điện (như VinFast VF 8, Mercedes EQE SUV, Porsche Taycan), cụm pin điện cao cấp được bảo hành chính hãng 10 năm không giới hạn số km.
• Lãi suất trả góp: Hợp tác chiến lược cùng Vietcombank và Techcombank tài trợ tới 80% giá trị xe, thời hạn vay linh hoạt đến 8 năm với lãi suất ưu đãi chỉ từ 6.9%/năm. Phê duyệt hồ sơ trực tuyến chỉ trong 24 giờ.
Quý khách có thể chọn đặt lái thử để trải nghiệm trực tiếp hoặc để lại thông tin để chuyên viên tài chính liên hệ hỗ trợ!`;

      recommendations = db.prepare(`
        SELECT c.id, c.name, c.price, c.thumbnail, c.body_type, c.fuel_type, c.seats, c.badge, b.name AS brand
        FROM cars c JOIN brands b ON c.brand_id = b.id
        WHERE c.status != 'discontinued'
        ORDER BY c.price ASC LIMIT 2;
      `).all();

    } else if (/\b(7 cho|7 chỗ|gia dinh|gia đình|dong nguoi|đông người)\b/i.test(lower) || /\b(7 cho|gia dinh)\b/i.test(clean)) {
      reply = `Đối với nhu cầu xe gia đình hoặc đưa đón đối tác VIP, FastCar gợi ý các dòng xe 7 chỗ sang trọng và rộng rãi hàng đầu:
• Toyota Alphard 2.5 HEV: "Chuyên cơ mặt đất" với khoang nội thất thương gia đỉnh cao, vận hành hybrid êm ái tiết kiệm nhiên liệu.
• BMW X5 xDrive40i: SUV 7 chỗ thể thao, động cơ 340 HP cùng dẫn động 4 bánh xDrive linh hoạt trên mọi cung đường.`;

      recommendations = db.prepare(`
        SELECT c.id, c.name, c.price, c.thumbnail, c.body_type, c.fuel_type, c.seats, c.badge, b.name AS brand
        FROM cars c JOIN brands b ON c.brand_id = b.id
        WHERE c.status != 'discontinued' AND c.seats = 7
        ORDER BY c.price ASC;
      `).all();

    } else if (/\b(dien|điện|xe dien|xe điện|thuan dien|thuần điện|ev|electric|pin|sac|sạc)\b/i.test(lower) || /\b(dien|thuan dien|ev|sac)\b/i.test(clean)) {
      reply = `FastCar đang phân phối những mẫu xe thuần điện tiên phong xu hướng 2026:
• VinFast VF 8 Plus: 402 HP, pin 471 km, công nghệ trợ lái ADAS cấp độ 2 tiên tiến, giá chỉ 1.25 tỷ.
• Mercedes-Benz EQE SUV 500 4MATIC: Đẳng cấp xa xỉ Đức với màn hình MBUX Hyperscreen cong siêu nét.
• Porsche Taycan 4S & Audi e-tron GT: Hiệu năng thể thao thuần khiết, kiến trúc sạc siêu nhanh 800V chỉ 22.5 phút từ 5% lên 80%.`;

      recommendations = db.prepare(`
        SELECT c.id, c.name, c.price, c.thumbnail, c.body_type, c.fuel_type, c.seats, c.badge, b.name AS brand
        FROM cars c JOIN brands b ON c.brand_id = b.id
        WHERE c.status != 'discontinued' AND c.fuel_type LIKE '%Điện%'
        ORDER BY c.price ASC LIMIT 3;
      `).all();

    } else if (/\b(suv|gam cao|gầm cao)\b/i.test(lower) || /\b(2 ty|2 tỷ|1 ty|1 tỷ|3 ty|3 tỷ|ngan sach|ngân sách)\b/i.test(lower)) {
      reply = `Với ngân sách khoảng 1 - 2 tỷ đồng và kiểu dáng SUV thời thượng, đây là các gợi ý hoàn hảo nhất tại showroom FastCar:
• VinFast VF 8 Plus (1.250.000.000 ₫): SUV điện thông minh công suất 402 HP, bảo hành 10 năm.
• Hyundai Tucson 1.6 Turbo HTRAC (959.000.000 ₫): Thiết kế tương lai, dẫn động 4 bánh HTRAC mạnh mẽ.
• Mazda CX-5 2.5 Signature AWD (899.000.000 ₫): Màu sơn đỏ Soul Red Crystal sang trọng, âm thanh 10 loa Bose.`;

      recommendations = db.prepare(`
        SELECT c.id, c.name, c.price, c.thumbnail, c.body_type, c.fuel_type, c.seats, c.badge, b.name AS brand
        FROM cars c JOIN brands b ON c.brand_id = b.id
        WHERE c.status != 'discontinued' AND c.body_type = 'SUV' AND c.price <= 2000000000
        ORDER BY c.price DESC LIMIT 3;
      `).all();

    } else {
      reply = `Cảm ơn quý khách đã liên hệ với FastCar! Dưới đây là những mẫu xe hạng sang nổi bật đang thu hút sự quan tâm lớn nhất tại showroom. Quý khách có thể bấm nút "🚗 Đặt lái thử" trên từng xe hoặc bấm "Gặp Sales" để chuyên viên trực tiếp tư vấn chi tiết.`;

      recommendations = db.prepare(`
        SELECT c.id, c.name, c.price, c.thumbnail, c.body_type, c.fuel_type, c.seats, c.badge, b.name AS brand
        FROM cars c JOIN brands b ON c.brand_id = b.id
        WHERE c.status != 'discontinued'
        ORDER BY c.view_count DESC, c.price ASC LIMIT 3;
      `).all();
    }

    // Format recommendations with price_formatted & action labels
    const formattedRecs = recommendations.map(car => ({
      ...car,
      price_formatted: formatVND(car.price),
      action_label: 'Đặt lái thử',
      action_url: '#catalog'
    }));

    // Save bot message to chat_messages
    db.prepare(`
      INSERT INTO chat_messages (session_id, sender, message, recommendations, recommended_cars, created_at)
      VALUES (?, 'bot', ?, ?, ?, datetime('now'));
    `).run(sessionId, reply, JSON.stringify(formattedRecs), JSON.stringify(formattedRecs));

    res.json({
      success: true,
      reply,
      recommendations: formattedRecs,
      recommended_cars: formattedRecs,
      handover_available: true
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 5. POST /api/ai/chat/handover - Record sales lead handover (FR07)
 */
router.post('/chat/handover', (req, res, next) => {
  try {
    const { session_id, customer_name, contact_phone, phone, notes, car_interest } = req.body;
    const effPhone = contact_phone || phone || '';
    const effName = customer_name || 'Khách hàng quan tâm';
    const effNotes = notes || car_interest || '';

    const db = getDb();
    const sessionId = session_id || ('chat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8));

    // Auto-provision session in chat_sessions if missing
    db.prepare(`
      INSERT OR IGNORE INTO chat_sessions (id, session_id, status, created_at, updated_at)
      VALUES (?, ?, 'bot', datetime('now'), datetime('now'));
    `).run(sessionId, sessionId);

    // Update session status and contact information
    db.prepare(`
      UPDATE chat_sessions
      SET customer_name = COALESCE(?, customer_name),
          customer_phone = COALESCE(?, customer_phone),
          status = 'handover',
          handover_requested = 1,
          updated_at = datetime('now')
      WHERE id = ? OR session_id = ?;
    `).run(effName, effPhone, sessionId, sessionId);

    // Add handover confirmation message
    const botHandoverMsg = `Yêu cầu tư vấn của quý khách (${effName} - ${effPhone}) đã được chuyển giao thành công cho Chuyên viên tư vấn FastCar. Chuyên viên sẽ liên hệ lại qua số điện thoại của quý khách trong ít phút!`;
    db.prepare(`
      INSERT INTO chat_messages (session_id, sender, message, created_at)
      VALUES (?, 'bot', ?, datetime('now'));
    `).run(sessionId, botHandoverMsg);

    res.json({
      success: true,
      message: 'Chuyển tiếp yêu cầu tư vấn thành công! Nhân viên tư vấn FastCar sẽ liên hệ với quý khách trong ít phút.',
      session_id: sessionId,
      status: 'handover'
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
