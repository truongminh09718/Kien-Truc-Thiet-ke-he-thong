const jwt = require('jsonwebtoken');
const { getDb } = require('../config/database');

const JWT_SECRET = process.env.JWT_SECRET || 'fastcar_super_secret_jwt_key_2026';

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) {
    return res.status(401).json({
      success: false,
      error: 'Yêu cầu token xác thực (Authorization header missing)',
      message: 'Yêu cầu token xác thực (Authorization header missing)'
    });
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') {
    return res.status(401).json({
      success: false,
      error: 'Định dạng token không hợp lệ (yêu cầu: Bearer <token>)',
      message: 'Định dạng token không hợp lệ (yêu cầu: Bearer <token>)'
    });
  }

  const token = parts[1];
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(401).json({
        success: false,
        error: 'Token không hợp lệ hoặc đã hết hạn',
        message: 'Token không hợp lệ hoặc đã hết hạn'
      });
    }

    // Reject intermediate 2FA staging tokens from accessing protected resources
    if (decoded && decoded.purpose === '2fa_verification') {
      return res.status(401).json({
        success: false,
        error: 'Token tạm thời yêu cầu hoàn thành xác thực 2FA (TOTP) trước khi truy cập tài nguyên.',
        message: 'Token tạm thời yêu cầu hoàn thành xác thực 2FA (TOTP) trước khi truy cập tài nguyên.',
        code: 'REQUIRE_2FA'
      });
    }

    try {
      const db = getDb();
      const user = db.prepare(
        'SELECT id, full_name, email, phone, role, two_factor_enabled FROM users WHERE id = ?'
      ).get(decoded.id);

      if (!user) {
        return res.status(401).json({
          success: false,
          error: 'Người dùng không tồn tại hoặc đã bị khóa',
          message: 'Người dùng không tồn tại hoặc đã bị khóa'
        });
      }

      req.user = user;
      next();
    } catch (dbErr) {
      next(dbErr);
    }
  });
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Chưa xác thực người dùng',
        message: 'Chưa xác thực người dùng'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: `Không có quyền truy cập. Yêu cầu một trong các quyền: ${allowedRoles.join(', ')}`,
        message: `Không có quyền truy cập. Yêu cầu một trong các quyền: ${allowedRoles.join(', ')}`
      });
    }

    next();
  };
}

module.exports = {
  authenticateToken,
  requireRole,
  JWT_SECRET
};
