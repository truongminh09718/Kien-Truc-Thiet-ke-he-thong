const multer = require('multer');
const path = require('node:path');
const fs = require('node:fs');

// Ensure upload directory exists
const uploadsDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Subdirectories for organization
['licenses', 'cars', 'reviews', 'avatars'].forEach((subDir) => {
  const p = path.join(uploadsDir, subDir);
  if (!fs.existsSync(p)) {
    fs.mkdirSync(p, { recursive: true });
  }
});

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    let dest = uploadsDir;
    if (
      file.fieldname === 'driver_license' ||
      file.fieldname === 'gplx' ||
      file.fieldname === 'license_file' ||
      file.fieldname === 'license_image'
    ) {
      dest = path.join(uploadsDir, 'licenses');
    } else if (file.fieldname === 'avatar') {
      dest = path.join(uploadsDir, 'avatars');
    } else if (file.fieldname === 'car_image' || file.fieldname === 'thumbnail' || file.fieldname === 'image' || file.fieldname === 'file') {
      dest = path.join(uploadsDir, 'cars');
    } else if (file.fieldname === 'review_media') {
      dest = path.join(uploadsDir, 'reviews');
    }
    cb(null, dest);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeField = String(file.fieldname || 'file').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'file';
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, `${safeField}-${uniqueSuffix}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf'];
  const allowedMimes = [
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'application/pdf'
  ];
  const ext = path.extname(file.originalname).toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();

  if (allowedExts.includes(ext) && (!mime || allowedMimes.includes(mime))) {
    cb(null, true);
  } else {
    const error = new Error('Định dạng tệp không được hỗ trợ. Chỉ chấp nhận JPG, PNG, WEBP, GIF và PDF.');
    error.status = 400;
    cb(error, false);
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5 MB max limit
  },
  fileFilter
});

module.exports = upload;
