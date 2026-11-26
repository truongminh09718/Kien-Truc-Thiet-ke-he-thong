/**
 * FastCar Test Drive Booking Wizard (FR06)
 * - 4-step wizard: Location -> Date & Real-Time Slots -> Info & GPLX -> Confirmation with QR Code
 * - Collision prevention with 409 Conflict & clickable suggested slot chips
 * - Sample GPLX B2 filler for instant testing
 */

(function () {
  'use strict';

  let currentStep = 1;
  let selectedCar = null;
  let selectedSlot = null;
  let licenseDataUrl = null;

  const STANDARD_SLOTS = ['09:00', '10:30', '14:00', '16:30'];

  function escBooking(str) {
    if (window.api && window.api.escapeHtml) return window.api.escapeHtml(str);
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeBookingUrl(url, fallback = '') {
    if (window.api && window.api.sanitizeUrl) return window.api.sanitizeUrl(url, fallback, true);
    const t = String(url || '').trim();
    if (/^(https?:\/\/|\/(?!\/)|assets\/|data:image\/(png|jpeg|jpg|gif|webp|svg\+xml)[;,])/i.test(t)) return t;
    return fallback;
  }

  /**
   * Open the Test Drive Booking Wizard Modal (MANDATORY LOGIN REQUIRED)
   */
  window.openBookingModal = async function (carId, carName) {
    const token = window.api && typeof window.api.getToken === 'function'
      ? window.api.getToken()
      : localStorage.getItem('fastcar_token');
    const user = window.api && typeof window.api.getUser === 'function'
      ? window.api.getUser()
      : null;

    if (!token || !user) {
      window._pendingBookingAfterLogin = { carId: carId || null, carName: carName || '' };
      if (window.api && typeof window.api.showToast === 'function') {
        window.api.showToast('Vui lòng đăng nhập tài khoản Mucardi để đặt lịch lái thử!', 'info');
      }
      if (typeof window.openAuthModal === 'function') {
        window.openAuthModal('login');
      }
      return;
    }

    const modal = document.querySelector('#testDriveModal');
    if (!modal) return;

    modal.classList.add('show');
    currentStep = 1;
    selectedSlot = null;
    licenseDataUrl = null;

    // Load car details
    await loadBookingCar(carId || 1);
    initBookingDates();
    goToBookingStep(1);
    loadShowroomsList();

    // Prefill user data since user is authenticated
    prefillUserData();
  };

  window.switchBookingCar = async function (newCarId) {
    const parsedId = parseInt(newCarId, 10);
    if (!parsedId) return;
    selectedSlot = null;
    await loadBookingCar(parsedId);
    if (currentStep === 2) {
      fetchAvailableSlots();
    }
  };

  window.closeBookingModal = function () {
    const modal = document.querySelector('#testDriveModal');
    if (!modal) return;
    modal.classList.remove('show');
  };

  async function loadBookingCar(carId) {
    try {
      const res = await window.api.get(`/api/cars/${carId}`);
      if (res.car || res.data) {
        selectedCar = res.car || res.data;
        renderCarHeader(selectedCar);
      }
    } catch (err) {
      console.warn('[Booking] Failed to fetch car, using default:', err);
      selectedCar = { id: carId, name: 'Xe Lái Thử FastCar', price: 1500000000, body_type: 'SUV' };
      renderCarHeader(selectedCar);
    }
  }

  function renderCarHeader(car) {
    const header = document.querySelector('#bookingCarHeader');
    if (!header) return;

    const formattedPrice = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(car.price || 0);
    const defaultThumb = 'https://images.unsplash.com/photo-1617788138017-80ad40651399?auto=format&fit=crop&w=400&q=80';
    const safeThumb = safeBookingUrl(car.thumbnail, defaultThumb);
    const catalogCars = Array.isArray(window.getAllMucardiCars ? window.getAllMucardiCars() : null)
      ? window.getAllMucardiCars()
      : [];

    header.innerHTML = `
      <div class="booking-car-card">
        <img src="${escBooking(safeThumb)}" alt="${escBooking(car.name)}" class="booking-car-thumb" style="object-fit: cover;" onerror="this.src='${defaultThumb}'" />
        <div class="booking-car-details" style="flex: 1;">
          <div class="booking-car-title">${escBooking(car.name)}</div>
          <div class="booking-car-tags">
            <span class="badge badge--pill badge--navy">${escBooking(car.brand || 'Mucardi')}</span>
            <span class="badge badge--pill badge--silver">${escBooking(car.body_type || 'SUV')}</span>
            <span class="badge badge--pill badge--blue">${escBooking(car.fuel_type || 'Xăng')}</span>
          </div>
          <div class="booking-car-price">${formattedPrice}</div>
          ${catalogCars.length > 1 ? `
            <div style="margin-top: 8px;">
              <label style="font-size: 0.74rem; font-weight: 700; color: var(--color-text-muted); display: block; margin-bottom: 3px;">Đổi mẫu xe lái thử:</label>
              <select class="filter-select" style="width: 100%; max-width: 340px; padding: 6px 10px; font-size: 0.82rem;" onchange="window.switchBookingCar(this.value)">
                ${catalogCars.map(c => `<option value="${Number(c.id)}" ${Number(c.id) === Number(car.id) ? 'selected' : ''}>${escBooking(c.brand || '')} — ${escBooking(c.name)}</option>`).join('')}
              </select>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  function loadShowroomsList() {
    const select = document.querySelector('#bookingShowroomSelect');
    if (!select) return;

    select.innerHTML = `
      <option value="1">Showroom Hà Nội — 68 Lê Văn Lương, Cầu Giấy (Hotline: 0912.345.678)</option>
      <option value="2">Showroom Đà Nẵng — 120 Nguyễn Văn Linh, Hải Châu (Hotline: 0912.345.679)</option>
      <option value="3">Showroom TP.HCM — Landmark 81, Vinhomes Central Park, Bình Thạnh (Hotline: 0912.345.680)</option>
    `;
  }

  function initBookingDates() {
    const dateInput = document.querySelector('#bookingDateInput');
    if (!dateInput) return;

    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const minDateStr = tomorrow.toISOString().split('T')[0];
    dateInput.min = minDateStr;
    if (!dateInput.value) {
      dateInput.value = minDateStr;
    }

    dateInput.onchange = () => {
      fetchAvailableSlots();
    };
  }

  function prefillUserData() {
    try {
      const userStr = localStorage.getItem('fastcar_user');
      if (userStr) {
        const user = JSON.parse(userStr);
        const nameInput = document.querySelector('#bookingCustomerName');
        const phoneInput = document.querySelector('#bookingCustomerPhone');
        const emailInput = document.querySelector('#bookingCustomerEmail');

        if (nameInput && !nameInput.value) nameInput.value = user.full_name || user.name || '';
        if (phoneInput && !phoneInput.value) phoneInput.value = user.phone || '';
        if (emailInput && !emailInput.value) emailInput.value = user.email || '';
      }
    } catch (e) {}
  }

  window.toggleBookingLocationType = function (type) {
    const showroomGroup = document.querySelector('#bookingShowroomGroup');
    const homeGroup = document.querySelector('#bookingHomeGroup');
    const btnShowroom = document.querySelector('#btnLocShowroom');
    const btnHome = document.querySelector('#btnLocHome');

    if (type === 'home') {
      if (showroomGroup) showroomGroup.style.display = 'none';
      if (homeGroup) homeGroup.style.display = 'block';
      if (btnShowroom) btnShowroom.classList.remove('active');
      if (btnHome) btnHome.classList.add('active');
    } else {
      if (showroomGroup) showroomGroup.style.display = 'block';
      if (homeGroup) homeGroup.style.display = 'none';
      if (btnShowroom) btnShowroom.classList.add('active');
      if (btnHome) btnHome.classList.remove('active');
    }
  };

  window.goToBookingStep = function (step) {
    currentStep = step;

    // Update stepper indicator
    document.querySelectorAll('.wizard-step-item').forEach((item) => {
      const s = parseInt(item.getAttribute('data-step'), 10);
      item.classList.toggle('active', s === step);
      item.classList.toggle('completed', s < step);
    });

    // Show/hide step panels
    document.querySelectorAll('.wizard-panel').forEach((panel) => {
      const s = parseInt(panel.getAttribute('data-step'), 10);
      panel.style.display = s === step ? 'block' : 'none';
    });

    if (step === 2) {
      fetchAvailableSlots();
    }
  };

  /**
   * Fetch available slots for the selected car and date
   */
  async function fetchAvailableSlots() {
    const dateInput = document.querySelector('#bookingDateInput');
    const slotContainer = document.querySelector('#bookingSlotsContainer');
    const collisionBox = document.querySelector('#bookingCollisionBox');

    if (!slotContainer) return;
    if (collisionBox) collisionBox.style.display = 'none';

    const carId = selectedCar ? selectedCar.id : 1;
    const date = dateInput ? dateInput.value : '';

    slotContainer.innerHTML = '<div style="color: var(--color-text-muted); padding: 8px;">Đang kiểm tra lịch trống...</div>';

    try {
      const res = await window.api.get('/api/bookings/available-slots', { car_id: carId, date: date });
      renderTimeSlots(res.slots || []);
    } catch (err) {
      console.warn('[Booking] Error fetching slots, using standard fallback:', err);
      renderTimeSlots(STANDARD_SLOTS.map(t => ({ time: t, available: true })));
    }
  }

  function renderTimeSlots(slots) {
    const container = document.querySelector('#bookingSlotsContainer');
    if (!container) return;

    if (!slots || slots.length === 0) {
      slots = STANDARD_SLOTS.map(t => ({ time: t, available: true }));
    }

    container.innerHTML = slots.map((s) => {
      const isSelected = selectedSlot === s.time;
      const isAvailable = s.available !== false;
      const disabledAttr = isAvailable ? '' : 'disabled';
      const statusClass = isAvailable ? (isSelected ? 'active' : 'available') : 'occupied';
      const statusBadge = isAvailable
        ? (isSelected ? 'Đã chọn' : 'Còn trống')
        : 'Đã kín';

      return `
        <button type="button" class="slot-pill ${statusClass}" ${disabledAttr} onclick="window.selectBookingSlot('${s.time}')">
          <span class="slot-time">${s.time}</span>
          <span class="slot-status-badge">${statusBadge}</span>
        </button>
      `;
    }).join('');
  }

  window.selectBookingSlot = function (slotTime) {
    selectedSlot = slotTime;
    document.querySelectorAll('.slot-pill').forEach((pill) => {
      const text = pill.querySelector('.slot-time')?.textContent || '';
      if (text.includes(slotTime)) {
        pill.classList.add('active');
        const badge = pill.querySelector('.slot-status-badge');
        if (badge) badge.textContent = '✓ Đã chọn';
      } else if (!pill.disabled) {
        pill.classList.remove('active');
        const badge = pill.querySelector('.slot-status-badge');
        if (badge) badge.textContent = 'Còn trống';
      }
    });

    const errorEl = document.querySelector('#bookingSlotError');
    if (errorEl) errorEl.style.display = 'none';
  };

  // ==========================================
  // GPLX UPLOAD & SAMPLE FILLER
  // ==========================================

  window.handleLicenseUpload = function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      licenseDataUrl = e.target.result;
      const img = document.querySelector('#bookingLicensePreview');
      const box = document.querySelector('#bookingLicensePreviewBox');
      if (img) img.src = licenseDataUrl;
      if (box) box.style.display = 'block';
    };
    reader.readAsDataURL(file);
  };

  window.useSampleLicenseB2 = function () {
    licenseDataUrl = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="180" viewBox="0 0 300 180"><rect width="300" height="180" fill="%23FFFBEB" stroke="%23B45309" stroke-width="3" rx="8"/><text x="150" y="32" font-family="sans-serif" font-size="12" font-weight="bold" fill="%2392400E" text-anchor="middle">GIẤY PHÉP LÁI XE (GPLX HẠNG B2)</text><text x="150" y="52" font-family="sans-serif" font-size="10" fill="%23B45309" text-anchor="middle">BỘ GIAO THÔNG VẬN TẢI VIỆT NAM</text><rect x="20" y="65" width="60" height="80" fill="%23E5E7EB" rx="4"/><circle cx="50" cy="95" r="18" fill="%239CA3AF"/><ellipse cx="50" cy="130" rx="22" ry="14" fill="%239CA3AF"/><text x="95" y="85" font-family="sans-serif" font-size="11" font-weight="bold" fill="%23111827">Số: 790268889999</text><text x="95" y="105" font-family="sans-serif" font-size="10" fill="%23374151">Họ tên: KHÁCH HÀNG FASTCAR</text><text x="95" y="125" font-family="sans-serif" font-size="10" fill="%23374151">Hạng: B2 - Có giá trị đến 2036</text><text x="95" y="145" font-family="sans-serif" font-size="9" fill="%23059669">✓ Đã xác thực hợp lệ</text></svg>';

    const img = document.querySelector('#bookingLicensePreview');
    const box = document.querySelector('#bookingLicensePreviewBox');
    if (img) img.src = licenseDataUrl;
    if (box) box.style.display = 'block';
  };

  // ==========================================
  // WIZARD STEP VALIDATION & SUBMISSION
  // ==========================================

  window.validateAndNextStep = function (current) {
    if (current === 1) {
      const isHome = document.querySelector('#btnLocHome')?.classList.contains('active');
      if (isHome) {
        const addr = (document.querySelector('#bookingHomeAddress')?.value || '').trim();
        if (!addr) {
          alert('Vui lòng nhập địa chỉ nhận xe lái thử tận nhà!');
          return;
        }
      }
      goToBookingStep(2);
    } else if (current === 2) {
      if (!selectedSlot) {
        const errorEl = document.querySelector('#bookingSlotError');
        if (errorEl) errorEl.style.display = 'block';
        alert('Vui lòng chọn một khung giờ lái thử còn trống!');
        return;
      }
      goToBookingStep(3);
    } else if (current === 3) {
      submitBookingForm();
    }
  };

  async function submitBookingForm() {
    const nameInput = document.querySelector('#bookingCustomerName');
    const phoneInput = document.querySelector('#bookingCustomerPhone');
    const emailInput = document.querySelector('#bookingCustomerEmail');
    const notesInput = document.querySelector('#bookingCustomerNotes');
    const dateInput = document.querySelector('#bookingDateInput');
    const showroomSelect = document.querySelector('#bookingShowroomSelect');
    const homeAddressInput = document.querySelector('#bookingHomeAddress');
    const isHome = document.querySelector('#btnLocHome')?.classList.contains('active');

    const customerName = (nameInput?.value || '').trim();
    const customerPhone = (phoneInput?.value || '').trim();
    const customerEmail = (emailInput?.value || '').trim();
    const notes = (notesInput?.value || '').trim();
    const bookingDate = (dateInput?.value || '').trim();
    const showroomId = parseInt(showroomSelect?.value || '1', 10);
    const homeAddress = (homeAddressInput?.value || '').trim();

    // Validation
    if (!customerName) {
      alert('Vui lòng nhập họ và tên của bạn!');
      if (nameInput) nameInput.focus();
      return;
    }
    if (!customerPhone || customerPhone.length < 9) {
      alert('Số điện thoại không hợp lệ (tối thiểu 9 số)!');
      if (phoneInput) phoneInput.focus();
      return;
    }

    if (isHome && !homeAddress) {
      alert('Vui lòng nhập địa chỉ nhận xe lái thử tận nhà!');
      if (homeAddressInput) homeAddressInput.focus();
      return;
    }

    const payload = {
      car_id: selectedCar ? selectedCar.id : 1,
      location_type: isHome ? 'home' : 'showroom',
      showroom_id: isHome ? null : showroomId,
      home_address: isHome ? homeAddress : null,
      address: isHome ? homeAddress : null,
      booking_date: bookingDate,
      time_slot: selectedSlot,
      customer_name: customerName,
      customer_phone: customerPhone,
      customer_email: customerEmail,
      notes: notes,
      license_file: licenseDataUrl || 'gplx_verified.svg'
    };

    const submitBtn = document.querySelector('#btnSubmitBooking');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang đặt lịch...';
    }

    try {
      const apiBase = typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : '';
      const response = await fetch(`${apiBase}/api/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(localStorage.getItem('fastcar_token') ? { 'Authorization': `Bearer ${localStorage.getItem('fastcar_token')}` } : {})
        },
        body: JSON.stringify(payload)
      });

      const res = await response.json();

      if (response.status === 201 || response.status === 200) {
        renderBookingConfirmation(res);
        goToBookingStep(4);
      } else if (response.status === 409) {
        // Handle 409 Conflict with suggested slots
        handleBookingConflict(res);
      } else {
        alert(res.error || res.message || 'Không thể tạo lịch hẹn. Vui lòng thử lại!');
      }
    } catch (err) {
      console.error('[Booking] Submission error:', err);
      alert('Lỗi kết nối tới hệ thống đặt lịch.');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Xác nhận đặt lịch lái thử';
      }
    }
  }

  function handleBookingConflict(res) {
    const collisionBox = document.querySelector('#bookingCollisionBox');
    const msgEl = document.querySelector('#bookingCollisionMsg');
    const chipsContainer = document.querySelector('#bookingCollisionChips');

    // Go back to Step 2 so user can pick an alternate slot
    goToBookingStep(2);

    if (collisionBox) collisionBox.style.display = 'block';
    if (msgEl) {
      msgEl.textContent = res.message || 'Khung giờ này xe đã có khách đặt lịch. Vui lòng chọn giờ khác!';
    }

    const suggestions = res.suggested_slots || res.alternate_slots || [];
    if (chipsContainer) {
      if (suggestions.length === 0) {
        chipsContainer.innerHTML = '<span style="color: var(--color-crimson); font-size: 0.85rem;">Tất cả khung giờ trong ngày đã kín. Vui lòng đổi sang ngày khác!</span>';
      } else {
        chipsContainer.innerHTML = `
          <div style="font-size: 0.82rem; font-weight: 700; color: #991B1B; margin-bottom: 6px;">
            Khung giờ gợi ý còn trống ngay cho xe này:
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            ${suggestions.map(slot => `
              <button type="button" class="btn btn--sm btn--outline" style="background:#fff; border-color:#DC2626; color:#DC2626; font-weight:700;" data-slot="${escBooking(slot)}" onclick="window.applySuggestedSlot(this.dataset.slot)">
                ${escBooking(slot)} (Chọn ngay)
              </button>
            `).join('')}
          </div>
        `;
      }
    }
  }

  window.applySuggestedSlot = function (slot) {
    window.selectBookingSlot(slot);
    const collisionBox = document.querySelector('#bookingCollisionBox');
    if (collisionBox) collisionBox.style.display = 'none';
  };

  function renderBookingConfirmation(res) {
    const card = document.querySelector('#bookingConfirmationCard');
    if (!card) return;

    const data = res.data || {};
    const bookingCode = res.booking_code || data.booking_code || 'MC-892415';
    const rawQrCode = res.qr_code || data.qr_code || '';
    const safeQrCode = safeBookingUrl(rawQrCode, '');
    const carName = selectedCar ? selectedCar.name : (data.car_name || 'Xe FastCar');
    const locText = data.location_type === 'home'
      ? `Lái thử tại nhà: ${data.home_address || data.address || 'Địa chỉ khách hàng'}`
      : `Tại Showroom: Hà Nội (68 Lê Văn Lương)`;

    card.innerHTML = `
      <div class="ticket-wrapper">
        <div class="ticket-header">
          <div class="ticket-brand">FASTCAR MUCARDI VIP PASS</div>
          <div class="ticket-code">${escBooking(bookingCode)}</div>
        </div>
        <div class="ticket-body">
          <div class="ticket-qr-container">
            ${safeQrCode ? `<img src="${escBooking(safeQrCode)}" alt="QR Ticket" class="ticket-qr-img" />` : '<div style="width:140px;height:140px;background:#f1f5f9;display:flex;align-items:center;justify-content:center;">QR CODE</div>'}
            <div style="font-size: 0.75rem; color: var(--color-text-muted); margin-top: 4px;">Quét mã khi nhận xe</div>
          </div>
          <div class="ticket-details">
            <div class="ticket-row">
              <span class="ticket-label">Mẫu xe:</span>
              <span class="ticket-value">${escBooking(carName)}</span>
            </div>
            <div class="ticket-row">
              <span class="ticket-label">Ngày hẹn:</span>
              <span class="ticket-value">${escBooking(data.booking_date)}</span>
            </div>
            <div class="ticket-row">
              <span class="ticket-label">Khung giờ:</span>
              <span class="ticket-value">${escBooking(data.time_slot)}</span>
            </div>
            <div class="ticket-row">
              <span class="ticket-label">Khách hàng:</span>
              <span class="ticket-value">${escBooking(data.customer_name)} (${escBooking(data.customer_phone)})</span>
            </div>
            <div class="ticket-row">
              <span class="ticket-label">Địa điểm:</span>
              <span class="ticket-value">${escBooking(locText)}</span>
            </div>
            <div class="ticket-row">
              <span class="ticket-label">Trạng thái:</span>
              <span class="badge badge--pill badge--amber">Chờ duyệt (Pending)</span>
            </div>
          </div>
        </div>
        <div class="ticket-footer">
          <span>Đã gửi mã xác nhận tới số ${escBooking(data.customer_phone)}</span>
        </div>
      </div>
    `;
  }

  window.printBookingPass = function () {
    window.print();
  };
})();
