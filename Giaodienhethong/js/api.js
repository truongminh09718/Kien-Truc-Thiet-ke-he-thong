/**
 * Mucardi — Hệ Thống Thương Mại Điện Tử Ô Tô (Công ty TNHH FastCar Việt Nam)
 * Centralized API REST Client with Seamless Offline/Live Fallback Engine (18 Cars & 9 Brands)
 */

const API_BASE_URL = (window.location.protocol === 'http:' || window.location.protocol === 'https:') && window.location.port === '5000'
  ? ''
  : 'http://localhost:5000';

function _coreEscapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _coreSanitizeUrl(url, fallback = '', allowDataImage = true) {
  if (typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  if (/^(https?:\/\/|\/(?!\/)|assets\/)/i.test(trimmed)) return trimmed;
  if (allowDataImage && /^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml)[;,]/i.test(trimmed)) return trimmed;
  return fallback;
}

const MUCARDI_FALLBACK_BRANDS = [
  { id: 1, name: 'VinFast', slug: 'vinfast', country: 'Việt Nam', car_count: 3 },
  { id: 2, name: 'Mercedes-Benz', slug: 'mercedes-benz', country: 'Đức', car_count: 3 },
  { id: 3, name: 'BMW', slug: 'bmw', country: 'Đức', car_count: 2 },
  { id: 4, name: 'Porsche', slug: 'porsche', country: 'Đức', car_count: 2 },
  { id: 5, name: 'Audi', slug: 'audi', country: 'Đức', car_count: 2 },
  { id: 6, name: 'Lexus', slug: 'lexus', country: 'Nhật Bản', car_count: 2 },
  { id: 7, name: 'Toyota', slug: 'toyota', country: 'Nhật Bản', car_count: 2 },
  { id: 8, name: 'Hyundai', slug: 'hyundai', country: 'Hàn Quốc', car_count: 1 },
  { id: 9, name: 'Mazda', slug: 'mazda', country: 'Nhật Bản', car_count: 1 }
];

const MUCARDI_FALLBACK_CARS = [
  {
    id: 1, brand_id: 1, brand: 'VinFast', brand_slug: 'vinfast',
    name: 'VinFast VF 8 Plus 2026', body_type: 'SUV', fuel_type: 'Điện', condition: 'new',
    year: 2026, mileage: 0, price: 1250000000, original_price: 1300000000, badge: 'Mới 2026',
    thumbnail: 'https://ch.canadianautoreview.ca/wp-content/uploads/2024/10/vinfast-vf8-plus-fs1-1024x768.jpg',
    transmission: 'Tự động trực tiếp', seats: 5, color: 'Xanh Navy', stock_quantity: 12, is_featured: 1, rating_avg: 4.9,
    description: 'Mẫu SUV điện cỡ D cao cấp của VinFast mang thiết kế Pininfarina trứ danh cùng hệ thống hỗ trợ lái thông minh ADAS cấp độ cao.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '402 HP (300 kW)', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '620 Nm', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Hệ dẫn động', spec_value: 'Hai cầu toàn thời gian (AWD)', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Quãng đường 1 lần sạc', spec_value: '471 km (WLTP)', is_highlight: 1 },
      { category: 'Kích thước & Trọng lượng', spec_name: 'Kích thước DxRxC', spec_value: '4.750 x 1.934 x 1.667 mm', is_highlight: 0 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Màn hình cảm ứng', spec_value: '15.6 inch độ phân giải cao', is_highlight: 1 },
      { category: 'An toàn & An ninh', spec_name: 'Túi khí', spec_value: '11 túi khí tiêu chuẩn 5 sao', is_highlight: 1 }
    ]
  },
  {
    id: 2, brand_id: 2, brand: 'Mercedes-Benz', brand_slug: 'mercedes-benz',
    name: 'Mercedes-Benz EQE SUV 500 4MATIC', body_type: 'SUV', fuel_type: 'Điện', condition: 'new',
    year: 2025, mileage: 0, price: 3999000000, original_price: 4100000000, badge: 'SUV Điện Hạng Sang',
    thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/7/77/The_frontview_of_Mercedes-Benz_EQS_450_4MATIC_SUV_%28X296%29.jpg',
    transmission: 'Tự động 1 cấp', seats: 5, color: 'Bạc Kim Loại', stock_quantity: 6, is_featured: 1, rating_avg: 5.0,
    description: 'Đỉnh cao phong cách công nghệ điện với thiết kế khí động học Purpose Design cùng khoang lái Hyperscreen liền mạch.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '408 HP', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '858 Nm', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Quãng đường 1 lần sạc', spec_value: '550 km', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Màn hình táp-lô', spec_value: 'MBUX Hyperscreen 56 inch', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Hệ thống âm thanh', spec_value: 'Burmester 3D 15 loa Dolby Atmos', is_highlight: 1 }
    ]
  },
  {
    id: 3, brand_id: 4, brand: 'Porsche', brand_slug: 'porsche',
    name: 'Porsche Taycan 4S', body_type: 'Coupe', fuel_type: 'Điện', condition: 'used',
    year: 2023, mileage: 12000, price: 4760000000, original_price: 5200000000, badge: 'Xe Lướt Chính Hãng',
    thumbnail: 'https://hips.hearstapps.com/hmg-prod/images/2025-porsche-taycan-107-660b0444143ff.jpg?crop=1xw%3A1xh%3Bcenter',
    transmission: 'Tự động 2 cấp trục sau', seats: 4, color: 'Trắng Ngọc Trai', stock_quantity: 2, is_featured: 1, rating_avg: 4.9,
    description: 'Kiệt tác thể thao thuần điện của Porsche kết hợp kiến trúc điện áp 800V siêu nhanh và cảm giác lái đường đua.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '530 HP', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '4.0 giây', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Kiến trúc điện', spec_value: '800 Volt siêu nạp', is_highlight: 1 }
    ]
  },
  {
    id: 4, brand_id: 3, brand: 'BMW', brand_slug: 'bmw',
    name: 'BMW 735i M Sport', body_type: 'Sedan', fuel_type: 'Xăng', condition: 'new',
    year: 2025, mileage: 0, price: 5199000000, original_price: 5399000000, badge: 'Flagship Sedan',
    thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/f/f0/BMW_G70_740i_M_Sport_1X7A6856.jpg',
    transmission: 'Tự động 8 cấp Steptronic', seats: 5, color: 'Đen Huyền Bí', stock_quantity: 4, is_featured: 1, rating_avg: 5.0,
    description: 'Biểu tượng đẳng cấp lãnh đạo với lưới tản nhiệt Iconic Glow phát sáng và màn hình BMW Theatre Screen 31.3 inch.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Động cơ', spec_value: '3.0L TwinPower Turbo I6 + 48V', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '286 HP', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Màn hình hàng ghế sau', spec_value: 'BMW Theatre Screen 31.3 inch 8K', is_highlight: 1 }
    ]
  },
  {
    id: 5, brand_id: 7, brand: 'Toyota', brand_slug: 'toyota',
    name: 'Toyota Camry 2.5 HEV', body_type: 'Sedan', fuel_type: 'Hybrid', condition: 'new',
    year: 2025, mileage: 0, price: 1460000000, original_price: 1490000000, badge: 'Hybrid Tiết Kiệm',
    thumbnail: 'https://www.toyotauniversidad.mx/static/agency-go-virtual/Toyota/Camry_Hybrid/2025/Exterior/13.jpg',
    transmission: 'Vô cấp điện tử e-CVT', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 15, is_featured: 1, rating_avg: 4.8,
    description: 'Mẫu sedan hạng D bán chạy nhất phân khúc sở hữu động cơ Hybrid thế hệ thứ 5 êm ái và gói an toàn TSS 3.0.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '211 HP', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Tiêu hao nhiên liệu', spec_value: '4.4 L/100km', is_highlight: 1 },
      { category: 'An toàn & An ninh', spec_name: 'Gói an toàn', spec_value: 'Toyota Safety Sense 3.0', is_highlight: 1 }
    ]
  },
  {
    id: 6, brand_id: 8, brand: 'Hyundai', brand_slug: 'hyundai',
    name: 'Hyundai Tucson 1.6 Turbo HTRAC', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new',
    year: 2025, mileage: 0, price: 959000000, original_price: 1009000000, badge: 'Ưu Đãi 50 Triệu',
    thumbnail: 'https://carpassion.vn/wp-content/uploads/2024/04/2025-Hyundai-Tucson-3.jpg',
    transmission: 'Ly hợp kép 7 cấp (7-DCT)', seats: 5, color: 'Đỏ Pha Lê', stock_quantity: 10, is_featured: 0, rating_avg: 4.7,
    description: 'Thiết kế Parametric Jewel sắc nét, không gian nội thất rộng rãi hàng đầu phân khúc C-SUV cùng dẫn động HTRAC.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '180 HP (1.6L Turbo)', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Hệ dẫn động', spec_value: '4 bánh toàn thời gian HTRAC', is_highlight: 1 }
    ]
  },
  {
    id: 7, brand_id: 9, brand: 'Mazda', brand_slug: 'mazda',
    name: 'Mazda CX-5 2.5 Signature AWD', body_type: 'SUV', fuel_type: 'Xăng', condition: 'used',
    year: 2022, mileage: 28000, price: 899000000, original_price: 979000000, badge: 'Xe Lướt Tuyển Chọn',
    thumbnail: 'https://images.unsplash.com/photo-1542282088-72c9c27ed0cd?w=800',
    transmission: 'Tự động 6 cấp SkyActiv', seats: 5, color: 'Đỏ Pha Lê', stock_quantity: 3, is_featured: 0, rating_avg: 4.8,
    description: 'Mẫu C-SUV thiết kế KODO sang trọng, đã qua thẩm định 176 hạng mục chính hãng tại Mucardi.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '188 HP (SkyActiv-G 2.5L)', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Hệ thống âm thanh', spec_value: '10 loa Bose cao cấp', is_highlight: 1 }
    ]
  },
  {
    id: 8, brand_id: 5, brand: 'Audi', brand_slug: 'audi',
    name: 'Audi e-tron GT Quattro', body_type: 'Coupe', fuel_type: 'Điện', condition: 'new',
    year: 2025, mileage: 0, price: 5200000000, original_price: 5350000000, badge: 'Grand Tourer Điện',
    thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/d/d3/Audi_e-tron_GT_IAA_2021_1X7A0260.jpg',
    transmission: 'Tự động 2 cấp', seats: 5, color: 'Bạc Kim Loại', stock_quantity: 2, is_featured: 1, rating_avg: 5.0,
    description: 'Tuyệt tác Grand Tourer chạy điện hiệu năng cao với hệ dẫn động Quattro điện tử phản hồi mili-giây.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '530 HP (Overboost)', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '4.1 giây', is_highlight: 1 }
    ]
  },
  {
    id: 9, brand_id: 6, brand: 'Lexus', brand_slug: 'lexus',
    name: 'Lexus RX 350 Luxury', body_type: 'SUV', fuel_type: 'Xăng', condition: 'new',
    year: 2025, mileage: 0, price: 4330000000, original_price: 4400000000, badge: 'Xe Sang Nhật Bản',
    thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/2023_Lexus_RX_350_AWD_in_Iridium%2C_Front_Left%2C_08-05-2023.jpg',
    transmission: 'Tự động 8 cấp Direct-Shift', seats: 5, color: 'Bạc Kim Loại', stock_quantity: 5, is_featured: 1, rating_avg: 4.9,
    description: 'Mẫu SUV hạng sang biểu tượng của sự tĩnh lặng và tinh tế Takumi từ Nhật Bản.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '275 HP (2.4L Turbo)', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Hệ thống âm thanh', spec_value: 'Mark Levinson 21 loa vòm', is_highlight: 1 }
    ]
  },
  {
    id: 10, brand_id: 2, brand: 'Mercedes-Benz', brand_slug: 'mercedes-benz',
    name: 'Mercedes-Benz S 450 4MATIC Luxury', body_type: 'Sedan', fuel_type: 'Hybrid', condition: 'new',
    year: 2025, mileage: 0, price: 5559000000, original_price: 5699000000, badge: 'Sedan Chủ Tịch',
    thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/8/82/Mercedes-Benz_W223_IMG_6663.jpg',
    transmission: 'Tự động 9 cấp 9G-TRONIC', seats: 5, color: 'Đen Huyền Bí', stock_quantity: 4, is_featured: 1, rating_avg: 5.0,
    description: 'Tuyệt tác sedan hạng sang hàng đầu thế giới với hệ thống đèn pha Digital Light và khoang thương gia phía sau.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '367 HP (3.0L I6 EQ Boost)', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Ghế thương gia', spec_value: 'Massage đá nóng 10 chế độ', is_highlight: 1 }
    ]
  },
  {
    id: 11, brand_id: 7, brand: 'Toyota', brand_slug: 'toyota',
    name: 'Toyota Alphard 2.5 HEV Executive Lounge', body_type: 'MPV', fuel_type: 'Hybrid', condition: 'new',
    year: 2025, mileage: 0, price: 4475000000, original_price: 4500000000, badge: 'Chuyên Cơ Mặt Đất',
    thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/7/74/Toyota_Alphard_Executive_Lounge_%28AH40%29_IMG_8604.jpg',
    transmission: 'Vô cấp e-CVT', seats: 7, color: 'Trắng Ngọc Trai', stock_quantity: 3, is_featured: 0, rating_avg: 4.9,
    description: 'Mẫu MPV siêu sang với khoang hành khách thương gia độc lập tích hợp điều khiển cảm ứng không dây.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '250 HP (Hybrid E-Four)', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Ghế VIP hàng 2', spec_value: 'Ottoman chỉnh điện đa hướng', is_highlight: 1 }
    ]
  },
  {
    id: 12, brand_id: 3, brand: 'BMW', brand_slug: 'bmw',
    name: 'BMW X5 xDrive40i xLine', body_type: 'SUV', fuel_type: 'Xăng', condition: 'used',
    year: 2022, mileage: 35000, price: 3450000000, original_price: 3899000000, badge: 'Xe Lướt Chính Hãng',
    thumbnail: 'https://upload.wikimedia.org/wikipedia/commons/6/69/2019_BMW_X5_xDrive30d_M_Sport_3.0_Front.jpg',
    transmission: 'Tự động 8 cấp Steptronic', seats: 7, color: 'Xanh Navy', stock_quantity: 2, is_featured: 0, rating_avg: 4.8,
    description: 'Mẫu SAV thể thao đa dụng hàng đầu của BMW với khả năng vận hành mạnh mẽ và khoang lái Live Cockpit.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '340 HP (3.0L I6 TwinPower)', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Cần số', spec_value: 'Pha lê CraftedClarity', is_highlight: 1 }
    ]
  },
  {
    id: 13, brand_id: 1, brand: 'VinFast', brand_slug: 'vinfast',
    name: 'VinFast VF 9 Plus 2026 (6 Chỗ Captain)', body_type: 'SUV', fuel_type: 'Điện', condition: 'new',
    year: 2026, mileage: 0, price: 1970000000, original_price: 2100000000, badge: 'Full-Size SUV Điện',
    thumbnail: 'https://images.unsplash.com/photo-1617788138017-80ad40651399?w=900&auto=format&fit=crop&q=80',
    transmission: 'Tự động 2 mô-tơ AWD', seats: 7, color: 'Xanh Navy', stock_quantity: 14, is_featured: 1, rating_avg: 4.9,
    description: 'Mẫu SUV điện hạng E cỡ lớn đầu bảng của VinFast với hàng ghế cơ trưởng thương gia tích hợp massage.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '402 HP (300 kW)', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Quãng đường 1 lần sạc', spec_value: '626 km (WLTP)', is_highlight: 1 }
    ]
  },
  {
    id: 14, brand_id: 2, brand: 'Mercedes-Benz', brand_slug: 'mercedes-benz',
    name: 'Mercedes-Benz GLC 300 4MATIC 2026', body_type: 'SUV', fuel_type: 'Hybrid', condition: 'new',
    year: 2026, mileage: 0, price: 2799000000, original_price: 2899000000, badge: 'SUV Hạng Sang Bán Chạy',
    thumbnail: 'https://images.unsplash.com/photo-1618843479313-40f8afb4b4d8?w=900&auto=format&fit=crop&q=80',
    transmission: 'Tự động 9 cấp 9G-TRONIC', seats: 5, color: 'Trắng Ngọc Trai', stock_quantity: 9, is_featured: 1, rating_avg: 5.0,
    description: 'Mẫu SUV hạng sang ăn khách nhất Việt Nam với gói ngoại thất AMG Line thể thao và đèn Digital Light.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '258 HP + 23 HP EQ Boost', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Âm thanh', spec_value: 'Burmester 3D 15 loa 710W', is_highlight: 1 }
    ]
  },
  {
    id: 15, brand_id: 1, brand: 'VinFast', brand_slug: 'vinfast',
    name: 'VinFast VF 7 Plus Hoả Long Độc Bản', body_type: 'SUV', fuel_type: 'Điện', condition: 'new',
    year: 2026, mileage: 0, price: 999000000, original_price: 1099000000, badge: 'Phiên Bản Giới Hạn',
    thumbnail: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=900&auto=format&fit=crop&q=80',
    transmission: 'Tự động AWD 2 mô-tơ', seats: 5, color: 'Đen Huyền Bí', stock_quantity: 11, is_featured: 1, rating_avg: 4.9,
    description: 'Thiết kế vũ trụ phi đối xứng Torino Design với sức mạnh 349 mã lực dẫn đầu phân khúc C-SUV.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '349 HP', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Quãng đường 1 lần sạc', spec_value: '431 km (WLTP)', is_highlight: 1 }
    ]
  },
  {
    id: 16, brand_id: 4, brand: 'Porsche', brand_slug: 'porsche',
    name: 'Porsche Cayenne Coupe S 2025', body_type: 'Coupe', fuel_type: 'Xăng', condition: 'new',
    year: 2025, mileage: 0, price: 6850000000, original_price: 7100000000, badge: 'Siêu SUV Thể Thao',
    thumbnail: 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?w=900&auto=format&fit=crop&q=80',
    transmission: 'Tự động 8 cấp Tiptronic S', seats: 5, color: 'Bạc Kim Loại', stock_quantity: 3, is_featured: 1, rating_avg: 5.0,
    description: 'Sự kết hợp hoàn mỹ giữa DNA siêu xe thể thao 911 và sự bề thế của dòng SUV hạng sang từ Stuttgart.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '474 HP (V8 4.0L Twin-Turbo)', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Tăng tốc 0-100 km/h', spec_value: '4.7 giây', is_highlight: 1 }
    ]
  },
  {
    id: 17, brand_id: 6, brand: 'Lexus', brand_slug: 'lexus',
    name: 'Lexus LM 500h 4 Chỗ Royal Lounge', body_type: 'MPV', fuel_type: 'Hybrid', condition: 'new',
    year: 2025, mileage: 0, price: 8710000000, original_price: 8950000000, badge: 'Cung Điện Di Động',
    thumbnail: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=900&auto=format&fit=crop&q=80',
    transmission: 'Tự động 6 cấp Direct4', seats: 4, color: 'Đen Huyền Bí', stock_quantity: 2, is_featured: 1, rating_avg: 5.0,
    description: 'Đỉnh cao MPV siêu sang dành cho giới thượng lưu với vách ngăn riêng tư và màn hình 48 inch siêu rộng.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '366 HP (2.4L Turbo Hybrid)', is_highlight: 1 },
      { category: 'Nội thất & Tiện nghi', spec_name: 'Màn hình giải trí VIP', spec_value: 'Ultrawide 48 inch + Mark Levinson 23 loa', is_highlight: 1 }
    ]
  },
  {
    id: 18, brand_id: 5, brand: 'Audi', brand_slug: 'audi',
    name: 'Audi Q8 55 TFSI S-Line Quattro', body_type: 'SUV', fuel_type: 'Xăng', condition: 'used',
    year: 2023, mileage: 16500, price: 3680000000, original_price: 4250000000, badge: 'Xe Lướt Bảo Hành Hãng',
    thumbnail: 'https://images.unsplash.com/photo-1606664515524-ed2f786a0bd6?w=900&auto=format&fit=crop&q=80',
    transmission: 'Tự động 8 cấp Tiptronic', seats: 5, color: 'Đỏ Pha Lê', stock_quantity: 3, is_featured: 0, rating_avg: 4.8,
    description: 'SUV Coupe hạng sang cỡ lớn mang ngôn ngữ thiết kế Singleframe bát giác mạnh mẽ và dẫn động Quattro.',
    specs: [
      { category: 'Động cơ & Vận hành', spec_name: 'Công suất tối đa', spec_value: '340 HP (V6 3.0L TFSI)', is_highlight: 1 },
      { category: 'Động cơ & Vận hành', spec_name: 'Mô-men xoắn cực đại', spec_value: '500 Nm', is_highlight: 1 }
    ]
  }
];

function handleOfflineFallback(endpoint) {
  const urlObj = new URL(endpoint, 'http://localhost:5000');
  const pathname = urlObj.pathname;
  const params = urlObj.searchParams;

  if (pathname === '/api/cars/brands') {
    return { success: true, brands: MUCARDI_FALLBACK_BRANDS };
  }

  if (pathname === '/api/cars/compare') {
    const ids = (params.get('ids') || '1,2').split(',').map(x => parseInt(x, 10));
    const c1 = MUCARDI_FALLBACK_CARS.find(c => c.id === ids[0]) || MUCARDI_FALLBACK_CARS[0];
    const c2 = MUCARDI_FALLBACK_CARS.find(c => c.id === ids[1]) || MUCARDI_FALLBACK_CARS[1];
    return {
      success: true,
      cars: [c1, c2],
      comparisons: [
        { category: 'Giá bán & Giá trị', spec_name: 'Giá niêm yết', val1: new Intl.NumberFormat('vi-VN').format(c1.price) + ' ₫', val2: new Intl.NumberFormat('vi-VN').format(c2.price) + ' ₫', winner: c1.price < c2.price ? 1 : (c2.price < c1.price ? 2 : 0), highlight_note: 'Giá tốt hơn' },
        { category: 'Tổng quan kỹ thuật', spec_name: 'Kiểu dáng', val1: c1.body_type, val2: c2.body_type, winner: 0 },
        { category: 'Tổng quan kỹ thuật', spec_name: 'Nhiên liệu', val1: c1.fuel_type, val2: c2.fuel_type, winner: 0 },
        { category: 'Tổng quan kỹ thuật', spec_name: 'Năm sản xuất', val1: String(c1.year), val2: String(c2.year), winner: c1.year > c2.year ? 1 : (c2.year > c1.year ? 2 : 0), highlight_note: 'Đời mới hơn' },
        { category: 'Tổng quan kỹ thuật', spec_name: 'Số chỗ ngồi', val1: `${c1.seats} chỗ`, val2: `${c2.seats} chỗ`, winner: c1.seats > c2.seats ? 1 : (c2.seats > c1.seats ? 2 : 0), highlight_note: 'Rộng rãi hơn' },
        { category: 'Tổng quan kỹ thuật', spec_name: 'Hộp số', val1: c1.transmission, val2: c2.transmission, winner: 0 }
      ]
    };
  }

  const carDetailMatch = pathname.match(/^\/api\/cars\/(\d+)$/);
  if (carDetailMatch) {
    const id = parseInt(carDetailMatch[1], 10);
    const car = MUCARDI_FALLBACK_CARS.find(c => c.id === id) || MUCARDI_FALLBACK_CARS[0];
    return { success: true, car };
  }

  if (pathname === '/api/cars') {
    let list = [...MUCARDI_FALLBACK_CARS];
    const brand = (params.get('brand') || '').toLowerCase();
    const body = params.get('body') || '';
    const fuel = params.get('fuel') || '';
    const condition = params.get('condition') || '';
    const minPrice = parseFloat(params.get('min_price') || '');
    const maxPrice = parseFloat(params.get('max_price') || '');
    const q = (params.get('q') || '').toLowerCase();
    const sort = params.get('sort') || 'featured';
    const page = Math.max(1, parseInt(params.get('page') || '1', 10));
    const limit = Math.max(1, parseInt(params.get('limit') || '9', 10));

    if (brand) list = list.filter(c => c.brand_slug === brand || c.brand.toLowerCase() === brand);
    if (body) list = list.filter(c => c.body_type === body);
    if (fuel) list = list.filter(c => c.fuel_type.includes(fuel));
    if (condition) list = list.filter(c => c.condition === condition);
    if (!Number.isNaN(minPrice)) list = list.filter(c => c.price >= minPrice);
    if (!Number.isNaN(maxPrice)) list = list.filter(c => c.price <= maxPrice);
    if (q) list = list.filter(c => c.name.toLowerCase().includes(q) || c.brand.toLowerCase().includes(q));

    if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
    else if (sort === 'year-desc') list.sort((a, b) => b.year - a.year);

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const slice = list.slice((page - 1) * limit, page * limit);
    return { success: true, total, page, limit, total_pages: totalPages, cars: slice };
  }

  return null;
}

class ApiClient {
  getToken() {
    return localStorage.getItem('fastcar_token');
  }

  setToken(token) {
    if (token) {
      localStorage.setItem('fastcar_token', token);
    } else {
      localStorage.removeItem('fastcar_token');
    }
  }

  getUser() {
    try {
      return JSON.parse(localStorage.getItem('fastcar_user') || 'null');
    } catch (e) {
      return null;
    }
  }

  setUser(user) {
    if (user) {
      localStorage.setItem('fastcar_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('fastcar_user');
    }
  }

  logout() {
    localStorage.removeItem('fastcar_token');
    localStorage.removeItem('fastcar_user');
    window.location.reload();
  }

  getHeaders(customHeaders = {}) {
    const headers = { 'Content-Type': 'application/json', ...customHeaders };
    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  showToast(message, type = 'info') {
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 4000);
  }

  async request(endpoint, options = {}) {
    const url = `${API_BASE_URL}${endpoint}`;
    options.headers = this.getHeaders(options.headers);

    try {
      const response = await fetch(url, options);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const errorMsg = data.error || data.message || `HTTP Error ${response.status}`;
        const error = new Error(errorMsg);
        error.status = response.status;
        error.code = data.code;
        error.data = data;
        throw error;
      }

      return data;
    } catch (err) {
      // If network/connection error occurs, serve from embedded Mucardi catalog fallback
      if (!err.status && (!options.method || options.method === 'GET')) {
        const fallbackData = handleOfflineFallback(endpoint);
        if (fallbackData) {
          return fallbackData;
        }
      }
      console.error(`[API Error] ${endpoint}:`, err);
      throw err;
    }
  }

  get(endpoint, params = {}) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([_, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return this.request(query ? `${endpoint}?${query}` : endpoint, { method: 'GET' });
  }

  post(endpoint, body) {
    return this.request(endpoint, { method: 'POST', body: JSON.stringify(body) });
  }

  put(endpoint, body) {
    return this.request(endpoint, { method: 'PUT', body: JSON.stringify(body) });
  }

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  }

  escapeHtml(str) {
    return _coreEscapeHtml(str);
  }

  sanitizeUrl(url, fallback = '', allowDataImage = true) {
    return _coreSanitizeUrl(url, fallback, allowDataImage);
  }
}

window.MUCARDI_FALLBACK_CARS = MUCARDI_FALLBACK_CARS;
window.MUCARDI_FALLBACK_BRANDS = MUCARDI_FALLBACK_BRANDS;
window.escapeHtml = _coreEscapeHtml;
window.sanitizeUrl = _coreSanitizeUrl;
window.api = new ApiClient();
