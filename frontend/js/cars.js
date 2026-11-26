/**
 * Mucardi — Hệ Thống Danh Mục Xe Đa Tầng, Phân Trang (9 Xe/Trang) & Chi Tiết Xe Tích Hợp Studio 360° (FR03, F09, F10, F11)
 */

const catalogState = {
  brand: '',
  body: '',
  fuel: '',
  condition: '',
  min_price: '',
  max_price: '',
  sort: 'featured',
  page: 1,
  limit: 9,
  q: ''
};

const carsCacheById = {};
let allCatalogCarsForCompare = [];

function escCar(text) {
  if (window.api && typeof window.api.escapeHtml === 'function') {
    return window.api.escapeHtml(text);
  }
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeCarUrl(url, fallback = 'assets/placeholder-car.svg') {
  if (window.api && typeof window.api.sanitizeUrl === 'function') {
    return window.api.sanitizeUrl(url, fallback);
  }
  if (typeof url !== 'string') return fallback;
  const t = url.trim();
  return /^(https?:\/\/|\/(?!\/)|assets\/)/i.test(t) ? t : fallback;
}

document.addEventListener('DOMContentLoaded', () => {
  initCatalog();
});

async function initCatalog() {
  await loadBrands();
  setupFilterListeners();
  await fetchCars();
  await loadAllCarsForCompareDropdowns();
}

function formatVND(amount) {
  if (amount === undefined || amount === null) return '0 ₫';
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

/**
 * Load Brands for Filters & Mega Menu (with immediate embedded fallback)
 */
async function loadBrands() {
  let brandList = [];
  try {
    const brands = await window.api.get('/api/cars/brands');
    brandList = Array.isArray(brands) ? brands : (brands.brands || []);
  } catch (err) {
    brandList = window.MUCARDI_FALLBACK_BRANDS || [];
  }
  if (!brandList.length && window.MUCARDI_FALLBACK_BRANDS) {
    brandList = window.MUCARDI_FALLBACK_BRANDS;
  }

  const brandSelect = document.querySelector('#brandFilter');
  if (brandSelect) {
    brandSelect.innerHTML = '<option value="">Tất cả hãng xe</option>';
    brandList.forEach(b => {
      const opt = document.createElement('option');
      opt.value = b.slug;
      opt.textContent = `${b.name} (${b.car_count !== undefined ? b.car_count : b.count} xe)`;
      brandSelect.appendChild(opt);
    });
  }

  const megaBrandList = document.querySelector('#megaBrandList');
  if (megaBrandList) {
    megaBrandList.innerHTML = brandList.slice(0, 9).map(b => `
      <li>
        <a href="#inventory" class="mega-link" data-brand-slug="${escCar(b.slug)}" onclick="applyBrandFilter(this.dataset.brandSlug)">
          <span>${escCar(b.name)}</span>
          <span class="brand-count">${Number(b.car_count !== undefined ? b.car_count : b.count) || 0} xe</span>
        </a>
      </li>
    `).join('');
  }
}

async function loadAllCarsForCompareDropdowns() {
  try {
    const res = await window.api.get('/api/cars', { page: 1, limit: 50 });
    allCatalogCarsForCompare = (res && res.cars && res.cars.length) ? res.cars : (window.MUCARDI_FALLBACK_CARS || []);
  } catch (err) {
    allCatalogCarsForCompare = window.MUCARDI_FALLBACK_CARS || [];
  }

  allCatalogCarsForCompare.forEach(c => {
    carsCacheById[c.id] = c;
  });

  if (typeof window.populateCompareSelectors === 'function') {
    window.populateCompareSelectors(allCatalogCarsForCompare);
  }
  if (typeof window.populateLoanCarSelector === 'function') {
    window.populateLoanCarSelector(allCatalogCarsForCompare);
  }
}

window.applyBrandFilter = function(brandSlug) {
  const brandSelect = document.querySelector('#brandFilter');
  if (brandSelect) {
    brandSelect.value = brandSlug;
  }
  catalogState.brand = brandSlug;
  catalogState.page = 1;
  const megaItem = document.querySelector('#navExploreItem');
  if (megaItem) megaItem.classList.remove('mega-open');
  fetchCars();
};

window.applyBodyFilter = function(bodyType) {
  const bodySelect = document.querySelector('#bodyFilter');
  if (bodySelect) {
    bodySelect.value = bodyType;
  }
  catalogState.body = bodyType;
  catalogState.page = 1;
  const megaItem = document.querySelector('#navExploreItem');
  if (megaItem) megaItem.classList.remove('mega-open');
  fetchCars();
};

function setupFilterListeners() {
  const brandFilter = document.querySelector('#brandFilter');
  const bodyFilter = document.querySelector('#bodyFilter');
  const fuelFilter = document.querySelector('#fuelFilter');
  const conditionFilter = document.querySelector('#conditionFilter');
  const priceFilter = document.querySelector('#priceFilter');
  const sortSelect = document.querySelector('#sortSelect');
  const queryFilter = document.querySelector('#queryFilter');

  if (brandFilter) {
    brandFilter.addEventListener('change', (e) => {
      catalogState.brand = e.target.value;
      catalogState.page = 1;
      fetchCars();
    });
  }

  if (bodyFilter) {
    bodyFilter.addEventListener('change', (e) => {
      catalogState.body = e.target.value;
      catalogState.page = 1;
      fetchCars();
    });
  }

  if (fuelFilter) {
    fuelFilter.addEventListener('change', (e) => {
      catalogState.fuel = e.target.value;
      catalogState.page = 1;
      fetchCars();
    });
  }

  if (conditionFilter) {
    conditionFilter.addEventListener('change', (e) => {
      catalogState.condition = e.target.value;
      catalogState.page = 1;
      fetchCars();
    });
  }

  if (priceFilter) {
    priceFilter.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'under_1b') {
        catalogState.min_price = '';
        catalogState.max_price = 1000000000;
      } else if (val === '1b_2b') {
        catalogState.min_price = 1000000000;
        catalogState.max_price = 2000000000;
      } else if (val === '2b_4b') {
        catalogState.min_price = 2000000000;
        catalogState.max_price = 4000000000;
      } else if (val === 'over_4b') {
        catalogState.min_price = 4000000000;
        catalogState.max_price = '';
      } else {
        catalogState.min_price = '';
        catalogState.max_price = '';
      }
      catalogState.page = 1;
      fetchCars();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      catalogState.sort = e.target.value;
      catalogState.page = 1;
      fetchCars();
    });
  }

  if (queryFilter) {
    let debounceTimer;
    queryFilter.addEventListener('input', (e) => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        catalogState.q = e.target.value.trim();
        catalogState.page = 1;
        fetchCars();
      }, 300);
    });
  }
}

window.resetCatalogFilters = function() {
  catalogState.brand = '';
  catalogState.body = '';
  catalogState.fuel = '';
  catalogState.condition = '';
  catalogState.min_price = '';
  catalogState.max_price = '';
  catalogState.sort = 'featured';
  catalogState.q = '';
  catalogState.page = 1;

  ['#brandFilter', '#bodyFilter', '#fuelFilter', '#conditionFilter', '#priceFilter', '#queryFilter'].forEach(sel => {
    const el = document.querySelector(sel);
    if (el) el.value = '';
  });
  const sortSelect = document.querySelector('#sortSelect');
  if (sortSelect) sortSelect.value = 'featured';

  fetchCars();
};

/**
 * Fetch and Render Cars (9 cars per page with Pagination)
 */
async function fetchCars() {
  const gridContainer = document.querySelector('#carsGrid');
  const statusContainer = document.querySelector('#catalogStatusText');
  const paginationContainer = document.querySelector('#catalogPagination');

  if (!gridContainer) return;

  try {
    const res = await window.api.get('/api/cars', catalogState);
    const cars = res.cars || [];
    const total = Number(res.total) || cars.length;
    const page = Number(res.page) || catalogState.page;
    const limit = Number(res.limit) || catalogState.limit;
    const totalPages = Number(res.total_pages) || Math.ceil(total / limit) || 1;

    if (statusContainer) {
      const startIdx = total > 0 ? (page - 1) * limit + 1 : 0;
      const endIdx = Math.min(page * limit, total);
      statusContainer.innerHTML = `Hiển thị <strong>${startIdx}–${endIdx}</strong> trên tổng số <strong>${total}</strong> mẫu xe (${page}/${totalPages})`;
    }

    if (!cars || cars.length === 0) {
      gridContainer.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 60px 20px; background: var(--color-white); border-radius: var(--radius-md); border: var(--border-subtle);">
          <h3 style="font-size: 1.25rem; color: var(--color-navy); margin-bottom: 8px;">Không tìm thấy mẫu xe phù hợp</h3>
          <p style="color: var(--color-text-muted); margin-bottom: 20px;">Quý khách vui lòng điều chỉnh lại tiêu chí lọc hoặc đặt lại bộ lọc.</p>
          <button class="btn btn--primary btn--sm" onclick="resetCatalogFilters()">Đặt lại bộ lọc</button>
        </div>
      `;
      if (paginationContainer) paginationContainer.innerHTML = '';
      return;
    }

    cars.forEach(car => {
      carsCacheById[car.id] = car;
    });

    gridContainer.innerHTML = cars.map(car => renderCarCard(car)).join('');
    renderPagination(total, page, totalPages);
  } catch (err) {
    console.error('Error loading cars:', err);
  }
}

window.openBookingModalById = function(carId) {
  const car = carsCacheById[carId];
  if (window.openBookingModal) {
    window.openBookingModal(carId, car ? car.name : '');
  }
};

window.toggleCompareCarById = function(carId) {
  const car = carsCacheById[carId];
  if (window.toggleCompareCar && car) {
    window.toggleCompareCar(car.id, car.name, car.thumbnail || 'assets/placeholder-car.svg', car.price);
  }
};

/**
 * Render Single Car Card in Catalog Grid (Clean typography, no decorative emojis)
 */
function renderCarCard(car) {
  const isSelectedCompare = window.isCarSelectedInCompare && window.isCarSelectedInCompare(car.id);
  const conditionBadge = car.condition === 'new'
    ? `<span class="badge badge--new">Xe mới 100%</span>`
    : `<span class="badge badge--used">Đã qua sử dụng</span>`;
  const safeThumb = sanitizeCarUrl(car.thumbnail, 'assets/placeholder-car.svg');
  const carIdNum = Number(car.id) || 0;

  return `
    <article class="car-card" id="carCard-${carIdNum}">
      <div class="car-card-media" style="cursor: pointer;" onclick="openCarDetailModal(${carIdNum})" title="Bấm để xem Chi tiết xe &amp; Xoay 360°">
        <img
          src="${escCar(safeThumb)}"
          alt="${escCar(car.name)}"
          class="car-card-img"
          loading="lazy"
          onerror="this.src='assets/placeholder-car.svg'"
        />
        ${car.badge ? `<span class="badge badge--navy car-card-badge">${escCar(car.badge)}</span>` : ''}
        <div class="car-card-condition">${conditionBadge}</div>
        <div style="position: absolute; bottom: 10px; right: 10px; background: rgba(15, 23, 42, 0.84); color: #fff; padding: 4px 10px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.5px;">
          360° STUDIO
        </div>
      </div>
      <div class="car-card-body">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div class="car-card-brand">${escCar(car.brand || car.brand_name || 'MUCARDI')}</div>
          <div style="font-size: 0.78rem; color: #B45309; font-weight: 700;">Đánh giá: ${Number(car.rating_avg || 5).toFixed(1)}/5</div>
        </div>
        <h3 class="car-card-title" style="cursor: pointer;" onclick="openCarDetailModal(${carIdNum})">${escCar(car.name)}</h3>
        
        <div class="car-card-specs">
          <span class="spec-pill">${escCar(car.body_type)}</span>
          <span class="spec-pill">${escCar(car.fuel_type)}</span>
          <span class="spec-pill">Năm ${escCar(car.year)}</span>
          <span class="spec-pill">${Number(car.seats) || 5} chỗ</span>
        </div>

        <div class="car-card-footer" style="flex-direction: column; align-items: stretch; gap: 12px;">
          <div style="display: flex; justify-content: space-between; align-items: baseline;">
            <div class="car-price-block">
              <div class="price-label">Giá niêm yết</div>
              <div class="car-price">${formatVND(car.price)}</div>
            </div>
            ${car.original_price && car.original_price > car.price ? `
              <div style="font-size: 0.8rem; color: var(--color-text-light); text-decoration: line-through;">
                ${formatVND(car.original_price)}
              </div>
            ` : ''}
          </div>
          <div class="car-card-actions" style="display: grid; grid-template-columns: 1fr 1fr 1.25fr; gap: 6px;">
            <button
              class="btn btn--outline btn--sm"
              onclick="window.openBookingModalById(${carIdNum})"
              style="padding: 8px 6px; font-size: 0.8rem;"
            >
              Lái thử
            </button>
            <button
              class="btn btn--sm ${isSelectedCompare ? 'btn--tech' : 'btn--outline'}"
              data-compare-btn="true"
              onclick="window.toggleCompareCarById(${carIdNum})"
              style="padding: 8px 6px; font-size: 0.8rem;"
            >
              ${isSelectedCompare ? 'Đã chọn' : 'So sánh'}
            </button>
            <button
              class="btn btn--primary btn--sm"
              onclick="openCarDetailModal(${carIdNum})"
              style="padding: 8px 8px; font-size: 0.8rem;"
            >
              Chi tiết &amp; 360°
            </button>
          </div>
        </div>
      </div>
    </article>
  `;
}

function renderPagination(total, page, totalPages) {
  const container = document.querySelector('#catalogPagination');
  if (!container) return;

  if (totalPages <= 1) {
    container.innerHTML = '';
    return;
  }

  let html = '';
  html += `
    <button
      class="page-btn"
      ${page <= 1 ? 'disabled style="opacity: 0.45; cursor: not-allowed; padding: 0 14px; width: auto;"' : `onclick="goToCatalogPage(${page - 1})" style="padding: 0 14px; width: auto;"`}
    >
      Trang trước
    </button>
  `;

  for (let p = 1; p <= totalPages; p++) {
    html += `
      <button class="page-btn ${p === page ? 'active' : ''}" onclick="goToCatalogPage(${p})">
        ${p}
      </button>
    `;
  }

  html += `
    <button
      class="page-btn"
      ${page >= totalPages ? 'disabled style="opacity: 0.45; cursor: not-allowed; padding: 0 14px; width: auto;"' : `onclick="goToCatalogPage(${page + 1})" style="padding: 0 14px; width: auto;"`}
    >
      Trang sau
    </button>
  `;

  container.innerHTML = html;
}

window.goToCatalogPage = function(pageNumber) {
  catalogState.page = pageNumber;
  fetchCars();
  const catalogEl = document.querySelector('#inventory');
  if (catalogEl) {
    catalogEl.scrollIntoView({ behavior: 'smooth' });
  }
};

/**
 * =========================================================================
 * CAR DETAIL MODAL WITH EMBEDDED 3D 360° TURNTABLE STUDIO (FR03, F10, F11)
 * =========================================================================
 */
window.openCarDetailModal = async function(carId) {
  const modal = document.querySelector('#carDetailModal');
  const body = document.querySelector('#carDetailModalBody');
  if (!modal || !body) return;

  body.innerHTML = `
    <div style="text-align: center; padding: 64px 20px;">
      <p style="font-weight: 700; color: var(--color-navy);">Đang khởi tạo Showroom 360° &amp; Thông số kỹ thuật chi tiết...</p>
    </div>
  `;
  modal.classList.add('open');

  try {
    const res = await window.api.get(`/api/cars/${carId}`);
    const car = res.car || res;
    if (car && car.id) {
      carsCacheById[car.id] = car;
    }

    const groupedSpecs = {};
    if (Array.isArray(car.specs)) {
      car.specs.forEach(s => {
        const cat = s.category || 'Thông số chung';
        if (!groupedSpecs[cat]) groupedSpecs[cat] = [];
        groupedSpecs[cat].push(s);
      });
    }

    const modalTitle = document.querySelector('#carDetailModalTitle');
    if (modalTitle) {
      modalTitle.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
          <span class="badge badge--navy">${escCar(car.brand || car.brand_name || 'MUCARDI')}</span>
          <span>${escCar(car.name)}</span>
        </div>
      `;
    }

    const safeDetailThumb = sanitizeCarUrl(car.thumbnail, 'assets/placeholder-car.svg');
    const monthlyEst = formatVND(Math.round((Number(car.price) || 1000000000) * 0.7 / 60));
    const carIdNum = Number(car.id) || 1;

    body.innerHTML = `
      <div class="detail-360-master-grid" style="display: grid; grid-template-columns: 1.35fr 1fr; gap: 28px; align-items: start;">
        
        <!-- LEFT COLUMN: REAL PHOTOREALISTIC 360° STUDIO -->
        <div class="studio-container" style="border-radius: 14px; padding: 20px; background: linear-gradient(160deg, #0F172A 0%, #1B365D 100%); color: #fff;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.12);">
            <div>
              <div style="font-size: 0.74rem; text-transform: uppercase; letter-spacing: 1.5px; color: #93C5FD; font-weight: 800;">
                SHOWROOM 360° THỰC TẾ
              </div>
              <div id="studioAngleNameLabel" style="font-size: 0.92rem; font-weight: 700; color: #F8FAFC; margin-top: 2px;">
                0° — Góc nghiêng trước
              </div>
            </div>
            <div class="studio-view-toggle" style="display: flex; gap: 4px; background: rgba(255,255,255,0.08); padding: 4px; border-radius: 8px;">
              <button type="button" class="studio-view-btn active" id="btnViewExterior" onclick="switchStudioView('exterior')">
                Xoay 360°
              </button>
              <button type="button" class="studio-view-btn" id="btnViewPhoto" onclick="switchStudioView('photo')">
                Ảnh thực tế
              </button>
              <button type="button" class="studio-view-btn" id="btnViewInterior" onclick="switchStudioView('interior')">
                Nội thất 360°
              </button>
            </div>
          </div>

          <!-- 360 Viewport Area -->
          <div
            class="studio-viewport"
            id="studioViewport"
            style="position: relative; height: 390px; background: radial-gradient(ellipse at 50% 72%, #E2E8F0 0%, #CBD5E1 42%, #1E293B 100%); border-radius: 10px; overflow: hidden; cursor: grab; user-select: none; display: flex; align-items: center; justify-content: center; border: 1px solid rgba(255,255,255,0.14);"
          >
            <!-- 1. REAL PHOTOREALISTIC 360° CAR TURNTABLE -->
            <div id="studioExteriorView" style="display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; position: relative;">
              <div style="position: absolute; top: 12px; left: 12px; right: 12px; display: flex; justify-content: space-between; align-items: center; z-index: 5; pointer-events: none;">
                <div style="background: rgba(15, 23, 42, 0.72); color: #F8FAFC; padding: 5px 12px; border-radius: 6px; font-size: 0.76rem; font-weight: 600;">
                  Kéo chuột sang trái / phải để xoay 360°
                </div>
                <span class="badge badge--navy" id="studioAngleDisplay" style="font-size: 0.84rem; padding: 5px 11px; background: rgba(15, 23, 42, 0.82); color: #fff; font-weight: 800;">0°</span>
              </div>

              <!-- Studio turntable floor ring -->
              <div style="position: absolute; bottom: 26px; width: 78%; height: 64px; border-radius: 50%; background: radial-gradient(ellipse at center, rgba(15,23,42,0.28) 0%, rgba(15,23,42,0.08) 58%, transparent 74%); border: 1px solid rgba(255,255,255,0.45); pointer-events: none;"></div>

              <button
                type="button"
                onclick="stepStudioAngle(-22.5)"
                title="Xoay trái"
                style="position: absolute; left: 12px; z-index: 6; width: 38px; height: 38px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.3); background: rgba(15,23,42,0.68); color: #fff; font-size: 1.15rem; cursor: pointer;"
              >
                ‹
              </button>

              <img
                id="studioReal360Img"
                src="${escCar(safeDetailThumb)}"
                alt="${escCar(car.name)}"
                draggable="false"
                style="position: relative; z-index: 3; max-width: 90%; max-height: 310px; object-fit: contain; transition: transform 0.25s ease; filter: drop-shadow(0 18px 22px rgba(15, 23, 42, 0.35)); pointer-events: none;"
                onerror="this.src='${escCar(safeDetailThumb)}'"
              />

              <button
                type="button"
                onclick="stepStudioAngle(22.5)"
                title="Xoay phải"
                style="position: absolute; right: 12px; z-index: 6; width: 38px; height: 38px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.3); background: rgba(15,23,42,0.68); color: #fff; font-size: 1.15rem; cursor: pointer;"
              >
                ›
              </button>
            </div>

            <!-- 2. CLEAN REAL PHOTO GALLERY VIEW (No 360 text overlay!) -->
            <div id="studioPhotoView" style="display: none; flex-direction: column; align-items: center; justify-content: space-between; width: 100%; height: 100%; background: #F1F5F9; padding: 14px;">
              <div style="flex: 1; display: flex; align-items: center; justify-content: center; width: 100%; overflow: hidden;">
                <img
                  src="${escCar(safeDetailThumb)}"
                  alt="${escCar(car.name)}"
                  id="studioCarImg"
                  style="max-width: 96%; max-height: 270px; object-fit: contain; border-radius: 8px; filter: drop-shadow(0 10px 18px rgba(15,23,42,0.18));"
                  onerror="this.src='assets/placeholder-car.svg'"
                />
              </div>
              <div id="studioPhotoThumbs" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; width: 100%; margin-top: 10px;"></div>
            </div>

            <!-- 3. REAL INTERACTIVE INTERIOR 360° PANORAMA VIEW -->
            <div id="studioInteriorView" style="display: none; width: 100%; height: 100%; position: relative; background: #090D16;"></div>
          </div>

          <!-- Clean 360 Tool Controls (No cluttered subtitle buttons!) -->
          <div id="studioExteriorControls" style="margin-top: 14px;">
            <div style="background: rgba(255,255,255,0.07); padding: 12px 16px; border-radius: 8px; margin-bottom: 12px;">
              <input
                type="range"
                id="studioAngleSlider"
                min="0"
                max="359"
                step="1"
                value="0"
                oninput="window.setStudioAngle(this.value)"
                style="width: 100%; accent-color: #38BDF8; cursor: ew-resize; height: 7px;"
              />
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
              <div class="color-swatches" style="display: flex; align-items: center; gap: 10px;">
                <span style="font-size: 0.8rem; color: #CBD5E1; font-weight: 600;">Màu sơn:</span>
                <div class="swatch-group" style="display: flex; gap: 6px;">
                  <button type="button" class="swatch-btn active" data-color="Xanh Navy" style="background-color: #1B365D;" onclick="changeStudioColor('Xanh Navy', '#1B365D')" title="Xanh Navy"></button>
                  <button type="button" class="swatch-btn" data-color="Bạc Kim Loại" style="background-color: #C0C0C0;" onclick="changeStudioColor('Bạc Kim Loại', '#C0C0C0')" title="Bạc Kim Loại"></button>
                  <button type="button" class="swatch-btn" data-color="Trắng Ngọc Trai" style="background-color: #E9E7DF;" onclick="changeStudioColor('Trắng Ngọc Trai', '#E9E7DF')" title="Trắng Ngọc Trai"></button>
                  <button type="button" class="swatch-btn" data-color="Đỏ Pha Lê" style="background-color: #9F1825;" onclick="changeStudioColor('Đỏ Pha Lê', '#9F1825')" title="Đỏ Pha Lê"></button>
                  <button type="button" class="swatch-btn" data-color="Đen Huyền Bí" style="background-color: #1A1D20;" onclick="changeStudioColor('Đen Huyền Bí', '#1A1D20')" title="Đen Huyền Bí"></button>
                </div>
                <span id="studioActiveColorLabel" style="font-size: 0.82rem; color: #93C5FD; font-weight: 700;">${escCar(car.color || 'Xanh Navy')}</span>
              </div>

              <div style="display: flex; gap: 8px;">
                <button type="button" class="btn btn--outline-white btn--sm" id="btnStudioZoom" onclick="toggleStudioZoom()">
                  Phóng to (1.2x)
                </button>
                <button type="button" class="btn btn--outline-white btn--sm" id="btnAutoSpin" onclick="toggleStudioAutoSpin()">
                  Tự động xoay 360°
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- RIGHT COLUMN: CAR OVERVIEW, ACTIONS & MULTI-TIER SPECS -->
        <div>
          <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 20px; margin-bottom: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span style="font-size: 0.78rem; font-weight: 800; color: var(--color-text-muted); text-transform: uppercase;">
                GIÁ NIÊM YẾT CHÍNH HÃNG
              </span>
              <span class="badge ${car.condition === 'new' ? 'badge--new' : 'badge--used'}">
                ${car.condition === 'new' ? 'Xe mới 100%' : `Đã qua sử dụng (${Number(car.mileage || 0).toLocaleString('vi-VN')} km)`}
              </span>
            </div>

            <div style="display: flex; align-items: baseline; gap: 12px; margin-bottom: 6px;">
              <div style="font-size: 1.8rem; font-weight: 900; color: var(--color-navy);">${formatVND(car.price)}</div>
              ${car.original_price && car.original_price > car.price ? `
                <div style="font-size: 0.92rem; color: #94A3B8; text-decoration: line-through;">${formatVND(car.original_price)}</div>
              ` : ''}
            </div>

            <div style="font-size: 0.83rem; color: #059669; font-weight: 700; margin-bottom: 14px;">
              Trả góp ước tính từ <strong>${monthlyEst}/tháng</strong> • Tồn kho sẵn giao: ${Number(car.stock_quantity) || 5} xe
            </div>

            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-bottom: 14px;">
              <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #E2E8F0; font-size: 0.82rem;">
                <span style="color: var(--color-text-muted);">Kiểu dáng:</span> <strong>${escCar(car.body_type)} (${Number(car.seats) || 5} chỗ)</strong>
              </div>
              <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #E2E8F0; font-size: 0.82rem;">
                <span style="color: var(--color-text-muted);">Nhiên liệu:</span> <strong>${escCar(car.fuel_type)}</strong>
              </div>
              <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #E2E8F0; font-size: 0.82rem;">
                <span style="color: var(--color-text-muted);">Hộp số:</span> <strong>${escCar(car.transmission || 'Tự động')}</strong>
              </div>
              <div style="background: #fff; padding: 8px 12px; border-radius: 6px; border: 1px solid #E2E8F0; font-size: 0.82rem;">
                <span style="color: var(--color-text-muted);">Năm sản xuất:</span> <strong>${escCar(car.year)}</strong>
              </div>
            </div>

            <p style="font-size: 0.88rem; color: var(--color-text-muted); line-height: 1.55; margin-bottom: 16px;">
              ${escCar(car.description || 'Mẫu xe cao cấp được phân phối chính hãng tại hệ thống Showroom Mucardi — đạt chuẩn kiểm định 176 hạng mục kỹ thuật.')}
            </p>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <button type="button" class="btn btn--primary btn--sm" onclick="closeCarDetailModal(); window.openBookingModalById(${carIdNum});">
                Đặt lịch lái thử
              </button>
              <button type="button" class="btn btn--tech btn--sm" onclick="window.quickCreateOrderForCar(${carIdNum})">
                Đặt cọc giữ xe
              </button>
              <button type="button" class="btn btn--outline btn--sm" onclick="window.toggleCompareCarById(${carIdNum}); closeCarDetailModal(); document.querySelector('#compareSection')?.scrollIntoView({behavior:'smooth'});">
                Đưa vào So sánh
              </button>
              <button type="button" class="btn btn--outline btn--sm" onclick="closeCarDetailModal(); prefillLoanWithCarPrice(${Number(car.price) || 0}, ${carIdNum});">
                Tính dự toán trả góp
              </button>
            </div>
          </div>

          <div style="max-height: 360px; overflow-y: auto; padding-right: 4px;">
            <h4 style="font-weight: 800; color: var(--color-navy); font-size: 1.02rem; margin-bottom: 12px;">
              Bảng Thông Số Kỹ Thuật Chi Tiết
            </h4>
            ${Object.keys(groupedSpecs).length > 0 ? Object.entries(groupedSpecs).map(([category, specs]) => `
              <div class="spec-category-block" style="margin-bottom: 12px;">
                <div class="spec-category-title">${escCar(category)}</div>
                <table class="spec-sheet-table">
                  <tbody>
                    ${specs.map(s => `
                      <tr>
                        <td>${escCar(s.spec_name)}</td>
                        <td class="${s.is_highlight ? 'spec-highlighted-pill' : ''}">
                          ${escCar(s.spec_value)} ${escCar(s.unit || '')}
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `).join('') : '<p style="color: var(--color-text-muted);">Đang cập nhật dữ liệu thông số kỹ thuật...</p>'}
          </div>
        </div>
      </div>

      <!-- Reviews & Ratings Section (FR08) -->
      <div id="carReviewsContainer" class="car-reviews-container" style="margin-top: 28px; border-top: 1px solid var(--color-border); padding-top: 24px;"></div>
    `;

    if (typeof window.mountCarDetail360Studio === 'function') {
      window.mountCarDetail360Studio(car);
    }

    if (typeof window.loadCarReviews === 'function') {
      window.loadCarReviews(car.id, car.name);
    }
  } catch (err) {
    body.innerHTML = `
      <div style="padding: 30px; text-align: center; color: var(--color-crimson);">
        <p>Lỗi tải thông tin xe: ${escCar(err.message)}</p>
      </div>
    `;
  }
};

window.closeCarDetailModal = function() {
  const modal = document.querySelector('#carDetailModal');
  if (modal) {
    modal.classList.remove('open');
  }
};

window.quickCreateOrderForCar = async function(carId) {
  const car = carsCacheById[carId];
  if (!car) return;

  const user = window.api.getUser();
  const token = window.api.getToken();
  if (!user || !token) {
    closeCarDetailModal();
    window.api.showToast('Vui lòng đăng nhập tài khoản trước khi đặt cọc giữ xe!', 'info');
    window.openAuthModal('login');
    return;
  }

  try {
    const res = await window.api.post('/api/orders', {
      items: [{ car_id: car.id, quantity: 1, price: car.price }],
      payment_method: 'bank_transfer',
      shipping_address: 'Showroom Mucardi Hà Nội - Nhận xe trực tiếp',
      customer_name: user.full_name || 'Khách hàng VIP',
      customer_phone: user.phone || '0987654321',
      customer_email: user.email
    });
    const orderCode = res.order_code || (res.order && res.order.order_code) || 'ORD-MUCARDI';
    window.api.showToast(`Đặt cọc thành công mẫu xe ${car.name}! Mã đơn hàng: ${orderCode}`, 'success');
  } catch (err) {
    window.api.showToast(err.message, 'error');
  }
};
