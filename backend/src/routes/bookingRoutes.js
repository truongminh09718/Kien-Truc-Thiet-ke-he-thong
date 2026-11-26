const express = require('express');
const router = express.Router();
const fs = require('node:fs');
const path = require('node:path');
const { getDb } = require('../config/database');
const upload = require('../middleware/upload');
const { authenticateToken } = require('../middleware/auth');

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

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normalizeTimeSlot(slotStr) {
  if (typeof slotStr !== 'string') return null;
  const match = slotStr.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

// Optional file upload middleware supporting both JSON and multipart/form-data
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

const STANDARD_SLOTS = ['09:00', '10:30', '14:00', '16:30'];

/**
 * Generate inline SVG QR code data URI
 */
function generateQrCodeDataUri(code, carName, date, slot) {
  const safeName = (carName || 'FastCar').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
    <rect width="200" height="200" fill="#ffffff" rx="12"/>
    <rect x="15" y="15" width="42" height="42" fill="#1B365D" rx="4"/>
    <rect x="23" y="23" width="26" height="26" fill="#ffffff"/>
    <rect x="29" y="29" width="14" height="14" fill="#2563EB"/>
    <rect x="143" y="15" width="42" height="42" fill="#1B365D" rx="4"/>
    <rect x="151" y="23" width="26" height="26" fill="#ffffff"/>
    <rect x="157" y="29" width="14" height="14" fill="#2563EB"/>
    <rect x="15" y="143" width="42" height="42" fill="#1B365D" rx="4"/>
    <rect x="23" y="151" width="26" height="26" fill="#ffffff"/>
    <rect x="29" y="157" width="14" height="14" fill="#2563EB"/>
    <!-- Matrix dots -->
    <circle cx="100" cy="35" r="5" fill="#1B365D"/>
    <circle cx="120" cy="25" r="4" fill="#2563EB"/>
    <circle cx="80" cy="45" r="4" fill="#1B365D"/>
    <circle cx="100" cy="100" r="14" fill="#1B365D"/>
    <circle cx="100" cy="100" r="7" fill="#ffffff"/>
    <circle cx="70" cy="85" r="5" fill="#2563EB"/>
    <circle cx="130" cy="85" r="5" fill="#2563EB"/>
    <circle cx="70" cy="115" r="4" fill="#1B365D"/>
    <circle cx="130" cy="115" r="4" fill="#1B365D"/>
    <circle cx="100" cy="155" r="6" fill="#2563EB"/>
    <circle cx="140" cy="145" r="5" fill="#1B365D"/>
    <circle cx="160" cy="165" r="5" fill="#2563EB"/>
    <text x="100" y="188" font-family="'Plus Jakarta Sans', monospace, sans-serif" font-size="11" font-weight="bold" fill="#1B365D" text-anchor="middle">${code}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * 1. GET /api/bookings/available-slots - Query available time slots for a car on a date (FR06)
 */
router.get('/available-slots', (req, res, next) => {
  try {
    const db = getDb();
    const rawCarId = String(req.query.car_id || req.query.carId || '1').trim();
    if (!/^\d+$/.test(rawCarId)) {
      return res.status(400).json({
        success: false,
        error: 'car_id không hợp lệ'
      });
    }
    const carId = parseInt(rawCarId, 10);
    const date = String(req.query.date || req.query.booking_date || '').trim();

    if (!date || !isValidCalendarDate(date)) {
      return res.status(400).json({
        success: false,
        error: 'Tham số date là bắt buộc và phải đúng định dạng YYYY-MM-DD'
      });
    }

    // Query all non-cancelled bookings for this car on this date
    const bookedRows = db.prepare(`
      SELECT time_slot
      FROM test_drive_bookings
      WHERE car_id = ? AND booking_date = ? AND status != 'cancelled';
    `).all(carId, date);

    const bookedSet = new Set(bookedRows.map(r => r.time_slot));

    const slots = STANDARD_SLOTS.map(time => ({
      time,
      available: !bookedSet.has(time)
    }));

    res.json({
      success: true,
      car_id: carId,
      date,
      slots
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 2. POST /api/bookings - Create new test drive booking with conflict check & QR code (FR06)
 */
router.post('/', optionalUpload, (req, res, next) => {
  let bookingSaved = false;
  try {
    const db = getDb();
    const body = req.body || {};

    const carId = parseInt(body.car_id || body.carId, 10);
    const bookingDate = String(body.booking_date || body.date || '').trim();
    const rawSlot = String(body.time_slot || body.slot || body.time || '').trim();
    const timeSlot = normalizeTimeSlot(rawSlot);
    const customerName = String(body.customer_name || body.name || '').trim();
    const customerPhone = String(body.customer_phone || body.phone || '').trim();
    const customerEmail = String(body.customer_email || body.email || '').trim();
    const locationType = body.location_type === 'home' ? 'home' : 'showroom';
    const showroomId = body.showroom_id ? parseInt(body.showroom_id, 10) : 1;
    const address = String(body.home_address || body.address || '').trim();
    const notes = String(body.notes || '').trim();
    const userId = body.user_id ? parseInt(body.user_id, 10) : null;

    // Check file upload or license parameter
    let licenseUrl = body.license_file || body.license_image || body.driver_license_url || null;
    const uploadedFile = req.file || (req.files && req.files[0]);
    if (uploadedFile) {
      const subFolder = path.basename(uploadedFile.destination || 'licenses');
      licenseUrl = subFolder === 'uploads'
        ? `/uploads/${uploadedFile.filename}`
        : `/uploads/${subFolder}/${uploadedFile.filename}`;
    }

    // Validation (Boundary B11)
    if (!carId || isNaN(carId)) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng chọn mẫu xe cần lái thử (car_id không hợp lệ)'
      });
    }

    const car = db.prepare('SELECT id, name FROM cars WHERE id = ?').get(carId);
    if (!car) {
      return res.status(400).json({
        success: false,
        error: 'Không tìm thấy xe yêu cầu trong hệ thống'
      });
    }

    if (!customerName) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng cung cấp họ và tên khách hàng'
      });
    }

    // Phone validation (Vietnamese phone standard: 9-15 characters, valid format)
    if (!customerPhone || customerPhone.length < 9 || !/^[0-9+() -]{9,15}$/.test(customerPhone)) {
      return res.status(400).json({
        success: false,
        error: 'Số điện thoại không hợp lệ. Vui lòng kiểm tra lại'
      });
    }

    if (!bookingDate || !isValidCalendarDate(bookingDate)) {
      return res.status(400).json({
        success: false,
        error: 'Ngày hẹn lái thử không hợp lệ (định dạng YYYY-MM-DD)'
      });
    }

    if (!timeSlot) {
      return res.status(400).json({
        success: false,
        error: 'Khung giờ lái thử không hợp lệ (định dạng HH:MM)'
      });
    }

    // Validation for home test drive address (location_type === 'home')
    if (locationType === 'home' || body.location_type === 'home') {
      const rawAddr = body.home_address !== undefined ? body.home_address : body.address;
      if (!rawAddr || typeof rawAddr !== 'string' || !rawAddr.trim()) {
        return res.status(400).json({
          success: false,
          error: 'Vui lòng cung cấp địa chỉ nhận xe tận nhà',
          message: 'Vui lòng cung cấp địa chỉ nhận xe tận nhà'
        });
      }
    }

    // Check collision prevention (Boundary B10)
    const existing = db.prepare(`
      SELECT id, time_slot
      FROM test_drive_bookings
      WHERE car_id = ? AND booking_date = ? AND time_slot = ? AND status != 'cancelled';
    `).get(carId, bookingDate, timeSlot);

    if (existing) {
      // Find remaining available slots on this date
      const bookedOnDate = db.prepare(`
        SELECT time_slot
        FROM test_drive_bookings
        WHERE car_id = ? AND booking_date = ? AND status != 'cancelled';
      `).all(carId, bookingDate);

      const bookedSet = new Set(bookedOnDate.map(r => r.time_slot));
      let suggestedSlots = STANDARD_SLOTS.filter(s => !bookedSet.has(s) && s !== timeSlot);

      // If all standard slots on this date are booked, suggest alternate slots for next day
      if (suggestedSlots.length === 0) {
        suggestedSlots = ['09:00', '14:00'];
      }

      return res.status(409).json({
        success: false,
        error: 'Khung giờ này xe đã có khách đặt lịch. Vui lòng chọn giờ khác!',
        message: 'Khung giờ này xe đã có khách đặt lịch. Vui lòng chọn giờ khác!',
        suggested_slots: suggestedSlots,
        alternate_slots: suggestedSlots
      });
    }

    // Generate unique booking code: MC-XXXXXX
    let bookingCode = '';
    for (let attempts = 0; attempts < 10; attempts++) {
      const candidate = 'MC-' + Math.floor(100000 + Math.random() * 900000);
      const codeCheck = db.prepare('SELECT id FROM test_drive_bookings WHERE booking_code = ?').get(candidate);
      if (!codeCheck) {
        bookingCode = candidate;
        break;
      }
    }
    if (!bookingCode) {
      bookingCode = 'MC-' + Date.now().toString().slice(-6);
    }

    // Generate inline SVG QR code data URI
    const qrCodeUri = generateQrCodeDataUri(bookingCode, car.name, bookingDate, timeSlot);

    // Insert booking record into SQLite database
    let insertResult;
    try {
      insertResult = db.prepare(`
        INSERT INTO test_drive_bookings (
          booking_code, user_id, car_id, showroom_id,
          location_type, home_address, address,
          booking_date, time_slot,
          customer_name, customer_phone, customer_email,
          driver_license_url, license_image, qr_code,
          status, notes, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?,
          ?, ?, ?,
          ?, ?,
          ?, ?, ?,
          ?, ?, ?,
          'pending', ?, datetime('now'), datetime('now')
        );
      `).run(
        bookingCode,
        userId,
        carId,
        showroomId,
        locationType,
        address || null,
        address || null,
        bookingDate,
        timeSlot,
        customerName,
        customerPhone,
        customerEmail || null,
        licenseUrl || null,
        licenseUrl || null,
        qrCodeUri,
        notes || null
      );
    } catch (insertErr) {
      // Catch concurrent SQLite unique constraint collisions
      if (insertErr.message && (insertErr.message.includes('UNIQUE') || insertErr.message.includes('test_drive_bookings'))) {
        const bookedOnDate = db.prepare(`
          SELECT time_slot
          FROM test_drive_bookings
          WHERE car_id = ? AND booking_date = ? AND status != 'cancelled';
        `).all(carId, bookingDate);
        const bookedSet = new Set(bookedOnDate.map(r => r.time_slot));
        const suggestedSlots = STANDARD_SLOTS.filter(s => !bookedSet.has(s) && s !== timeSlot);

        return res.status(409).json({
          success: false,
          error: 'Khung giờ này xe đã có khách đặt lịch. Vui lòng chọn giờ khác!',
          message: 'Khung giờ này xe đã có khách đặt lịch. Vui lòng chọn giờ khác!',
          suggested_slots: suggestedSlots.length > 0 ? suggestedSlots : ['09:00', '14:00'],
          alternate_slots: suggestedSlots.length > 0 ? suggestedSlots : ['09:00', '14:00']
        });
      }
      throw insertErr;
    }

    bookingSaved = true;
    const newId = insertResult.lastInsertRowid;

    res.status(201).json({
      success: true,
      message: 'Đặt lịch lái thử thành công!',
      booking_code: bookingCode,
      id: newId,
      qr_code: qrCodeUri,
      data: {
        id: newId,
        booking_code: bookingCode,
        car_id: carId,
        car_name: car.name,
        booking_date: bookingDate,
        time_slot: timeSlot,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_email: customerEmail,
        location_type: locationType,
        home_address: address,
        address: address,
        status: 'pending',
        qr_code: qrCodeUri,
        driver_license_url: licenseUrl,
        license_image: licenseUrl
      }
    });
  } catch (err) {
    next(err);
  } finally {
    if (!bookingSaved) {
      cleanupUploadedFiles(req);
    }
  }
});

/**
 * 3. GET /api/bookings/:id - View booking details
 */
router.get('/:id', authenticateToken, (req, res, next) => {
  try {
    const db = getDb();
    const rawId = String(req.params.id || '').trim();
    if (!/^\d+$/.test(rawId)) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy lịch hẹn lái thử'
      });
    }
    const id = parseInt(rawId, 10);

    const booking = db.prepare(`
      SELECT b.*, c.name AS car_name, c.thumbnail AS car_thumbnail, c.price AS car_price,
             s.name AS showroom_name, s.address AS showroom_address
      FROM test_drive_bookings b
      JOIN cars c ON b.car_id = c.id
      LEFT JOIN showrooms s ON b.showroom_id = s.id
      WHERE b.id = ?;
    `).get(id);

    if (!booking) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy lịch hẹn lái thử'
      });
    }

    const isStaffOrAdmin = ['admin', 'staff'].includes(req.user.role);
    if (!isStaffOrAdmin && booking.user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Bạn không có quyền xem lịch hẹn này'
      });
    }

    res.json({
      success: true,
      booking,
      data: booking
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
