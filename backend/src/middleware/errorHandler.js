/**
 * Global Centralized Error Handling Middleware for FastCar Express Backend
 */
function errorHandler(err, req, res, next) {
  // If response headers already sent, delegate to default express error handler
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.status || err.statusCode || 500;
  let message = err.message || 'Lỗi máy chủ nội bộ (Internal Server Error)';
  let errorCode = err.code || 'INTERNAL_ERROR';
  let details = err.details || null;

  // Handle Multer upload errors
  if (err.name === 'MulterError') {
    statusCode = 400;
    errorCode = 'UPLOAD_ERROR';
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Kích thước tệp vượt quá giới hạn cho phép (tối đa 5MB).';
    } else {
      message = `Lỗi tải lên tệp: ${err.message}`;
    }
  }

  // Handle JWT authentication errors
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    errorCode = 'INVALID_TOKEN';
    message = 'Phiên đăng nhập không hợp lệ hoặc mã xác thực không đúng.';
  } else if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    errorCode = 'TOKEN_EXPIRED';
    message = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  }

  // Handle SQLite constraint violations
  if (err.code === 'ERR_SQLITE_ERROR' || (err.message && err.message.includes('SQLITE_CONSTRAINT'))) {
    if (err.message.includes('UNIQUE constraint failed')) {
      statusCode = 409;
      errorCode = 'CONFLICT';
      if (err.message.includes('users.email')) {
        message = 'Email này đã được đăng ký tài khoản trong hệ thống.';
      } else if (err.message.includes('users.phone')) {
        message = 'Số điện thoại này đã được sử dụng.';
      } else if (err.message.includes('test_drive_bookings')) {
        message = 'Khung giờ này xe đã có khách đặt lịch. Vui lòng chọn giờ khác!';
      } else {
        message = 'Dữ liệu đã tồn tại trong hệ thống (vi phạm ràng buộc duy nhất).';
      }
    } else if (err.message.includes('FOREIGN KEY constraint failed')) {
      statusCode = 400;
      errorCode = 'FOREIGN_KEY_VIOLATION';
      message = 'Tham chiếu dữ liệu không hợp lệ.';
    } else if (err.message.includes('CHECK constraint failed')) {
      statusCode = 400;
      errorCode = 'CHECK_CONSTRAINT_VIOLATION';
      message = 'Giá trị dữ liệu không hợp lệ theo quy định hệ thống.';
    }
  } else if (err.message && err.message.includes('database is locked')) {
    statusCode = 503;
    errorCode = 'DATABASE_BUSY';
    message = 'Hệ thống đang bận xử lý dữ liệu, vui lòng thử lại sau.';
  }

  // Handle JSON parsing syntax errors
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    errorCode = 'INVALID_JSON';
    message = 'Dữ liệu JSON gửi lên không đúng định dạng.';
  }

  // Log 500 errors for internal server debugging
  if (statusCode >= 500) {
    console.error(`[FastCar Error ${statusCode}] ${req.method} ${req.originalUrl}:`, err);
  }

  res.status(statusCode).json({
    success: false,
    error: message,
    message,
    code: errorCode,
    ...(details ? { details } : {}),
    ...(process.env.NODE_ENV === 'development' ? { stack: err.stack } : {})
  });
}

module.exports = errorHandler;
