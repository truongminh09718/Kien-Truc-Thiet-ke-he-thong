/**
 * FastCar Mucardi Seed Data Script
 * Seeds Default Admin, Major Brands, Showrooms, 12 Realistic Cars with full Specs across 5 categories,
 * 360 Exterior/Interior Views, Accessories, Sample Bookings, Orders, Invoices, and Reviews.
 */
const { getDb, initDatabase, transaction } = require('../config/database');

const bcrypt = require('bcryptjs');

function hashPassword(pwd) {
  return bcrypt.hashSync(pwd, 10);
}

function seedDatabase(db = getDb()) {
  initDatabase(db);

  return transaction(db, () => {
    console.log('[FastCar Seed] Seeding database...');

    // 0. Clean existing records in reverse foreign key order for idempotency
    db.exec(`
      DELETE FROM invoices;
      DELETE FROM order_items;
      DELETE FROM orders;
      DELETE FROM reviews;
      DELETE FROM test_drive_bookings;
      DELETE FROM chat_messages;
      DELETE FROM chat_sessions;
      DELETE FROM car_360_views;
      DELETE FROM car_specifications;
      DELETE FROM accessories;
      DELETE FROM cars;
      DELETE FROM showrooms;
      DELETE FROM brands;
      DELETE FROM otp_codes;
      DELETE FROM users;
    `);

    // 1. Seed Users (Default Admin, Staff, Customer)
    const adminHash = hashPassword('Admin@123456');
    const staffHash = hashPassword('Staff@123456');
    const custHash = hashPassword('Customer@123');

    const insertUser = db.prepare(`
      INSERT OR REPLACE INTO users (id, email, phone, password_hash, full_name, role, two_factor_secret, two_factor_enabled, biometric_public_key)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertUser.run(1, 'admin@fastcar.vn', '0901234567', adminHash, 'FastCar Administrator', 'admin', 'FASTCAR2FASECRET', 1, 'MOCK_BIO_ADMIN_KEY');
    insertUser.run(2, 'sales@fastcar.vn', '0912345678', staffHash, 'Trần Thị Mai (Tư vấn viên)', 'staff', 'FASTCARSALES2FA', 1, null);
    insertUser.run(3, 'customer@gmail.com', '0987654321', custHash, 'Nguyễn Văn An', 'customer', null, 0, 'MOCK_BIO_CUSTOMER_KEY');

    // 2. Seed Brands (9 major brands)
    const brands = [
      { id: 1, name: 'VinFast', slug: 'vinfast', country: 'Việt Nam', logo_url: 'https://upload.wikimedia.org/wikipedia/commons/4/42/VinFast_logo.svg', description: 'Thương hiệu ô tô điện thông minh Việt Nam vươn tầm toàn cầu' },
      { id: 2, name: 'Mercedes-Benz', slug: 'mercedes-benz', country: 'Đức', logo_url: 'https://upload.wikimedia.org/wikipedia/commons/9/90/Mercedes-Logo.svg', description: 'Đỉnh cao sang trọng và công nghệ tiên phong từ Đức' },
      { id: 3, name: 'BMW', slug: 'bmw', country: 'Đức', logo_url: 'https://upload.wikimedia.org/wikipedia/commons/4/44/BMW.svg', description: 'Cảm giác lái thể thao và hiệu năng vận hành vượt trội' },
      { id: 4, name: 'Porsche', slug: 'porsche', country: 'Đức', logo_url: 'https://upload.wikimedia.org/wikipedia/en/8/8c/Porsche_logo.svg', description: 'Huyền thoại xe thể thao và siêu xe sang trọng nước Đức' },
      { id: 5, name: 'Audi', slug: 'audi', country: 'Đức', logo_url: 'https://upload.wikimedia.org/wikipedia/commons/9/92/Audi-Logo_2016.svg', description: 'Tiên phong công nghệ ánh sáng và hệ dẫn động Quattro trứ danh' },
      { id: 6, name: 'Lexus', slug: 'lexus', country: 'Nhật Bản', logo_url: 'https://upload.wikimedia.org/wikipedia/commons/d/d1/Lexus_division_emblem.svg', description: 'Tinh hoa xe sang Nhật Bản với độ bền bỉ và tĩnh lặng tuyệt đối' },
      { id: 7, name: 'Toyota', slug: 'toyota', country: 'Nhật Bản', logo_url: 'https://upload.wikimedia.org/wikipedia/commons/e/ee/Toyota_logo_%282020%29.svg', description: 'Tập đoàn ô tô hàng đầu thế giới với công nghệ Hybrid xanh' },
      { id: 8, name: 'Hyundai', slug: 'hyundai', country: 'Hàn Quốc', logo_url: 'https://upload.wikimedia.org/wikipedia/commons/4/44/Hyundai_Motor_Company_logo.svg', description: 'Thiết kế tương lai Parametric và gói an toàn SmartSense đỉnh cao' },
      { id: 9, name: 'Mazda', slug: 'mazda', country: 'Nhật Bản', logo_url: 'https://upload.wikimedia.org/wikipedia/commons/a/af/Mazda_logo_2018.svg', description: 'Nghệ thuật thiết kế KODO và cảm giác lái Jinba Ittai phấn khích' }
    ];
    const insertBrand = db.prepare(`INSERT OR REPLACE INTO brands (id, name, slug, country, logo_url, description) VALUES (?, ?, ?, ?, ?, ?)`);
    brands.forEach(b => insertBrand.run(b.id, b.name, b.slug, b.country, b.logo_url, b.description));

    // 3. Seed Showrooms (Hanoi, Da Nang, HCMC)
    const showrooms = [
      { id: 1, name: 'FastCar Mucardi Hà Nội', city: 'Hà Nội', address: 'Tầng 1, Mucardi Tower, Phạm Hùng, Q. Nam Từ Liêm, Hà Nội', phone: '024.3999.8888', email: 'hanoi@fastcar.vn', lat: 21.0168, lng: 105.7838 },
      { id: 2, name: 'FastCar Mucardi Đà Nẵng', city: 'Đà Nẵng', address: 'Số 368 Đường 2 Tháng 9, P. Hòa Cường Bắc, Q. Hải Châu, Đà Nẵng', phone: '0236.3888.999', email: 'danang@fastcar.vn', lat: 16.0471, lng: 108.2223 },
      { id: 3, name: 'FastCar Mucardi TP. Hồ Chí Minh', city: 'TP. Hồ Chí Minh', address: 'Số 180 Nguyễn Văn Trỗi, Phường 8, Q. Phú Nhuận, TP. Hồ Chí Minh', phone: '028.3888.6666', email: 'hcmc@fastcar.vn', lat: 10.7981, lng: 106.6749 }
    ];
    const insertShowroom = db.prepare(`INSERT OR REPLACE INTO showrooms (id, name, city, address, phone, email, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    showrooms.forEach(s => insertShowroom.run(s.id, s.name, s.city, s.address, s.phone, s.email, s.lat, s.lng));

    // 4. Seed Cars (12 realistic cars with full specs across 5 categories)
    const carsData = [
      {
        id: 1,
        brand_id: 1, // VinFast
        name: 'VinFast VF 8 Plus 2026',
        slug: 'vinfast-vf-8-plus-2026',
        body_type: 'SUV',
        fuel_type: 'Điện',
        condition: 'new',
        year: 2026,
        mileage: 0,
        price: 1250000000,
        original_price: 1300000000,
        discount_percent: 3.8,
        badge: 'Mới 2026',
        thumbnail: 'https://ch.canadianautoreview.ca/wp-content/uploads/2024/10/vinfast-vf8-plus-fs1-1024x768.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_vf8',
        description: 'Mẫu SUV điện cỡ D cao cấp của VinFast mang thiết kế Pininfarina trứ danh cùng hệ thống hỗ trợ lái thông minh ADAS cấp độ cao.',
        transmission: 'Tự động trực tiếp',
        seats: 5,
        color: 'Xanh Navy',
        stock_quantity: 100,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '402 HP (300 kW)', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '620 Nm', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Hệ dẫn động', spec_value: 'Hai cầu toàn thời gian (AWD)', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Quãng đường 1 lần sạc', spec_value: '471 km (WLTP)', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '5.5 giây', is_highlight: 1 },
          { category: 'Kích thước & Trọng lượng', spec_name: 'Kích thước DxRxC', spec_value: '4.750 x 1.934 x 1.667 mm', is_highlight: 0 },
          { category: 'Kích thước & Trọng lượng', spec_name: 'Chiều dài cơ sở', spec_value: '2.950 mm', is_highlight: 0 },
          { category: 'Kích thước & Trọng lượng', spec_name: 'Khoảng sáng gầm', spec_value: '175 mm', is_highlight: 0 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Màn hình cảm ứng', spec_value: '15.6 inch sắc nét', is_highlight: 0 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Hệ thống âm thanh', spec_value: '10 loa cao cấp', is_highlight: 0 },
          { category: 'An toàn & An ninh', spec_name: 'Túi khí', spec_value: '11 túi khí', is_highlight: 1 },
          { category: 'Công nghệ hỗ trợ lái', spec_name: 'Gói hỗ trợ ADAS', spec_value: 'Hỗ trợ ùn tắc, Tự động chuyển làn, Đỗ xe tự động', is_highlight: 1 }
        ]
      },
      {
        id: 2,
        brand_id: 2, // Mercedes-Benz
        name: 'Mercedes-Benz EQE SUV 500 4MATIC',
        slug: 'mercedes-benz-eqe-suv-500-4matic',
        body_type: 'SUV',
        fuel_type: 'Điện',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 3999000000,
        original_price: 4100000000,
        discount_percent: 2.5,
        badge: 'SUV điện siêu sang',
        thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/7/77/The_frontview_of_Mercedes-Benz_EQS_450_4MATIC_SUV_%28X296%29.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_eqe',
        description: 'Đỉnh cao phong cách công nghệ điện với thiết kế khí động học Purpose Design cùng khoang lái Hyperscreen liền mạch.',
        transmission: 'Tự động 1 cấp',
        seats: 5,
        color: 'Bạc Kim Loại',
        stock_quantity: 6,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '408 HP', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '858 Nm', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Hệ dẫn động', spec_value: '4MATIC 4 bánh chủ động', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Quãng đường 1 lần sạc', spec_value: '550 km', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Màn hình táp-lô', spec_value: 'MBUX Hyperscreen 56 inch', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Hệ thống âm thanh', spec_value: 'Burmester 3D Surround 15 loa Dolby Atmos', is_highlight: 1 },
          { category: 'An toàn & An ninh', spec_name: 'Gói an toàn', spec_value: 'Driving Assistance Package Plus', is_highlight: 1 }
        ]
      },
      {
        id: 3,
        brand_id: 4, // Porsche
        name: 'Porsche Taycan 4S',
        slug: 'porsche-taycan-4s',
        body_type: 'Coupe',
        fuel_type: 'Điện',
        condition: 'used',
        year: 2023,
        mileage: 12000,
        price: 4760000000,
        original_price: 5200000000,
        discount_percent: 8.4,
        badge: 'Đã qua sử dụng chính hãng',
        thumbnail: 'https://hips.hearstapps.com/hmg-prod/images/2025-porsche-taycan-107-660b0444143ff.jpg?crop=1xw%3A1xh%3Bcenter',
        video_url: 'https://www.youtube.com/watch?v=mock_taycan',
        description: 'Kiệt tác thể thao thuần điện của Porsche kết hợp kiến trúc điện áp 800V siêu nhanh và cảm giác lái đường đua bất bại.',
        transmission: 'Tự động 2 cấp trục sau',
        seats: 4,
        color: 'Trắng Carrara White',
        stock_quantity: 2,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất Overboost', spec_value: '530 HP', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '4.0 giây', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Kiến trúc điện', spec_value: '800 Volt siêu nạp', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Âm thanh', spec_value: 'Bose Surround Sound System 14 loa', is_highlight: 0 }
        ]
      },
      {
        id: 4,
        brand_id: 3, // BMW
        name: 'BMW 735i M Sport',
        slug: 'bmw-735i-m-sport',
        body_type: 'Sedan',
        fuel_type: 'Xăng',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 5199000000,
        original_price: 5399000000,
        discount_percent: 3.7,
        badge: 'Flagship Sedan',
        thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/f/f0/BMW_G70_740i_M_Sport_1X7A6856.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_bmw7',
        description: 'Biểu tượng đẳng cấp lãnh đạo với lưới tản nhiệt Iconic Glow phát sáng rực rỡ và màn hình BMW Theatre Screen 31.3 inch.',
        transmission: 'Tự động 8 cấp Steptronic Sport',
        seats: 5,
        color: 'Đen Sapphire',
        stock_quantity: 4,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: '3.0L TwinPower Turbo I6 + Mild Hybrid 48V', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất', spec_value: '286 HP', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Màn hình rạp hát sau', spec_value: 'BMW Theatre Screen 31.3 inch 8K', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Hệ thống âm thanh', spec_value: 'Bowers & Wilkins Diamond 36 loa', is_highlight: 1 }
        ]
      },
      {
        id: 5,
        brand_id: 7, // Toyota
        name: 'Toyota Camry 2.5 HEV',
        slug: 'toyota-camry-2-5-hev',
        body_type: 'Sedan',
        fuel_type: 'Hybrid',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 1460000000,
        original_price: 1490000000,
        discount_percent: 2.0,
        badge: 'Hybrid tiết kiệm',
        thumbnail: 'https://www.toyotauniversidad.mx/static/agency-go-virtual/Toyota/Camry_Hybrid/2025/Exterior/13.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_camry',
        description: 'Mẫu sedan hạng D bán chạy nhất phân khúc sở hữu động cơ Hybrid thế hệ thứ 5 siêu êm ái và gói an toàn TSS 3.0.',
        transmission: 'Vô cấp điện tử e-CVT',
        seats: 5,
        color: 'Trắng Ngọc Trai',
        stock_quantity: 15,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ kết hợp', spec_value: '2.5L Xăng + Mô tơ điện', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Tổng công suất', spec_value: '211 HP', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Mức tiêu hao nhiên liệu', spec_value: '4.4 L/100km', is_highlight: 1 },
          { category: 'An toàn & An ninh', spec_name: 'Gói an toàn chủ động', spec_value: 'Toyota Safety Sense (TSS 3.0)', is_highlight: 1 }
        ]
      },
      {
        id: 6,
        brand_id: 8, // Hyundai
        name: 'Hyundai Tucson 1.6 Turbo HTRAC',
        slug: 'hyundai-tucson-1-6-turbo-htrac',
        body_type: 'SUV',
        fuel_type: 'Xăng',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 959000000,
        original_price: 1009000000,
        discount_percent: 5.0,
        badge: 'Ưu đãi 50 triệu',
        thumbnail: 'https://carpassion.vn/wp-content/uploads/2024/04/2025-Hyundai-Tucson-3.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_tucson',
        description: 'Thiết kế Parametric Jewel sắc nét, không gian nội thất rộng rãi hàng đầu phân khúc C-SUV cùng dẫn động 4 bánh HTRAC thông minh.',
        transmission: 'Ly hợp kép 7 cấp (7-DCT)',
        seats: 5,
        color: 'Đỏ Đô',
        stock_quantity: 10,
        is_featured: 0,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: 'SmartStream 1.6 T-GDi Turbo', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất', spec_value: '180 HP', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Dẫn động', spec_value: '4 bánh toàn thời gian HTRAC', is_highlight: 1 }
        ]
      },
      {
        id: 7,
        brand_id: 9, // Mazda
        name: 'Mazda CX-5 2.5 Signature AWD',
        slug: 'mazda-cx-5-2-5-signature-awd',
        body_type: 'SUV',
        fuel_type: 'Xăng',
        condition: 'used',
        year: 2022,
        mileage: 28000,
        price: 899000000,
        original_price: 979000000,
        discount_percent: 8.2,
        badge: 'Xe lướt chất lượng',
        thumbnail: 'https://images.unsplash.com/photo-1542282088-72c9c27ed0cd?w=800',
        video_url: 'https://www.youtube.com/watch?v=mock_cx5',
        description: 'Mẫu C-SUV thiết kế KODO sang trọng, đã qua thẩm định 176 hạng mục chính hãng FastCar Mucardi.',
        transmission: 'Tự động 6 cấp SkyActiv-Drive',
        seats: 5,
        color: 'Đỏ Pha Lê Soul Red',
        stock_quantity: 3,
        is_featured: 0,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: 'SkyActiv-G 2.5L', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất', spec_value: '188 HP', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Âm thanh', spec_value: '10 loa Bose vòm', is_highlight: 1 }
        ]
      },
      {
        id: 8,
        brand_id: 5, // Audi
        name: 'Audi e-tron GT Quattro',
        slug: 'audi-e-tron-gt-quattro',
        body_type: 'Coupe',
        fuel_type: 'Điện',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 5200000000,
        original_price: 5350000000,
        discount_percent: 2.8,
        badge: 'Grand Tourer thuần điện',
        thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/d/d3/Audi_e-tron_GT_IAA_2021_1X7A0260.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_etrongt',
        description: 'Tuyệt tác Grand Tourer chạy điện hiệu năng cao với hệ dẫn động Quattro điện tử phản hồi mili-giây và đèn Matrix LED laser.',
        transmission: 'Tự động 2 cấp',
        seats: 5,
        color: 'Xám Daytona',
        stock_quantity: 2,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất cực đại', spec_value: '476 HP (Boost 530 HP)', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '4.1 giây', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Âm thanh', spec_value: 'Bang & Olufsen 3D 16 loa 710W', is_highlight: 1 }
        ]
      },
      {
        id: 9,
        brand_id: 6, // Lexus
        name: 'Lexus RX 350 Luxury',
        slug: 'lexus-rx-350-luxury',
        body_type: 'SUV',
        fuel_type: 'Xăng',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 4330000000,
        original_price: 4400000000,
        discount_percent: 1.6,
        badge: 'Xe sang Nhật Bản',
        thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/2023_Lexus_RX_350_AWD_in_Iridium%2C_Front_Left%2C_08-05-2023.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_rx350',
        description: 'Mẫu SUV hạng sang biểu tượng của sự tĩnh lặng và tinh tế Takumi từ xứ sở mặt trời mọc.',
        transmission: 'Tự động 8 cấp Direct-Shift',
        seats: 5,
        color: 'Vàng Cát Sonic Titanium',
        stock_quantity: 5,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: '2.4L Turbo Tăng áp', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất', spec_value: '275 HP', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Âm thanh', spec_value: 'Mark Levinson 21 loa vòm', is_highlight: 1 }
        ]
      },
      {
        id: 10,
        brand_id: 2, // Mercedes-Benz
        name: 'Mercedes-Benz S 450 4MATIC Luxury',
        slug: 'mercedes-benz-s-450-4matic-luxury',
        body_type: 'Sedan',
        fuel_type: 'Hybrid',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 5559000000,
        original_price: 5699000000,
        discount_percent: 2.5,
        badge: 'Chủ tịch đẳng cấp',
        thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/8/82/Mercedes-Benz_W223_IMG_6663.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_s450',
        description: 'Tuyệt tác sedan hạng sang hàng đầu thế giới với hệ thống đèn pha kỹ thuật số Digital Light và khoang thương gia phía sau.',
        transmission: 'Tự động 9 cấp 9G-TRONIC',
        seats: 5,
        color: 'Đen Obsidian',
        stock_quantity: 4,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: '3.0L I6 + EQ Boost Mild Hybrid', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất', spec_value: '367 HP', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Ghế thương gia', spec_value: 'Massage đá nóng, đệm bắp chân', is_highlight: 1 }
        ]
      },
      {
        id: 11,
        brand_id: 7, // Toyota
        name: 'Toyota Alphard 2.5 HEV Executive Lounge',
        slug: 'toyota-alphard-2-5-hev-executive-lounge',
        body_type: 'MPV',
        fuel_type: 'Hybrid',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 4475000000,
        original_price: 4500000000,
        discount_percent: 0.6,
        badge: 'Chuyên cơ mặt đất MPV',
        thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/7/74/Toyota_Alphard_Executive_Lounge_%28AH40%29_IMG_8604.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_alphard',
        description: 'Mẫu MPV siêu sang chuyên cơ mặt đất với khoang hành khách thương gia độc lập tích hợp điều khiển cảm ứng không dây.',
        transmission: 'Vô cấp e-CVT',
        seats: 7,
        color: 'Trắng Ngọc Trai',
        stock_quantity: 3,
        is_featured: 0,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Hệ truyền động', spec_value: 'Hybrid 2.5L Xăng + 2 Mô-tơ điện E-Four', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất kết hợp', spec_value: '250 HP', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Ghế VIP hàng 2', spec_value: 'Ottoman chỉnh điện đa hướng kèm sưởi/thông gió', is_highlight: 1 }
        ]
      },
      {
        id: 12,
        brand_id: 3, // BMW
        name: 'BMW X5 xDrive40i xLine',
        slug: 'bmw-x5-xdrive40i-xline',
        body_type: 'SUV',
        fuel_type: 'Xăng',
        condition: 'used',
        year: 2022,
        mileage: 35000,
        price: 3450000000,
        original_price: 3899000000,
        discount_percent: 11.5,
        badge: 'Xe lướt tuyển chọn',
        thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/6/69/2019_BMW_X5_xDrive30d_M_Sport_3.0_Front.jpg',
        video_url: 'https://www.youtube.com/watch?v=mock_x5',
        description: 'Mẫu SAV thể thao đa dụng hàng đầu của BMW với khả năng off-road linh hoạt và khoang lái công nghệ Live Cockpit Professional.',
        transmission: 'Tự động 8 cấp Steptronic',
        seats: 7,
        color: 'Xanh Phytonic',
        stock_quantity: 2,
        is_featured: 0,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: 'B58 3.0L I6 TwinPower Turbo', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất', spec_value: '340 HP', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Cần số', spec_value: 'Pha lê CraftedClarity Swarovski', is_highlight: 1 }
        ]
      },
      {
        id: 13,
        brand_id: 1, // VinFast
        name: 'VinFast VF 9 Plus 2026 (6 Chỗ Captain)',
        slug: 'vinfast-vf-9-plus-2026',
        body_type: 'SUV',
        fuel_type: 'Điện',
        condition: 'new',
        year: 2026,
        mileage: 0,
        price: 1970000000,
        original_price: 2100000000,
        discount_percent: 6.2,
        badge: 'Full-Size SUV Điện',
        thumbnail: 'https://images.unsplash.com/photo-1617788138017-80ad40651399?w=900&auto=format&fit=crop&q=80',
        video_url: 'https://www.youtube.com/watch?v=mock_vf9',
        description: 'Mẫu SUV điện hạng E cỡ lớn đầu bảng của VinFast với hàng ghế cơ trưởng thương gia tích hợp massage, thông gió và trần kính toàn cảnh.',
        transmission: 'Tự động 2 mô-tơ AWD',
        seats: 7,
        color: 'Xanh VinFast Deep Ocean',
        stock_quantity: 14,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '402 HP (300 kW)', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '620 Nm', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Quãng đường 1 lần sạc', spec_value: '626 km (WLTP)', is_highlight: 1 },
          { category: 'Kích thước & Trọng lượng', spec_name: 'Kích thước DxRxC', spec_value: '5.118 x 2.254 x 1.696 mm', is_highlight: 0 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Ghế thương gia', spec_value: 'Ghế Captain chỉnh điện 8 hướng + Massage', is_highlight: 1 },
          { category: 'An toàn & An ninh', spec_name: 'Túi khí', spec_value: '11 túi khí tiêu chuẩn ASEAN NCAP 5 sao', is_highlight: 1 }
        ]
      },
      {
        id: 14,
        brand_id: 2, // Mercedes-Benz
        name: 'Mercedes-Benz GLC 300 4MATIC 2026',
        slug: 'mercedes-benz-glc-300-4matic-2026',
        body_type: 'SUV',
        fuel_type: 'Hybrid',
        condition: 'new',
        year: 2026,
        mileage: 0,
        price: 2799000000,
        original_price: 2899000000,
        discount_percent: 3.4,
        badge: 'SUV Hạng Sang Bán Chạy #1',
        thumbnail: 'https://images.unsplash.com/photo-1618843479313-40f8afb4b4d8?w=900&auto=format&fit=crop&q=80',
        video_url: 'https://www.youtube.com/watch?v=mock_glc300',
        description: 'Ông vua doanh số SUV hạng sang tại Việt Nam với gói ngoại thất AMG Line thể thao, đèn Digital Light và động cơ Mild-Hybrid 48V.',
        transmission: 'Tự động 9 cấp 9G-TRONIC',
        seats: 5,
        color: 'Trắng Polar',
        stock_quantity: 9,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '258 HP + 23 HP EQ Boost', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '400 Nm', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '6.2 giây', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Âm thanh', spec_value: 'Burmester 3D 15 loa 710W', is_highlight: 1 },
          { category: 'An toàn & An ninh', spec_name: 'Camera', spec_value: 'Camera 360° tính năng Nắp ca-pô trong suốt', is_highlight: 1 }
        ]
      },
      {
        id: 15,
        brand_id: 1, // VinFast
        name: 'VinFast VF 7 Plus Hoả Long Độc Bản',
        slug: 'vinfast-vf-7-plus-2026',
        body_type: 'SUV',
        fuel_type: 'Điện',
        condition: 'new',
        year: 2026,
        mileage: 0,
        price: 999000000,
        original_price: 1099000000,
        discount_percent: 9.1,
        badge: 'Phiên bản Giới Hạn',
        thumbnail: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=900&auto=format&fit=crop&q=80',
        video_url: 'https://www.youtube.com/watch?v=mock_vf7',
        description: 'Thiết kế vũ trụ phi đối xứng Torino Design đầy cuốn hút với sức mạnh 349 mã lực dẫn đầu phân khúc C-SUV tại Việt Nam.',
        transmission: 'Tự động AWD 2 mô-tơ',
        seats: 5,
        color: 'Đen Phối Vàng Gold',
        stock_quantity: 11,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '349 HP', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '500 Nm', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '5.8 giây', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Quãng đường 1 lần sạc', spec_value: '431 km (WLTP)', is_highlight: 1 }
        ]
      },
      {
        id: 16,
        brand_id: 4, // Porsche
        name: 'Porsche Cayenne Coupe S 2025',
        slug: 'porsche-cayenne-coupe-s-2025',
        body_type: 'Coupe',
        fuel_type: 'Xăng',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 6850000000,
        original_price: 7100000000,
        discount_percent: 3.5,
        badge: 'Siêu SUV Thể Thao',
        thumbnail: 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?w=900&auto=format&fit=crop&q=80',
        video_url: 'https://www.youtube.com/watch?v=mock_cayenne',
        description: 'Sự kết hợp hoàn mỹ giữa DNA siêu xe thể thao 911 và sự bề thế của dòng SUV hạng sang đầu bảng từ Stuttgart.',
        transmission: 'Tự động 8 cấp Tiptronic S',
        seats: 5,
        color: 'Xám Crayon',
        stock_quantity: 3,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: 'V8 4.0L Twin-Turbo', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '474 HP', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '4.7 giây (Gói Sport Chrono)', is_highlight: 1 }
        ]
      },
      {
        id: 17,
        brand_id: 6, // Lexus
        name: 'Lexus LM 500h 4 Chỗ Royal Lounge',
        slug: 'lexus-lm-500h-royal-lounge',
        body_type: 'MPV',
        fuel_type: 'Hybrid',
        condition: 'new',
        year: 2025,
        mileage: 0,
        price: 8710000000,
        original_price: 8950000000,
        discount_percent: 2.7,
        badge: 'Cung Điện Di Động',
        thumbnail: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=900&auto=format&fit=crop&q=80',
        video_url: 'https://www.youtube.com/watch?v=mock_lm500h',
        description: 'Đỉnh cao MPV siêu sang dành cho giới thượng lưu với vách ngăn riêng tư, màn hình 48 inch siêu rộng và hệ thống sưởi hồng ngoại.',
        transmission: 'Tự động 6 cấp Direct4',
        seats: 4,
        color: 'Đen Ánh Kim',
        stock_quantity: 2,
        is_featured: 1,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '366 HP (2.4L Turbo Hybrid)', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Màn hình giải trí VIP', spec_value: 'Màn hình Ultrawide 48 inch + Tủ lạnh rượu', is_highlight: 1 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Hệ thống âm thanh', spec_value: 'Mark Levinson Reference 3D 23 loa', is_highlight: 1 }
        ]
      },
      {
        id: 18,
        brand_id: 5, // Audi
        name: 'Audi Q8 55 TFSI S-Line Quattro',
        slug: 'audi-q8-55-tfsi-s-line-quattro',
        body_type: 'SUV',
        fuel_type: 'Xăng',
        condition: 'used',
        year: 2023,
        mileage: 16500,
        price: 3680000000,
        original_price: 4250000000,
        discount_percent: 13.4,
        badge: 'Xe Lướt Bảo Hành Hãng',
        thumbnail: 'https://images.unsplash.com/photo-1606664515524-ed2f786a0bd6?w=900&auto=format&fit=crop&q=80',
        video_url: 'https://www.youtube.com/watch?v=mock_audiq8',
        description: 'SUV Coupe hạng sang cỡ lớn mang ngôn ngữ thiết kế Singleframe bát giác mạnh mẽ, cửa kính không viền thể thao và hệ dẫn động Quattro.',
        transmission: 'Tự động 8 cấp Tiptronic',
        seats: 5,
        color: 'Cam Dragon',
        stock_quantity: 3,
        is_featured: 0,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: 'V6 3.0L TFSI + Mild Hybrid 48V', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '340 HP', is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '500 Nm', is_highlight: 1 }
        ]
      }
    ];

    // Add 27 additional real models (IDs 19..45) -> Total 45 cars = 5 full pages x 9 cars/page
    const extra27Cars = [
      // VinFast (brand_id: 1)
      { id: 19, brand_id: 1, name: 'VinFast VF 7 Plus 2026', slug: 'vinfast-vf-7-plus-2026', body_type: 'SUV', fuel_type: 'Điện', condition: 'new', year: 2026, mileage: 0, price: 999000000, original_price: 1050000000, discount_percent: 4.9, badge: 'SUV Điện Thể Thao', transmission: 'Tự động trực tiếp', seats: 5, color: 'Đỏ Pha Lê', stock_quantity: 28, is_featured: 1, power: '349 HP', torque: '500 Nm', desc: 'SUV điện cỡ C thiết kế tương lai bởi Torino Design, tăng tốc mạnh mẽ hai cầu AWD.' },
      { id: 20, brand_id: 1, name: 'VinFast VF 6 Plus 2026', slug: 'vinfast-vf-6-plus-2026', body_type: 'SUV', fuel_type: 'Điện', condition: 'new', year: 2026, mileage: 0, price: 765000000, original_price: 795000000, discount_percent: 3.8, badge: 'SUV Đô Thị', transmission: 'Tự động trực tiếp', seats: 5, color: 'Xanh Navy', stock_quantity: 35, is_featured: 0, power: '201 HP', torque: '310 Nm', desc: 'SUV điện đô thị cỡ B nhỏ gọn, linh hoạt cùng gói công nghệ hỗ trợ lái thông minh.' },
      { id: 21, brand_id: 1, name: 'VinFast VF 5 Plus 2026', slug: 'vinfast-vf-5-plus-2026', body_type: 'SUV', fuel_type: 'Điện', condition: 'new', year: 2026, mileage: 0, price: 540000000, original_price: 558000000, discount_percent: 3.2, badge: 'Bán Chạy Số 1', transmission: 'Tự động trực tiếp', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 50, is_featured: 0, power: '134 HP', torque: '135 Nm', desc: 'Mẫu xe điện quốc dân chi phí vận hành tiết kiệm nhất phân khúc A-SUV tại Việt Nam.' },
      // Mercedes-Benz (brand_id: 2)
      { id: 22, brand_id: 2, name: 'Mercedes-Benz GLC 300 4MATIC 2025', slug: 'mercedes-benz-glc-300-4matic-2025', body_type: 'SUV', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 2799000000, original_price: 2890000000, discount_percent: 3.1, badge: 'SUV Hạng Sang #1', transmission: 'Tự động 9 cấp 9G-TRONIC', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 14, is_featured: 1, power: '258 HP', torque: '400 Nm', desc: 'Thế hệ X254 mới với động cơ Mild-Hybrid EQ Boost, đèn Digital Light và âm thanh Burmester 3D.' },
      { id: 23, brand_id: 2, name: 'Mercedes-Benz C 300 AMG 2025', slug: 'mercedes-benz-c-300-amg-2025', body_type: 'Sedan', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 2099000000, original_price: 2199000000, discount_percent: 4.5, badge: 'Thể Thao AMG', transmission: 'Tự động 9 cấp 9G-TRONIC', seats: 5, color: 'Đen Huyền Bí', stock_quantity: 11, is_featured: 0, power: '258 HP', torque: '400 Nm', desc: 'Tiểu S-Class mang gói ngoại thất AMG Line thể thao, màn hình trung tâm MBUX 11.9 inch.' },
      { id: 24, brand_id: 2, name: 'Mercedes-Benz E 300 AMG 2025', slug: 'mercedes-benz-e-300-amg-2025', body_type: 'Sedan', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 2950000000, original_price: 3120000000, discount_percent: 5.4, badge: 'Doanh Nhân', transmission: 'Tự động 9 cấp 9G-TRONIC', seats: 5, color: 'Bạc Kim Loại', stock_quantity: 9, is_featured: 0, power: '258 HP', torque: '370 Nm', desc: 'Chuẩn mực sedan doanh nhân hạng trung với khoang nội thất sang trọng và cách âm tuyệt đỉnh.' },
      { id: 25, brand_id: 2, name: 'Mercedes-Benz GLE 450 4MATIC', slug: 'mercedes-benz-gle-450-4matic', body_type: 'SUV', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 4669000000, original_price: 4799000000, discount_percent: 2.7, badge: 'SUV 7 Chỗ Sang Trọng', transmission: 'Tự động 9 cấp 9G-TRONIC', seats: 7, color: 'Xanh Navy', stock_quantity: 6, is_featured: 0, power: '381 HP', torque: '500 Nm', desc: 'SUV 7 chỗ cao cấp trang bị động cơ I6 3.0L Mild-Hybrid êm ái cùng hệ thống treo khí nén AIRMATIC.' },
      // BMW (brand_id: 3)
      { id: 26, brand_id: 3, name: 'BMW 330i M Sport LCI 2025', slug: 'bmw-330i-m-sport-lci-2025', body_type: 'Sedan', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 1899000000, original_price: 1999000000, discount_percent: 5.0, badge: 'Cảm Giác Lái Đỉnh', transmission: 'Tự động 8 cấp Steptronic', seats: 5, color: 'Xanh Navy', stock_quantity: 12, is_featured: 1, power: '258 HP', torque: '400 Nm', desc: 'Sedan thể thao biểu tượng với màn hình cong BMW Curved Display và hệ thống treo thích ứng M.' },
      { id: 27, brand_id: 3, name: 'BMW X3 xDrive30i M Sport', slug: 'bmw-x3-xdrive30i-m-sport', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 2439000000, original_price: 2549000000, discount_percent: 4.3, badge: 'SUV Thể Thao', transmission: 'Tự động 8 cấp Steptronic', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 10, is_featured: 0, power: '245 HP', torque: '350 Nm', desc: 'Mẫu SUV gầm cao đa dụng dẫn động 4 bánh xDrive với khả năng vào cua chính xác đặc trưng BMW.' },
      { id: 28, brand_id: 3, name: 'BMW 530i M Sport 2025', slug: 'bmw-530i-m-sport-2025', body_type: 'Sedan', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 2759000000, original_price: 2899000000, discount_percent: 4.8, badge: 'Sedan Hạng E', transmission: 'Tự động 8 cấp Steptronic', seats: 5, color: 'Đen Huyền Bí', stock_quantity: 8, is_featured: 0, power: '252 HP', torque: '350 Nm', desc: 'Sự cân bằng hoàn hảo giữa sự lịch lãm doanh nhân và phấn khích sau vô lăng.' },
      { id: 29, brand_id: 3, name: 'BMW i4 eDrive40 Gran Coupe', slug: 'bmw-i4-edrive40-gran-coupe', body_type: 'Coupe', fuel_type: 'Điện', condition: 'new', year: 2025, mileage: 0, price: 3759000000, original_price: 3899000000, discount_percent: 3.6, badge: 'Coupe Điện', transmission: 'Tự động trực tiếp', seats: 5, color: 'Bạc Kim Loại', stock_quantity: 5, is_featured: 0, power: '340 HP', torque: '430 Nm', desc: 'Gran Coupe thuần điện với tầm hoạt động lên đến 590 km WLTP và âm thanh BMW IconicSounds.' },
      // Porsche (brand_id: 4)
      { id: 30, brand_id: 4, name: 'Porsche Cayenne 2025', slug: 'porsche-cayenne-2025', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 5560000000, original_price: 5750000000, discount_percent: 3.3, badge: 'Siêu SUV Đức', transmission: 'Tự động 8 cấp Tiptronic S', seats: 5, color: 'Đen Huyền Bí', stock_quantity: 5, is_featured: 1, power: '353 HP', torque: '500 Nm', desc: 'Mẫu SUV hiệu suất cao danh tiếng với đèn pha HD-Matrix LED và khoang lái Porsche Driver Experience.' },
      { id: 31, brand_id: 4, name: 'Porsche Macan Electric 2025', slug: 'porsche-macan-electric-2025', body_type: 'SUV', fuel_type: 'Điện', condition: 'new', year: 2025, mileage: 0, price: 3480000000, original_price: 3620000000, discount_percent: 3.9, badge: 'SUV Điện Porsche', transmission: 'Tự động trực tiếp', seats: 5, color: 'Xanh Navy', stock_quantity: 6, is_featured: 0, power: '408 HP', torque: '650 Nm', desc: 'Macan thế hệ thuần điện mới nhất trên nền tảng PPE 800V sạc siêu nhanh từ 10-80% chỉ trong 21 phút.' },
      { id: 32, brand_id: 4, name: 'Porsche 911 Carrera 2025', slug: 'porsche-911-carrera-2025', body_type: 'Coupe', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 8870000000, original_price: 9100000000, discount_percent: 2.5, badge: 'Huyền Thoại 911', transmission: 'Ly hợp kép 8 cấp PDK', seats: 4, color: 'Đỏ Pha Lê', stock_quantity: 2, is_featured: 1, power: '394 HP', torque: '450 Nm', desc: 'Biểu tượng xe thể thao bất hủ với động cơ Boxer 6 xi-lanh tăng áp kép đặt sau huyền thoại.' },
      { id: 33, brand_id: 4, name: 'Porsche Panamera 2025', slug: 'porsche-panamera-2025', body_type: 'Sedan', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 6420000000, original_price: 6600000000, discount_percent: 2.7, badge: 'Sedan Thể Thao', transmission: 'Ly hợp kép 8 cấp PDK', seats: 4, color: 'Bạc Kim Loại', stock_quantity: 3, is_featured: 0, power: '353 HP', torque: '500 Nm', desc: 'Sedan hạng sang mang DNA đường đua kết hợp hệ thống treo chủ động Porsche Active Ride.' },
      // Audi (brand_id: 5)
      { id: 34, brand_id: 5, name: 'Audi Q5 45 TFSI Quattro S-Line', slug: 'audi-q5-45-tfsi-quattro', body_type: 'SUV', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 2490000000, original_price: 2590000000, discount_percent: 3.9, badge: 'Quattro 4x4', transmission: 'Ly hợp kép 7 cấp S tronic', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 9, is_featured: 0, power: '249 HP', torque: '370 Nm', desc: 'SUV hạng sang cân bằng hoàn hảo với hệ dẫn động Quattro Ultra thông minh và đèn Matrix LED.' },
      { id: 35, brand_id: 5, name: 'Audi A6 45 TFSI S-Line 2025', slug: 'audi-a6-45-tfsi-s-line-2025', body_type: 'Sedan', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 2550000000, original_price: 2680000000, discount_percent: 4.8, badge: 'Công Nghệ Ánh Sáng', transmission: 'Ly hợp kép 7 cấp S tronic', seats: 5, color: 'Đen Huyền Bí', stock_quantity: 7, is_featured: 0, power: '245 HP', torque: '370 Nm', desc: 'Sedan doanh nhân sắc sảo với buồng lái kỹ thuật số Audi Virtual Cockpit Plus và 2 màn hình cảm ứng.' },
      { id: 36, brand_id: 5, name: 'Audi Q7 45 TFSI Quattro 7 Chỗ', slug: 'audi-q7-45-tfsi-quattro-7-cho', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 3590000000, original_price: 3750000000, discount_percent: 4.3, badge: 'SUV 7 Chỗ Đức', transmission: 'Tự động 8 cấp Tiptronic', seats: 7, color: 'Xanh Navy', stock_quantity: 5, is_featured: 0, power: '252 HP', torque: '370 Nm', desc: 'SUV 7 chỗ rộng rãi, đầm chắc bậc nhất phân khúc với công nghệ cách âm khoang hành khách chuẩn Đức.' },
      // Lexus (brand_id: 6)
      { id: 37, brand_id: 6, name: 'Lexus ES 300h Hybrid 2025', slug: 'lexus-es-300h-hybrid-2025', body_type: 'Sedan', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 3140000000, original_price: 3250000000, discount_percent: 3.4, badge: 'Hybrid Tĩnh Lặng', transmission: 'E-CVT Hybrid', seats: 5, color: 'Bạc Kim Loại', stock_quantity: 8, is_featured: 0, power: '215 HP', torque: '221 Nm', desc: 'Sedan sang trọng êm ái tuyệt đối với công nghệ Lexus Self-Charging Hybrid và 17 loa Mark Levinson.' },
      { id: 38, brand_id: 6, name: 'Lexus NX 350h Luxury 2025', slug: 'lexus-nx-350h-luxury-2025', body_type: 'SUV', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 3420000000, original_price: 3520000000, discount_percent: 2.8, badge: 'SUV Hybrid Nhật', transmission: 'E-CVT AWD', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 7, is_featured: 0, power: '240 HP', torque: '239 Nm', desc: 'Thiết kế sắc sảo theo triết lý Tazuna tập trung vào người lái cùng gói an toàn Lexus Safety System+ 3.0.' },
      { id: 39, brand_id: 6, name: 'Lexus LX 600 VIP 2025', slug: 'lexus-lx-600-vip-2025', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 9610000000, original_price: 9850000000, discount_percent: 2.4, badge: 'Chuyên Cơ Mặt Đất', transmission: 'Tự động 10 cấp Direct-Shift', seats: 4, color: 'Đen Huyền Bí', stock_quantity: 2, is_featured: 1, power: '409 HP', torque: '650 Nm', desc: 'Đỉnh cao SUV hạng sang đầu bảng với 2 ghế thương gia độc lập, màn hình giải trí kép và 25 loa Mark Levinson.' },
      // Toyota (brand_id: 7)
      { id: 40, brand_id: 7, name: 'Toyota Corolla Cross 1.8HEV 2025', slug: 'toyota-corolla-cross-1-8hev-2025', body_type: 'SUV', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 905000000, original_price: 935000000, discount_percent: 3.2, badge: 'Hybrid Tiết Kiệm', transmission: 'CVT Hybrid', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 24, is_featured: 0, power: '122 HP', torque: '142 Nm', desc: 'Mẫu SUV đô thị bán chạy hàng đầu với mức tiêu thụ chỉ 3.67L/100km và gói an toàn Toyota Safety Sense.' },
      { id: 41, brand_id: 7, name: 'Toyota Land Cruiser LC300 2025', slug: 'toyota-land-cruiser-lc300-2025', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 4286000000, original_price: 4450000000, discount_percent: 3.7, badge: 'Vua Địa Hình', transmission: 'Tự động 10 cấp', seats: 7, color: 'Đen Huyền Bí', stock_quantity: 4, is_featured: 1, power: '409 HP', torque: '650 Nm', desc: 'Biểu tượng bền bỉ và đẳng cấp toàn cầu với động cơ V6 3.5L tăng áp kép mạnh mẽ trên mọi cung đường.' },
      // Hyundai (brand_id: 8)
      { id: 42, brand_id: 8, name: 'Hyundai Santa Fe Calligraphy 2025', slug: 'hyundai-santa-fe-calligraphy-2025', body_type: 'SUV', fuel_type: 'Hybrid', condition: 'new', year: 2025, mileage: 0, price: 1365000000, original_price: 1410000000, discount_percent: 3.2, badge: 'All-New 2025', transmission: 'Tự động 6 cấp Hybrid', seats: 7, color: 'Xanh Navy', stock_quantity: 18, is_featured: 1, power: '235 HP', torque: '367 Nm', desc: 'Thế hệ mới thiết kế vuông vức đậm chất SUV địa hình hạng sang cùng màn hình cong kép 12.3 inch.' },
      { id: 43, brand_id: 8, name: 'Hyundai Tucson 1.6 Turbo 2025', slug: 'hyundai-tucson-1-6-turbo-2025', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 979000000, original_price: 1015000000, discount_percent: 3.5, badge: 'C-SUV Nổi Bật', transmission: 'Ly hợp kép 7 cấp DCT', seats: 5, color: 'Đỏ Pha Lê', stock_quantity: 22, is_featured: 0, power: '180 HP', torque: '265 Nm', desc: 'Thiết kế Parametric Dynamics cá tính, hệ dẫn động HTRAC và âm thanh 8 loa Bose sống động.' },
      // Mazda (brand_id: 9)
      { id: 44, brand_id: 9, name: 'Mazda CX-8 Signature AWD 2025', slug: 'mazda-cx-8-signature-awd-2025', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new', year: 2025, mileage: 0, price: 1129000000, original_price: 1179000000, discount_percent: 4.2, badge: 'SUV 7 Chỗ KODO', transmission: 'Tự động 6 cấp SkyActiv', seats: 7, color: 'Đỏ Pha Lê', stock_quantity: 16, is_featured: 0, power: '188 HP', torque: '252 Nm', desc: 'Nội thất bọc da Nappa Chroma Brown tinh tế, ốp gỗ tự nhiên và hệ thống 10 loa Bose cao cấp.' },
      { id: 45, brand_id: 9, name: 'Mazda3 2.0 Signature Premium', slug: 'mazda3-2-0-signature-premium', body_type: 'Sedan', fuel_type: 'Xăng', condition: 'used', year: 2024, mileage: 8500, price: 739000000, original_price: 819000000, discount_percent: 9.8, badge: 'Xe Lướt Chính Hãng', transmission: 'Tự động 6 cấp SkyActiv', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 6, is_featured: 0, power: '153 HP', torque: '200 Nm', desc: 'Sedan hạng C thiết kế KODO thanh lịch, trang bị gói an toàn i-Activsense đầy đủ và màn hình HUD.' }
    ];

    extra27Cars.forEach(item => {
      carsData.push({
        id: item.id,
        brand_id: item.brand_id,
        name: item.name,
        slug: item.slug,
        body_type: item.body_type,
        fuel_type: item.fuel_type,
        condition: item.condition,
        year: item.year,
        mileage: item.mileage,
        price: item.price,
        original_price: item.original_price,
        discount_percent: item.discount_percent,
        badge: item.badge,
        thumbnail: '',
        video_url: '',
        description: item.desc,
        transmission: item.transmission,
        seats: item.seats,
        color: item.color,
        stock_quantity: item.stock_quantity,
        is_featured: item.is_featured,
        specs: [
          { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: item.power, is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: item.torque, is_highlight: 1 },
          { category: 'Động cơ & Vận hành', spec_name: 'Hộp số', spec_value: item.transmission, is_highlight: 0 },
          { category: 'Nội thất & Tiện nghi', spec_name: 'Số chỗ ngồi', spec_value: `${item.seats} chỗ bọc da cao cấp`, is_highlight: 0 },
          { category: 'An toàn & An ninh', spec_name: 'Hệ thống an toàn', spec_value: 'Gói hỗ trợ lái chủ động ADAS & Camera 360°', is_highlight: 1 }
        ]
      });
    });

    // Helper: Map every car to its 100% real photorealistic Imagin Studio 360° make/modelFamily & paint
    function resolveImaginParams(car) {
      const n = (car.name || '').toLowerCase();
      const c = (car.color || '').toLowerCase();
      let paint = 'blue';
      if (c.includes('trắng') || c.includes('ngọc')) paint = 'white';
      else if (c.includes('đen')) paint = 'black';
      else if (c.includes('đỏ') || c.includes('cam')) paint = 'red';
      else if (c.includes('bạc') || c.includes('xám') || c.includes('titan')) paint = 'silver';

      let make = 'mercedes-benz';
      let modelFamily = 'glc';
      if (n.includes('vf 8') || n.includes('vf8')) { make = 'vinfast'; modelFamily = 'vf8'; }
      else if (n.includes('vf 9') || n.includes('vf9')) { make = 'vinfast'; modelFamily = 'vf9'; }
      else if (n.includes('vf 7') || n.includes('vf7')) { make = 'vinfast'; modelFamily = 'vf7'; }
      else if (n.includes('vf 6') || n.includes('vf6')) { make = 'vinfast'; modelFamily = 'vf6'; }
      else if (n.includes('vf 5') || n.includes('vf5')) { make = 'vinfast'; modelFamily = 'vf8'; }
      else if (n.includes('eqe')) { make = 'mercedes-benz'; modelFamily = 'eqe-suv'; }
      else if (n.includes('s 450') || n.includes('s450') || n.includes('maybach')) { make = 'mercedes-benz'; modelFamily = 's-class'; }
      else if (n.includes('glc')) { make = 'mercedes-benz'; modelFamily = 'glc'; }
      else if (n.includes('gle')) { make = 'mercedes-benz'; modelFamily = 'gle'; }
      else if (n.includes('c 300') || n.includes('c300')) { make = 'mercedes-benz'; modelFamily = 'c-class'; }
      else if (n.includes('e 300') || n.includes('e300')) { make = 'mercedes-benz'; modelFamily = 'e-class'; }
      else if (n.includes('735') || n.includes('7 series')) { make = 'bmw'; modelFamily = '7-series'; }
      else if (n.includes('x5')) { make = 'bmw'; modelFamily = 'x5'; }
      else if (n.includes('x3')) { make = 'bmw'; modelFamily = 'x3'; }
      else if (n.includes('330')) { make = 'bmw'; modelFamily = '3-series'; }
      else if (n.includes('530')) { make = 'bmw'; modelFamily = '5-series'; }
      else if (n.includes('i4')) { make = 'bmw'; modelFamily = 'i4'; }
      else if (n.includes('taycan')) { make = 'porsche'; modelFamily = 'taycan'; }
      else if (n.includes('cayenne')) { make = 'porsche'; modelFamily = 'cayenne'; }
      else if (n.includes('macan')) { make = 'porsche'; modelFamily = 'macan'; }
      else if (n.includes('911')) { make = 'porsche'; modelFamily = '911'; }
      else if (n.includes('panamera')) { make = 'porsche'; modelFamily = 'panamera'; }
      else if (n.includes('e-tron gt')) { make = 'audi'; modelFamily = 'e-tron-gt'; }
      else if (n.includes('q8')) { make = 'audi'; modelFamily = 'q8'; }
      else if (n.includes('q7')) { make = 'audi'; modelFamily = 'q7'; }
      else if (n.includes('q5')) { make = 'audi'; modelFamily = 'q5'; }
      else if (n.includes('a6')) { make = 'audi'; modelFamily = 'a6'; }
      else if (n.includes('rx 350') || n.includes('rx350')) { make = 'lexus'; modelFamily = 'rx'; }
      else if (n.includes('es 300') || n.includes('es300')) { make = 'lexus'; modelFamily = 'es'; }
      else if (n.includes('nx 350') || n.includes('nx350')) { make = 'lexus'; modelFamily = 'nx'; }
      else if (n.includes('lx 600') || n.includes('lx600')) { make = 'lexus'; modelFamily = 'lx'; }
      else if (n.includes('camry')) { make = 'toyota'; modelFamily = 'camry'; }
      else if (n.includes('alphard')) { make = 'toyota'; modelFamily = 'alphard'; }
      else if (n.includes('corolla cross')) { make = 'toyota'; modelFamily = 'corolla-cross'; }
      else if (n.includes('land cruiser')) { make = 'toyota'; modelFamily = 'land-cruiser'; }
      else if (n.includes('ioniq 5')) { make = 'hyundai'; modelFamily = 'ioniq-5'; }
      else if (n.includes('santa fe')) { make = 'hyundai'; modelFamily = 'santa-fe'; }
      else if (n.includes('tucson')) { make = 'hyundai'; modelFamily = 'tucson'; }
      else if (n.includes('cx-5') || n.includes('cx5')) { make = 'mazda'; modelFamily = 'cx-5'; }
      else if (n.includes('cx-8') || n.includes('cx8')) { make = 'mazda'; modelFamily = 'cx-8'; }
      else if (n.includes('mazda3')) { make = 'mazda'; modelFamily = '3'; }

      return { make, modelFamily, paint, year: Math.min(car.year || 2024, 2024) };
    }

    function buildImaginPhoto(params, angle = '01') {
      return `https://cdn.imagin.studio/getimage?customer=img&make=${encodeURIComponent(params.make)}&modelFamily=${encodeURIComponent(params.modelFamily)}&modelYear=${params.year}&angle=${angle}&paintDescription=${encodeURIComponent(params.paint)}`;
    }

    const insertCar = db.prepare(`
      INSERT OR REPLACE INTO cars (id, brand_id, name, slug, body_type, fuel_type, condition, year, mileage, price, original_price, discount_percent, badge, thumbnail, video_url, description, transmission, seats, color, stock_quantity, is_featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertSpec = db.prepare(`
      INSERT INTO car_specifications (car_id, category, spec_name, spec_value, is_highlight, is_highlighted)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const insert360 = db.prepare(`
      INSERT INTO car_360_views (car_id, view_type, color_name, color_code, angle_step, frame_order, image_url, display_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Clean old child records before re-seeding
    db.exec('DELETE FROM car_specifications;');
    db.exec('DELETE FROM car_360_views;');

    const REAL_INTERIOR_COCKPIT = 'https://images.unsplash.com/photo-1503736334956-4c8f8e92946d?auto=format&fit=crop&w=1800&q=85';

    carsData.forEach(car => {
      const imaginParams = resolveImaginParams(car);
      const studioThumb = buildImaginPhoto(imaginParams, '01');

      insertCar.run(
        car.id, car.brand_id, car.name, car.slug, car.body_type, car.fuel_type,
        car.condition, car.year, car.mileage, car.price, car.original_price,
        car.discount_percent, car.badge, studioThumb, car.video_url, car.description,
        car.transmission, car.seats, car.color, car.stock_quantity, car.is_featured
      );

      // Insert Specs
      car.specs.forEach(s => {
        insertSpec.run(car.id, s.category, s.spec_name, s.spec_value, s.is_highlight, s.is_highlight);
      });

      // Insert 360 views (8 real studio 360° angles of this exact car model + 1 real luxury cockpit interior)
      const imaginAngles = ['01', '05', '09', '13', '17', '21', '25', '29'];
      imaginAngles.forEach((ang, fIndex) => {
        insert360.run(
          car.id, 'exterior', car.color, '#1B365D', fIndex * 45, fIndex,
          buildImaginPhoto(imaginParams, ang),
          fIndex
        );
      });
      insert360.run(
        car.id, 'interior', 'Nội thất Panorama 360', '#C0C0C0', 0, 8,
        REAL_INTERIOR_COCKPIT,
        8
      );
    });

    // 5. Seed Accessories (7 accessories)
    const accessories = [
      { id: 1, name: 'Sạc treo tường thông minh FastCar Wallbox 22kW', category: 'Sạc điện', price: 18500000, image_url: 'https://images.unsplash.com/photo-1593941707882-a5bba14938c7?w=500', description: 'Trạm sạc gắn tường tốc độ cao tương thích toàn bộ xe điện Type 2' },
      { id: 2, name: 'Bộ sạc di động thông minh 3.5kW 16A', category: 'Sạc điện', price: 6200000, image_url: 'https://images.unsplash.com/photo-1558441719-8b489c63ad7d?w=500', description: 'Bộ sạc xách tay tiện lợi cắm ổ điện dân dụng 220V' },
      { id: 3, name: 'Camera hành trình 4K trước & sau GPS ADAS', category: 'Điện tử', price: 4800000, image_url: 'https://images.unsplash.com/photo-1508974239320-0a029497e820?w=500', description: 'Ghi hình 4K HDR siêu nét ban đêm, cảnh báo tốc độ và lệch làn' },
      { id: 4, name: 'Bơm lốp điện tử tự ngắt không dây FastCar AirPro', category: 'Điện tử', price: 1450000, image_url: 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?w=500', description: 'Áp suất tối đa 150 PSI, màn hình LED kỹ thuật số tích hợp đèn pin SOS' },
      { id: 5, name: 'Bộ thảm lót sàn cao cấp Carbon 6D kháng nước', category: 'Nội thất', price: 2500000, image_url: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=500', description: 'Chống thấm nước 100%, khử mùi kháng khuẩn theo form chuẩn từng dòng xe' },
      { id: 6, name: 'Giá nóc thể thao hợp kim nhôm chịu lực Aerodynamic', category: 'Ngoại thất', price: 5600000, image_url: 'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?w=500', description: 'Tải trọng 100kg, thiết kế khí động học giảm thiểu tiếng ồn gió' },
      { id: 7, name: 'Dung dịch phủ Ceramic 9H Pro Diamond bảo vệ sơn', category: 'Bảo dưỡng', price: 3200000, image_url: 'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?w=500', description: 'Tạo hiệu ứng lá sen kỵ nước, chống trầy xước nhẹ và tia cực tím UV' }
    ];
    const insertAcc = db.prepare(`INSERT OR REPLACE INTO accessories (id, name, category, price, image_url, description) VALUES (?, ?, ?, ?, ?, ?)`);
    accessories.forEach(a => insertAcc.run(a.id, a.name, a.category, a.price, a.image_url, a.description));

    // 6. Seed Sample Bookings
    const insertBooking = db.prepare(`
      INSERT OR REPLACE INTO test_drive_bookings (id, booking_code, user_id, car_id, showroom_id, location_type, booking_date, time_slot, customer_name, customer_phone, customer_email, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertBooking.run(1, 'BK-202611-001', 3, 1, 1, 'showroom', '2026-11-20', '09:00', 'Nguyễn Văn An', '0987654321', 'customer@gmail.com', 'confirmed');
    insertBooking.run(2, 'BK-202611-002', null, 2, 2, 'showroom', '2026-11-20', '10:30', 'Lê Hoàng Nam', '0918889999', 'nam.le@gmail.com', 'pending');
    insertBooking.run(3, 'BK-202611-003', 3, 1, 1, 'showroom', '2026-11-20', '09:00', 'Phạm Minh Đức', '0933221144', 'duc.pm@gmail.com', 'cancelled');

    // 7. Seed Sample Order, Order Items, and Circular 78 Invoice
    const insertOrder = db.prepare(`
      INSERT OR REPLACE INTO orders (id, order_code, user_id, total_amount, deposit_amount, payment_method, payment_status, status, shipping_address, customer_name, customer_phone, customer_email)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertOrder.run(
      1, 'ORD-202611-8899', 3, 1250000000, 50000000, 'bank_transfer', 'partially_paid', 'confirmed',
      'Tòa nhà Keangnam Landmark 72, Mễ Trì, Nam Từ Liêm, Hà Nội', 'Nguyễn Văn An', '0987654321', 'customer@gmail.com'
    );

    const insertOrderItem = db.prepare(`
      INSERT OR REPLACE INTO order_items (id, order_id, item_type, item_id, item_name, unit_price, quantity, color, subtotal)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertOrderItem.run(1, 1, 'car', 1, 'VinFast VF 8 Plus 2026', 1250000000, 1, 'Xanh Navy', 1250000000);

    const invoiceXml = `<?xml version="1.0" encoding="UTF-8"?>
<HDon>
  <TTChung>
    <PBan>2.0.0</PBan>
    <THDon>Hóa đơn giá trị gia tăng</THDon>
    <KHHDon>1</KHHDon>
    <KHieu>1C26MCD</KHieu>
    <SHDon>1</SHDon>
    <NLap>2026-11-16</NLap>
    <DVTiente>VND</DVTiente>
    <TGia>1.0</TGia>
  </TTChung>
  <NDHDon>
    <NBan>
      <Ten>Công ty TNHH FastCar Việt Nam</Ten>
      <MST>0316888999</MST>
      <DChi>Tầng 12, Tòa nhà Mucardi Tower, Phạm Hùng, Nam Từ Liêm, Hà Nội</DChi>
      <SDThoai>024.3999.8888</SDThoai>
    </NBan>
    <NMua>
      <Ten>Nguyễn Văn An</Ten>
      <MST>0109988776</MST>
      <TenCQ>Công ty Cổ phần Công nghệ An Nam</TenCQ>
      <DChi>Tòa nhà Keangnam Landmark 72, Mễ Trì, Nam Từ Liêm, Hà Nội</DChi>
    </NMua>
    <DSHHDVu>
      <HHDVu>
        <TChat>1</TChat>
        <STT>1</STT>
        <THHDVu>VinFast VF 8 Plus 2026 (Xanh Navy)</THHDVu>
        <DVTinh>Chiếc</DVTinh>
        <SLuong>1</SLuong>
        <DGia>1136363636</DGia>
        <Tien>1136363636</Tien>
        <TSuat>10%</TSuat>
      </HHDVu>
    </DSHHDVu>
    <TToan>
      <TgTCThue>1136363636</TgTCThue>
      <TgTThue>113636364</TgTThue>
      <TgTTTBSo>1250000000</TgTTTBSo>
      <TgTTTBChu>Một tỷ hai trăm năm mươi triệu đồng chẵn</TgTTTBChu>
    </TToan>
  </NDHDon>
  <TT78>True</TT78>
</HDon>`;

    const insertInvoice = db.prepare(`
      INSERT OR REPLACE INTO invoices (id, order_id, invoice_number, invoice_code, invoice_series, issue_date, buyer_tax_code, buyer_company, subtotal, vat_rate, vat_amount, total_with_vat, xml_content, pdf_path, lookup_code)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertInvoice.run(
      1, 1, 'INV-202611-0001', 'INV-202611-0001', '1C26MCD', '2026-11-16', '0109988776', 'Công ty Cổ phần Công nghệ An Nam',
      1136363636, 0.10, 113636364, 1250000000, invoiceXml, '/uploads/invoices/INV-202611-0001.pdf', 'TRA-CUU-8899-VF8'
    );

    // 8. Seed Sample Reviews
    const insertReview = db.prepare(`
      INSERT OR REPLACE INTO reviews (id, car_id, user_id, rating, title, comment, media_urls, is_verified_buyer, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertReview.run(1, 1, 3, 5, 'Trải nghiệm vượt xa kỳ vọng!', 'Xe lái cực đầm, tăng tốc dính lưng. Khung gầm chắc chắn và tính năng ADAS rất thông minh khi chạy cao tốc.', JSON.stringify(['https://images.unsplash.com/photo-1542282088-72c9c27ed0cd?w=400']), 1, 'approved');
    insertReview.run(2, 2, 3, 5, 'Màn hình Hyperscreen quá đỉnh cao', 'Thiết kế tương lai, cách âm tĩnh lặng hoàn hảo. Dịch vụ giao xe của FastCar Mucardi rất chu đáo.', null, 0, 'approved');

    // 9. Seed Sample Chat Session and Messages
    const insertSession = db.prepare(`
      INSERT OR REPLACE INTO chat_sessions (id, session_id, user_id, customer_phone, budget_max, preferred_body, preferred_fuel, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const sessionId = 'session-mock-uuid-001';
    insertSession.run(sessionId, sessionId, 3, '0987654321', 1500000000, 'SUV', 'Điện', 'bot');

    const insertMsg = db.prepare(`
      INSERT OR REPLACE INTO chat_messages (id, session_id, sender, message, intent, recommended_cars, recommendations)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertMsg.run(1, sessionId, 'user', 'Tôi cần tìm một chiếc SUV điện tầm giá 1.5 tỷ phục vụ gia đình', 'find_car', null, null);
    insertMsg.run(2, sessionId, 'bot', 'Dạ chào bạn! Trong tầm giá dưới 1.5 tỷ, VinFast VF 8 Plus 2026 là sự lựa chọn số 1 với công suất 402 HP, pin 471 km và 11 túi khí an toàn.', 'recommend_car', JSON.stringify([1]), JSON.stringify([1]));

    console.log('[FastCar Seed] FastCar database seeded successfully!');
  });
}

// Allow direct execution: `node src/seed/seedData.js`
if (require.main === module) {
  try {
    seedDatabase();
    process.exit(0);
  } catch (err) {
    console.error('[FastCar Seed] Error during seeding:', err);
    process.exit(1);
  }
}

module.exports = {
  seedDatabase
};
