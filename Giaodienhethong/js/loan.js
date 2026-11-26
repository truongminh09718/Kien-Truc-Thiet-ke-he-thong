/**
 * Mucardi — Bảng Dự Toán Vay Mua Xe Trả Góp Theo Mẫu Xe (F12)
 * - Bắt buộc / Cho phép chọn mẫu xe cụ thể từ danh mục xe Mucardi
 * - Tự động đồng bộ giá niêm yết của mẫu xe đã chọn và tính toán chi tiết dư nợ giảm dần
 */

const loanState = {
  selectedCarId: null,
  selectedCarName: '',
  price: 0,
  downPercent: 30,
  termYears: 5,
  annualRate: 6.9,
  activeBank: 'TPBank',
  carsList: []
};

document.addEventListener('DOMContentLoaded', () => {
  initLoanCalculator();
});

async function initLoanCalculator() {
  setupLoanListeners();
  await loadCarsIntoLoanSelector();
  calculateAndRenderLoan();
}

async function loadCarsIntoLoanSelector() {
  let list = [];
  try {
    const res = await window.api.get('/api/cars', { page: 1, limit: 50 });
    list = res.cars || [];
  } catch (e) {
    list = window.MUCARDI_FALLBACK_CARS || [];
  }
  if (!list.length && window.MUCARDI_FALLBACK_CARS) {
    list = window.MUCARDI_FALLBACK_CARS;
  }
  loanState.carsList = list;
  window.populateLoanCarSelector(list);
}

window.populateLoanCarSelector = function(carsList) {
  const sel = document.querySelector('#loanCarSelect');
  if (!sel || !Array.isArray(carsList)) return;

  loanState.carsList = carsList;
  const esc = (v) => (window.api && window.api.escapeHtml) ? window.api.escapeHtml(v) : String(v ?? '');

  let html = '<option value="">-- Chọn mẫu xe cần dự toán trả góp --</option>';
  carsList.forEach(c => {
    const pStr = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(c.price || 0);
    html += `<option value="${Number(c.id)}" data-price="${Number(c.price)}">${esc(c.name)} (${esc(c.body_type)} • ${esc(c.fuel_type)}) — ${esc(pStr)}</option>`;
  });
  sel.innerHTML = html;
};

window.handleLoanCarSelectChange = function(carIdValue) {
  const id = parseInt(carIdValue, 10);
  const infoBox = document.querySelector('#loanSelectedCarInfo');
  const priceSlider = document.querySelector('#loanPriceSlider');

  if (!id || Number.isNaN(id)) {
    loanState.selectedCarId = null;
    loanState.selectedCarName = '';
    loanState.price = 0;
    if (infoBox) {
      infoBox.style.display = 'none';
    }
    calculateAndRenderLoan();
    return;
  }

  const car = loanState.carsList.find(c => Number(c.id) === id);
  if (car) {
    loanState.selectedCarId = car.id;
    loanState.selectedCarName = car.name;
    loanState.price = Number(car.price) || 0;
    if (priceSlider) {
      priceSlider.value = loanState.price;
      priceSlider.disabled = false;
    }
    if (infoBox) {
      const esc = (v) => (window.api && window.api.escapeHtml) ? window.api.escapeHtml(v) : String(v ?? '');
      infoBox.style.display = 'flex';
      infoBox.innerHTML = `
        <img src="${esc(car.thumbnail || 'assets/placeholder-car.svg')}" alt="${esc(car.name)}" style="width: 78px; height: 52px; object-fit: cover; border-radius: 6px; border: 1px solid #CBD5E1;" onerror="this.src='assets/placeholder-car.svg'" />
        <div style="flex: 1;">
          <div style="font-size: 0.75rem; font-weight: 700; color: var(--color-text-muted); text-transform: uppercase;">Mẫu xe đang tính trả góp</div>
          <div style="font-size: 1rem; font-weight: 800; color: var(--color-navy);">${esc(car.name)}</div>
          <div style="font-size: 0.85rem; color: var(--color-electric-blue); font-weight: 700;">Giá niêm yết: ${formatVND(car.price)}</div>
        </div>
      `;
    }
  }
  calculateAndRenderLoan();
};

function setupLoanListeners() {
  const priceSlider = document.querySelector('#loanPriceSlider');
  const downSlider = document.querySelector('#loanDownSlider');
  const termSlider = document.querySelector('#loanTermSlider');

  if (priceSlider) {
    priceSlider.addEventListener('input', (e) => {
      if (!loanState.selectedCarId) {
        window.api && window.api.showToast('Vui lòng chọn mẫu xe trước khi điều chỉnh mức giá!', 'info');
        return;
      }
      loanState.price = parseFloat(e.target.value);
      calculateAndRenderLoan();
    });
  }

  if (downSlider) {
    downSlider.addEventListener('input', (e) => {
      loanState.downPercent = parseInt(e.target.value, 10);
      calculateAndRenderLoan();
    });
  }

  if (termSlider) {
    termSlider.addEventListener('input', (e) => {
      loanState.termYears = parseInt(e.target.value, 10);
      calculateAndRenderLoan();
    });
  }
}

window.selectBankPreset = function(bankName, rate) {
  loanState.activeBank = bankName;
  loanState.annualRate = rate;

  document.querySelectorAll('.bank-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.bank === bankName);
  });

  const rateDisplay = document.querySelector('#loanRateDisplay');
  if (rateDisplay) {
    rateDisplay.textContent = `${rate}% / năm`;
  }

  calculateAndRenderLoan();
};

window.prefillLoanWithCarPrice = function(price, carId) {
  const sel = document.querySelector('#loanCarSelect');
  if (carId && sel) {
    sel.value = String(carId);
    window.handleLoanCarSelectChange(carId);
  } else {
    const matched = loanState.carsList.find(c => Number(c.price) === Number(price)) || loanState.carsList[0];
    if (matched && sel) {
      sel.value = String(matched.id);
      window.handleLoanCarSelectChange(matched.id);
    } else {
      loanState.selectedCarId = 1;
      loanState.price = price;
      const slider = document.querySelector('#loanPriceSlider');
      if (slider) slider.value = price;
      calculateAndRenderLoan();
    }
  }

  const loanSection = document.querySelector('#finance');
  if (loanSection) {
    loanSection.scrollIntoView({ behavior: 'smooth' });
  }

  const detailModal = document.querySelector('#carDetailModal');
  if (detailModal && detailModal.classList.contains('open')) {
    detailModal.classList.remove('open');
  }
};

function calculateLoan(price, downPercent, termYears, annualRate) {
  const downAmount = Math.round(price * (downPercent / 100));
  const principal = price - downAmount;
  const r = (annualRate / 100) / 12;
  const n = termYears * 12;

  let monthlyPayment = 0;
  if (principal > 0 && r > 0 && n > 0) {
    monthlyPayment = Math.round(principal * (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));
  }

  const totalPayment = (monthlyPayment * n) + downAmount;
  const totalInterest = (monthlyPayment * n) - principal;

  const schedule = [];
  let remainingPrincipal = principal;

  for (let m = 1; m <= n; m++) {
    const interestMonth = Math.round(remainingPrincipal * r);
    const principalMonth = Math.min(remainingPrincipal, monthlyPayment - interestMonth);
    remainingPrincipal = Math.max(0, remainingPrincipal - principalMonth);

    schedule.push({
      month: m,
      monthlyPayment,
      principalMonth,
      interestMonth,
      remainingPrincipal
    });
  }

  return {
    price,
    downPercent,
    downAmount,
    principal,
    termYears,
    annualRate,
    monthlyPayment,
    totalPayment,
    totalInterest,
    schedule
  };
}

function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount || 0);
}

function calculateAndRenderLoan() {
  const priceVal = document.querySelector('#loanPriceVal');
  const downVal = document.querySelector('#loanDownVal');
  const termVal = document.querySelector('#loanTermVal');
  const monthlyEl = document.querySelector('#loanMonthlyResult');
  const principalEl = document.querySelector('#loanPrincipalResult');
  const downResultEl = document.querySelector('#loanDownResult');
  const interestEl = document.querySelector('#loanInterestResult');
  const totalOutlayEl = document.querySelector('#loanTotalOutlayResult');
  const selectedCarBanner = document.querySelector('#loanResultCarTitle');

  if (!loanState.selectedCarId || loanState.price <= 0) {
    if (priceVal) priceVal.textContent = 'Chưa chọn mẫu xe';
    if (downVal) downVal.textContent = `${loanState.downPercent}% (0 ₫)`;
    if (termVal) termVal.textContent = `${loanState.termYears} năm (${loanState.termYears * 12} tháng)`;
    if (monthlyEl) monthlyEl.innerHTML = `<span style="font-size: 1.15rem; color: #FCD34D;">Vui lòng chọn mẫu xe trước</span>`;
    if (selectedCarBanner) selectedCarBanner.textContent = 'Hãy chọn một mẫu xe ở mục "1. Chọn mẫu xe cần dự toán" bên trái để hệ thống tính toán.';
    if (downResultEl) downResultEl.textContent = '0 ₫';
    if (principalEl) principalEl.textContent = '0 ₫';
    if (interestEl) interestEl.textContent = '0 ₫';
    if (totalOutlayEl) totalOutlayEl.textContent = '0 ₫';
    renderAmortizationSchedule([]);
    return;
  }

  const result = calculateLoan(
    loanState.price,
    loanState.downPercent,
    loanState.termYears,
    loanState.annualRate
  );

  if (selectedCarBanner) {
    selectedCarBanner.textContent = `Mẫu xe: ${loanState.selectedCarName}`;
  }
  if (priceVal) priceVal.textContent = formatVND(result.price);
  if (downVal) downVal.textContent = `${result.downPercent}% (${formatVND(result.downAmount)})`;
  if (termVal) termVal.textContent = `${result.termYears} năm (${result.termYears * 12} tháng)`;

  if (monthlyEl) monthlyEl.textContent = formatVND(result.monthlyPayment) + ' / tháng';
  if (principalEl) principalEl.textContent = formatVND(result.principal);
  if (downResultEl) downResultEl.textContent = formatVND(result.downAmount);
  if (interestEl) interestEl.textContent = formatVND(result.totalInterest);
  if (totalOutlayEl) totalOutlayEl.textContent = formatVND(result.totalPayment);

  renderAmortizationSchedule(result.schedule);
}

function renderAmortizationSchedule(schedule) {
  const tbody = document.querySelector('#amortizationTableBody');
  if (!tbody) return;

  if (!schedule || schedule.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 20px; color: var(--color-text-muted);">Vui lòng chọn mẫu xe để xem lịch trả nợ chi tiết từng tháng.</td></tr>`;
    return;
  }

  tbody.innerHTML = schedule.map(row => `
    <tr>
      <td style="text-align: center; font-weight: 700;">Tháng ${row.month}</td>
      <td style="text-align: right; font-weight: 700; color: var(--color-navy);">${formatVND(row.monthlyPayment)}</td>
      <td style="text-align: right;">${formatVND(row.principalMonth)}</td>
      <td style="text-align: right; color: var(--color-text-muted);">${formatVND(row.interestMonth)}</td>
      <td style="text-align: right; font-weight: 600;">${formatVND(row.remainingPrincipal)}</td>
    </tr>
  `).join('');
}

window.toggleAmortizationTable = function() {
  if (!loanState.selectedCarId) {
    window.api && window.api.showToast('Vui lòng chọn mẫu xe cần tính trả góp trước!', 'info');
    return;
  }
  const wrapper = document.querySelector('#amortizationWrapper');
  const btn = document.querySelector('#btnToggleAmortization');
  if (!wrapper) return;

  if (wrapper.style.display === 'none' || !wrapper.style.display) {
    wrapper.style.display = 'block';
    if (btn) btn.textContent = 'Thu gọn bảng lịch trả nợ';
  } else {
    wrapper.style.display = 'none';
    if (btn) btn.textContent = 'Xem chi tiết lịch trả nợ từng tháng';
  }
};
