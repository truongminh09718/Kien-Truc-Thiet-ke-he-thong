/**
 * FastCar Mucardi Database Configuration & Initialization
 * Uses Node.js v24 native `node:sqlite` (DatabaseSync)
 */
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

// Resolve database path: memory for automated testing, file for dev/production
function getDbPath() {
  if (process.env.NODE_ENV === 'test') {
    return ':memory:';
  }
  return process.env.DB_PATH || path.join(__dirname, '../../data/fastcar.sqlite');
}

let dbInstance = null;

const SCHEMA_DDL = `
PRAGMA foreign_keys = ON;

-- 1. BẢNG NGƯỜI DÙNG & PHÂN QUYỀN (FR01, FR02)
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    phone TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer', 'staff', 'admin')),
    avatar TEXT DEFAULT '/uploads/avatars/default.png',
    two_factor_secret TEXT,
    two_factor_enabled INTEGER DEFAULT 0 CHECK(two_factor_enabled IN (0, 1)),
    social_provider TEXT CHECK(social_provider IN (NULL, 'google', 'facebook', 'zalo')),
    social_id TEXT,
    biometric_public_key TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 2. BẢNG MÃ XÁC THỰC OTP (FR01)
CREATE TABLE IF NOT EXISTS otp_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    identifier TEXT NOT NULL,
    code TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT 'register' CHECK(purpose IN ('register', 'login', 'reset_password')),
    expires_at TEXT NOT NULL,
    is_used INTEGER DEFAULT 0 CHECK(is_used IN (0, 1)),
    used INTEGER DEFAULT 0 CHECK(used IN (0, 1)),
    created_at TEXT DEFAULT (datetime('now'))
);

-- 3. BẢNG HÃNG XE (BRANDS) (FR03, FR04)
CREATE TABLE IF NOT EXISTS brands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    country TEXT,
    logo_url TEXT,
    description TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 4. BẢNG SẢN PHẨM XE Ô TÔ (CARS) (FR03, FR04, FR09)
CREATE TABLE IF NOT EXISTS cars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    model TEXT DEFAULT '',
    body_type TEXT NOT NULL CHECK(body_type IN ('SUV', 'Sedan', 'Coupe', 'Hatchback', 'MPV', 'Crossover', 'Bán tải', 'Convertible')),
    fuel_type TEXT NOT NULL CHECK(fuel_type IN ('Điện', 'Xăng', 'Dầu', 'Hybrid', 'Xăng Hybrid', 'Plug-in Hybrid')),
    condition TEXT NOT NULL CHECK(condition IN ('new', 'used')),
    year INTEGER NOT NULL,
    mileage INTEGER DEFAULT 0,
    price REAL NOT NULL,
    original_price REAL,
    discount_percent REAL DEFAULT 0,
    badge TEXT,
    thumbnail TEXT NOT NULL,
    video_url TEXT,
    description TEXT,
    transmission TEXT DEFAULT 'Tự động',
    seats INTEGER DEFAULT 5,
    color TEXT DEFAULT 'Trắng',
    stock_quantity INTEGER NOT NULL DEFAULT 5,
    is_featured INTEGER DEFAULT 0 CHECK(is_featured IN (0, 1)),
    view_count INTEGER DEFAULT 0,
    status TEXT DEFAULT 'available' CHECK(status IN ('available', 'out_of_stock', 'discontinued')),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 5. BẢNG THÔNG SỐ KỸ THUẬT XE (CAR SPECIFICATIONS) (FR03, FR05)
CREATE TABLE IF NOT EXISTS car_specifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    spec_name TEXT NOT NULL,
    spec_value TEXT NOT NULL,
    unit TEXT,
    is_highlight INTEGER DEFAULT 0 CHECK(is_highlight IN (0, 1)),
    is_highlighted INTEGER DEFAULT 0 CHECK(is_highlighted IN (0, 1))
);

-- 6. BẢNG BỘ ẢNH 360 ĐỘ NỘI/NGOẠI THẤT (CAR 360 VIEWS) (FR03, FR09)
CREATE TABLE IF NOT EXISTS car_360_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    view_type TEXT NOT NULL CHECK(view_type IN ('exterior', 'interior')),
    color_name TEXT DEFAULT 'Tiêu chuẩn',
    color_code TEXT DEFAULT '#FFFFFF',
    angle_step INTEGER DEFAULT 0,
    frame_order INTEGER DEFAULT 0,
    image_url TEXT NOT NULL,
    display_order INTEGER DEFAULT 0
);

-- 7. BẢNG PHỤ KIỆN Ô TÔ (ACCESSORIES) (FR09)
CREATE TABLE IF NOT EXISTS accessories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('Điện tử', 'Sạc điện', 'Nội thất', 'Ngoại thất', 'Bảo dưỡng')),
    price REAL NOT NULL,
    stock_quantity INTEGER DEFAULT 20,
    image_url TEXT,
    compatible_models TEXT DEFAULT 'all',
    compatible_cars TEXT DEFAULT 'all',
    description TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 7.1 BẢNG LIÊN KẾT XE VÀ PHỤ KIỆN (CAR ACCESSORIES)
CREATE TABLE IF NOT EXISTS car_accessories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    accessory_id INTEGER NOT NULL REFERENCES accessories(id) ON DELETE CASCADE,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(car_id, accessory_id)
);

-- 8. BẢNG SHOWROOM TRƯNG BÀY (SHOWROOMS) (FR06)
CREATE TABLE IF NOT EXISTS showrooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    address TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    opening_hours TEXT NOT NULL DEFAULT '08:00 - 20:00 hàng ngày',
    lat REAL,
    lng REAL,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 9. BẢNG ĐẶT LỊCH LÁI THỬ (TEST DRIVE BOOKINGS) (FR06)
CREATE TABLE IF NOT EXISTS test_drive_bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_code TEXT UNIQUE NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE RESTRICT,
    showroom_id INTEGER REFERENCES showrooms(id) ON DELETE SET NULL,
    location_type TEXT NOT NULL CHECK(location_type IN ('showroom', 'home')),
    home_address TEXT,
    booking_date TEXT NOT NULL,
    time_slot TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT,
    driver_license_url TEXT,
    license_image TEXT,
    address TEXT,
    qr_code TEXT,
    driver_license_verified INTEGER DEFAULT 0 CHECK(driver_license_verified IN (0, 1)),
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'completed', 'cancelled')),
    notes TEXT,
    stock_deducted INTEGER NOT NULL DEFAULT 0 CHECK(stock_deducted IN (0, 1)),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- CRITICAL: RÀNG BUỘC CHỐNG TRÙNG LỊCH LÁI THỬ
-- Ngăn chặn 2 khách hàng cùng đặt 1 xe, cùng ngày, cùng khung giờ (ngoại trừ các lịch đã hủy)
CREATE UNIQUE INDEX IF NOT EXISTS idx_test_drive_unique_active
ON test_drive_bookings(car_id, booking_date, time_slot)
WHERE status != 'cancelled';

-- 10. BẢNG ĐÁNH GIÁ & NHẬN XÉT (REVIEWS) (FR08)
CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
    title TEXT,
    comment TEXT NOT NULL,
    media_urls TEXT,
    is_verified_buyer INTEGER DEFAULT 0 CHECK(is_verified_buyer IN (0, 1)),
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    admin_reply TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 11. BẢNG ĐƠN HÀNG (ORDERS) (FR10)
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT UNIQUE NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE RESTRICT,
    total_amount REAL NOT NULL,
    deposit_amount REAL NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL CHECK(payment_method IN ('bank_transfer', 'installment', 'full_cash', 'card', 'vnpay', 'momo', 'deposit_online')),
    payment_status TEXT DEFAULT 'unpaid' CHECK(payment_status IN ('unpaid', 'partially_paid', 'paid', 'refunded')),
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'processing', 'delivering', 'shipping', 'completed', 'cancelled')),
    shipping_address TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    notes TEXT,
    stock_deducted INTEGER NOT NULL DEFAULT 0 CHECK(stock_deducted IN (0, 1)),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 12. BẢNG CHI TIẾT ĐƠN HÀNG (ORDER ITEMS) (FR10)
CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    item_type TEXT NOT NULL CHECK(item_type IN ('car', 'accessory')),
    item_id INTEGER NOT NULL,
    item_name TEXT NOT NULL,
    unit_price REAL NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    color TEXT,
    subtotal REAL NOT NULL
);

-- 13. BẢNG HÓA ĐƠN ĐIỆN TỬ (INVOICES) (FR10)
CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER UNIQUE NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
    invoice_number TEXT UNIQUE NOT NULL,
    invoice_code TEXT,
    invoice_series TEXT DEFAULT '1C26MCD',
    issue_date TEXT NOT NULL,
    seller_name TEXT DEFAULT 'Công ty TNHH FastCar Việt Nam',
    seller_tax_code TEXT DEFAULT '0316888999',
    seller_address TEXT DEFAULT 'Tầng 12, Tòa nhà Mucardi Tower, Phạm Hùng, Nam Từ Liêm, Hà Nội',
    buyer_tax_code TEXT,
    buyer_company TEXT,
    subtotal REAL NOT NULL,
    vat_rate REAL DEFAULT 0.10,
    vat_amount REAL NOT NULL,
    total_with_vat REAL NOT NULL,
    xml_content TEXT NOT NULL,
    pdf_path TEXT,
    lookup_code TEXT UNIQUE NOT NULL,
    digital_sign_status TEXT DEFAULT 'signed' CHECK(digital_sign_status IN ('unsigned', 'signed')),
    signed_at TEXT DEFAULT (datetime('now')),
    created_at TEXT DEFAULT (datetime('now'))
);

-- 14. BẢNG PHIÊN TƯ VẤN CHATBOT AI (CHAT SESSIONS) (FR07)
CREATE TABLE IF NOT EXISTS chat_sessions (
    id TEXT PRIMARY KEY,
    session_id TEXT UNIQUE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    customer_phone TEXT,
    customer_name TEXT,
    budget_max REAL,
    budget_min REAL,
    preferred_body TEXT,
    preferred_fuel TEXT,
    handover_requested INTEGER DEFAULT 0 CHECK(handover_requested IN (0, 1)),
    handover_staff_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status TEXT DEFAULT 'bot' CHECK(status IN ('bot', 'handover', 'closed')),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 15. BẢNG TIN NHẮN TƯ VẤN CHATBOT AI (CHAT MESSAGES) (FR07)
CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    sender TEXT NOT NULL CHECK(sender IN ('user', 'bot', 'staff')),
    message TEXT NOT NULL,
    intent TEXT,
    recommended_cars TEXT,
    recommendations TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- CHỈ MỤC TỐI ƯU HIỆU NĂNG TRUY VẤN
CREATE INDEX IF NOT EXISTS idx_cars_brand_id ON cars(brand_id);
CREATE INDEX IF NOT EXISTS idx_cars_price ON cars(price);
CREATE INDEX IF NOT EXISTS idx_cars_body_fuel ON cars(body_type, fuel_type);
CREATE INDEX IF NOT EXISTS idx_cars_condition ON cars(condition);
CREATE INDEX IF NOT EXISTS idx_cars_status ON cars(status);
CREATE INDEX IF NOT EXISTS idx_car_specs_car_id ON car_specifications(car_id);
CREATE INDEX IF NOT EXISTS idx_car_360_car_id ON car_360_views(car_id);
CREATE INDEX IF NOT EXISTS idx_accessories_category ON accessories(category);
CREATE INDEX IF NOT EXISTS idx_car_accessories_car_id ON car_accessories(car_id);
CREATE INDEX IF NOT EXISTS idx_car_accessories_acc_id ON car_accessories(accessory_id);
CREATE INDEX IF NOT EXISTS idx_reviews_car_id ON reviews(car_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_invoices_order_id ON invoices(order_id);
CREATE INDEX IF NOT EXISTS idx_otp_identifier ON otp_codes(identifier, code);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id);
`;

/**
 * Get or initialize the database connection singleton
 */
function getDb() {
  if (!dbInstance) {
    const dbPath = getDbPath();
    if (dbPath !== ':memory:') {
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    dbInstance = new DatabaseSync(dbPath);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA busy_timeout = 5000;');
    if (dbPath !== ':memory:') {
      dbInstance.exec('PRAGMA journal_mode = WAL;');
    }
  }
  return dbInstance;
}

/**
 * Initialize database tables and indexes
 */
function initDatabase(db = getDb()) {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_DDL);

  // Safely add 'model' column if missing in pre-existing sqlite files
  try {
    const cols = db.prepare("PRAGMA table_info(cars)").all();
    if (!cols.some(c => c.name === 'model')) {
      db.exec("ALTER TABLE cars ADD COLUMN model TEXT DEFAULT '';");
    }
  } catch (e) {
    // Ignore if column already exists
  }

  // Safely update cars table constraints if missing 'Xăng Hybrid' or 'Plug-in Hybrid'
  try {
    const carTable = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='cars'").get();
    if (carTable && carTable.sql && !carTable.sql.includes('Xăng Hybrid')) {
      db.exec(`
        PRAGMA foreign_keys = OFF;
        CREATE TABLE IF NOT EXISTS cars_migrated_m4 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE RESTRICT,
          name TEXT NOT NULL,
          slug TEXT UNIQUE NOT NULL,
          model TEXT DEFAULT '',
          body_type TEXT NOT NULL CHECK(body_type IN ('SUV', 'Sedan', 'Coupe', 'Hatchback', 'MPV', 'Crossover', 'Bán tải', 'Convertible')),
          fuel_type TEXT NOT NULL CHECK(fuel_type IN ('Điện', 'Xăng', 'Dầu', 'Hybrid', 'Xăng Hybrid', 'Plug-in Hybrid')),
          condition TEXT NOT NULL CHECK(condition IN ('new', 'used')),
          year INTEGER NOT NULL,
          mileage INTEGER DEFAULT 0,
          price REAL NOT NULL,
          original_price REAL,
          discount_percent REAL DEFAULT 0,
          badge TEXT,
          thumbnail TEXT NOT NULL,
          video_url TEXT,
          description TEXT,
          transmission TEXT DEFAULT 'Tự động',
          seats INTEGER DEFAULT 5,
          color TEXT DEFAULT 'Trắng',
          stock_quantity INTEGER NOT NULL DEFAULT 5,
          is_featured INTEGER DEFAULT 0 CHECK(is_featured IN (0, 1)),
          view_count INTEGER DEFAULT 0,
          status TEXT DEFAULT 'available' CHECK(status IN ('available', 'out_of_stock', 'discontinued')),
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now'))
        );
        INSERT INTO cars_migrated_m4 (
          id, brand_id, name, slug, model, body_type, fuel_type, condition, year,
          mileage, price, original_price, discount_percent, badge, thumbnail, video_url,
          description, transmission, seats, color, stock_quantity, is_featured, view_count, status,
          created_at, updated_at
        ) SELECT
          id, brand_id, name, slug, COALESCE(model, ''), body_type, fuel_type, condition, year,
          mileage, price, original_price, discount_percent, badge, thumbnail, video_url,
          description, transmission, seats, color, stock_quantity, is_featured, view_count, status,
          created_at, updated_at
        FROM cars;
        DROP TABLE cars;
        ALTER TABLE cars_migrated_m4 RENAME TO cars;
        CREATE INDEX IF NOT EXISTS idx_cars_brand_id ON cars(brand_id);
        CREATE INDEX IF NOT EXISTS idx_cars_price ON cars(price);
        CREATE INDEX IF NOT EXISTS idx_cars_body_fuel ON cars(body_type, fuel_type);
        CREATE INDEX IF NOT EXISTS idx_cars_condition ON cars(condition);
        CREATE INDEX IF NOT EXISTS idx_cars_status ON cars(status);
        PRAGMA foreign_keys = ON;
      `);
    }
  } catch (e) {
    // Ignore if already migrated
  }

  // Safely add Milestone 3 columns to test_drive_bookings if missing in pre-existing sqlite files
  try {
    const bookingCols = db.prepare("PRAGMA table_info(test_drive_bookings)").all();
    if (!bookingCols.some(c => c.name === 'qr_code')) {
      db.exec("ALTER TABLE test_drive_bookings ADD COLUMN qr_code TEXT;");
    }
    if (!bookingCols.some(c => c.name === 'license_image')) {
      db.exec("ALTER TABLE test_drive_bookings ADD COLUMN license_image TEXT;");
    }
    if (!bookingCols.some(c => c.name === 'address')) {
      db.exec("ALTER TABLE test_drive_bookings ADD COLUMN address TEXT;");
    }
  } catch (e) {
    // Ignore if column already exists
  }

  // Safely update orders table constraints if needed (deposit_online, processing, delivering)
  try {
    const orderTable = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='orders'").get();
    if (orderTable && orderTable.sql && (!orderTable.sql.includes('deposit_online') || !orderTable.sql.includes('processing'))) {
      db.exec(`
        PRAGMA foreign_keys = OFF;
        CREATE TABLE IF NOT EXISTS orders_m4_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_code TEXT UNIQUE NOT NULL,
          user_id INTEGER REFERENCES users(id) ON DELETE RESTRICT,
          total_amount REAL NOT NULL,
          deposit_amount REAL NOT NULL DEFAULT 0,
          payment_method TEXT NOT NULL CHECK(payment_method IN ('bank_transfer', 'installment', 'full_cash', 'card', 'vnpay', 'momo', 'deposit_online')),
          payment_status TEXT DEFAULT 'unpaid' CHECK(payment_status IN ('unpaid', 'partially_paid', 'paid', 'refunded')),
          status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'processing', 'delivering', 'shipping', 'completed', 'cancelled')),
          shipping_address TEXT NOT NULL,
          customer_name TEXT NOT NULL,
          customer_phone TEXT NOT NULL,
          customer_email TEXT NOT NULL,
          notes TEXT,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now'))
        );
        INSERT INTO orders_m4_migrated SELECT * FROM orders;
        DROP TABLE orders;
        ALTER TABLE orders_m4_migrated RENAME TO orders;
        CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
        PRAGMA foreign_keys = ON;
      `);
    }
  } catch (e) {
    // Ignore if migration fails or table already up to date
  }

  // Safely add stock_deducted tracking column to orders if missing in pre-existing sqlite files
  try {
    const orderCols = db.prepare("PRAGMA table_info(orders)").all();
    if (!orderCols.some(c => c.name === 'stock_deducted')) {
      db.exec("ALTER TABLE orders ADD COLUMN stock_deducted INTEGER NOT NULL DEFAULT 0 CHECK(stock_deducted IN (0, 1));");
    }
  } catch (e) {
    // Ignore if column already exists
  }

  return db;
}

/**
 * Helper to run a callback inside an ACID transaction
 */
function transaction(db, callback) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = callback();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Close database connection
 */
function closeDatabase() {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch (e) {
      // Ignore if already closed
    }
    dbInstance = null;
  }
}

// Alias closeDb for compatibility
const closeDb = closeDatabase;

module.exports = {
  getDb,
  initDatabase,
  closeDatabase,
  closeDb,
  transaction,
  SCHEMA_DDL
};
