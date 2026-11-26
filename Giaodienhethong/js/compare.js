/**
 * Mucardi — Hệ Thống So Sánh Đối Đầu 2 Mẫu Xe Trực Tuyến (FR05, F13)
 * Hỗ trợ:
 * - Khu vực So Sánh Trực Tiếp ngay trên Trang chủ (#compareSection) với 2 thanh chọn xe
 * - Khay So Sánh Nổi (#compareTray) khi bấm "⚖️ So sánh" trên thẻ xe ở Danh mục
 * - Tự động làm nổi bật (highlight) các thông số khác biệt & trao huy hiệu 🏆 Vượt trội
 */

const compareState = {
  selectedCars: [] // [{ id, name, thumbnail, price }] (max 2)
};

function escCmp(str) {
  if (window.api && typeof window.api.escapeHtml === 'function') return window.api.escapeHtml(str);
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeCmpUrl(url, fallback = 'assets/placeholder-car.svg') {
  if (window.api && typeof window.api.sanitizeUrl === 'function') return window.api.sanitizeUrl(url, fallback);
  if (typeof url !== 'string') return fallback;
  const t = url.trim();
  return /^(https?:\/\/|\/(?!\/)|assets\/)/i.test(t) ? t : fallback;
}

document.addEventListener('DOMContentLoaded', () => {
  initCompare();
});

function initCompare() {
  loadCompareFromStorage();
  updateCompareTrayUI();
}

function loadCompareFromStorage() {
  try {
    const raw = sessionStorage.getItem('fastcar_compare_cars');
    if (raw) {
      compareState.selectedCars = JSON.parse(raw);
    }
  } catch (e) {
    compareState.selectedCars = [];
  }
}

function saveCompareToStorage() {
  sessionStorage.setItem('fastcar_compare_cars', JSON.stringify(compareState.selectedCars));
  updateCompareTrayUI();
  updateCatalogCompareButtons();
}

/**
 * Populate the inline Compare Section dropdown selectors and render default comparison (Car 1 vs Car 2)
 */
window.populateCompareSelectors = function(carsList) {
  if (!Array.isArray(carsList) || carsList.length < 2) return;

  const sel1 = document.querySelector('#compareSelectCar1');
  const sel2 = document.querySelector('#compareSelectCar2');
  if (!sel1 || !sel2) return;

  const optionsHtml = carsList.map(c => {
    const priceStr = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(c.price);
    return `<option value="${Number(c.id)}">${escCmp(c.name)} — ${escCmp(priceStr)}</option>`;
  }).join('');

  sel1.innerHTML = optionsHtml;
  sel2.innerHTML = optionsHtml;

  const defaultId1 = compareState.selectedCars[0] ? compareState.selectedCars[0].id : carsList[0].id;
  const defaultId2 = compareState.selectedCars[1]
    ? compareState.selectedCars[1].id
    : (carsList[1] ? carsList[1].id : carsList[0].id);

  sel1.value = String(defaultId1);
  sel2.value = String(defaultId2);

  renderInlineComparison(defaultId1, defaultId2);
};

window.handleInlineCompareChange = function() {
  const sel1 = document.querySelector('#compareSelectCar1');
  const sel2 = document.querySelector('#compareSelectCar2');
  if (!sel1 || !sel2) return;

  const id1 = parseInt(sel1.value, 10);
  const id2 = parseInt(sel2.value, 10);
  if (id1 === id2) {
    window.api.showToast('Vui lòng chọn 2 mẫu xe khác nhau để so sánh đối đầu!', 'info');
    return;
  }
  renderInlineComparison(id1, id2);
};

async function renderInlineComparison(id1, id2) {
  const container = document.querySelector('#inlineCompareResultContainer');
  if (!container) return;

  container.innerHTML = `
    <div style="text-align: center; padding: 40px; color: var(--color-text-muted);">
      <p>Đang phân tích và đối chiếu thông số kỹ thuật giữa 2 mẫu xe...</p>
    </div>
  `;

  try {
    const res = await window.api.get('/api/cars/compare', { ids: `${id1},${id2}` });
    container.innerHTML = buildComparisonTableHtml(res.cars, res.comparisons, 'inline');
  } catch (err) {
    container.innerHTML = `
      <div style="padding: 24px; text-align: center; color: var(--color-crimson);">
        Không thể tải bảng so sánh: ${escCmp(err.message)}
      </div>
    `;
  }
}

function buildComparisonTableHtml(cars, comparisons, prefix = 'modal') {
  const grouped = {};
  (comparisons || []).forEach(c => {
    const cat = c.category || 'Thông số chi tiết';
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(c);
  });

  const checkboxId = `${prefix}CompareDiffOnlyCheckbox`;
  const tableId = `${prefix}CompareDataTable`;
  const fmtPrice = (p) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(p || 0);

  return `
    <!-- Top Visual Head-to-Head Cards -->
    <div style="display: grid; grid-template-columns: 1fr auto 1fr; gap: 20px; align-items: center; margin-bottom: 24px; background: linear-gradient(135deg, #0F172A 0%, #1B365D 100%); padding: 24px; border-radius: 14px; color: #fff;">
      <div style="display: flex; align-items: center; gap: 16px;">
        <img src="${escCmp(safeCmpUrl(cars[0].thumbnail))}" alt="${escCmp(cars[0].name)}" style="width: 110px; height: 74px; object-fit: cover; border-radius: 8px; border: 2px solid rgba(255,255,255,0.2);" onerror="this.src='assets/placeholder-car.svg'" />
        <div>
          <span class="badge badge--navy" style="background: rgba(56,189,248,0.2); color: #38BDF8; font-size: 0.72rem;">MẪU XE THỨ 1</span>
          <h4 style="font-size: 1.15rem; font-weight: 800; margin: 4px 0;">${escCmp(cars[0].name)}</h4>
          <div style="font-size: 1.05rem; font-weight: 900; color: #93C5FD;">${fmtPrice(cars[0].price)}</div>
          <button type="button" class="btn btn--outline-white btn--sm" style="margin-top: 8px; padding: 4px 10px; font-size: 0.75rem;" onclick="openCarDetailModal(${Number(cars[0].id)})">Xem 360° &amp; Chi tiết</button>
        </div>
      </div>

      <div style="width: 48px; height: 48px; border-radius: 50%; background: #2563EB; color: #fff; font-weight: 900; font-size: 1rem; display: flex; align-items: center; justify-content: center;">
        VS
      </div>

      <div style="display: flex; align-items: center; gap: 16px; justify-content: flex-end; text-align: right;">
        <div>
          <span class="badge badge--navy" style="background: rgba(16,185,129,0.2); color: #34D399; font-size: 0.72rem;">MẪU XE THỨ 2</span>
          <h4 style="font-size: 1.15rem; font-weight: 800; margin: 4px 0;">${escCmp(cars[1].name)}</h4>
          <div style="font-size: 1.05rem; font-weight: 900; color: #6EE7B7;">${fmtPrice(cars[1].price)}</div>
          <button type="button" class="btn btn--outline-white btn--sm" style="margin-top: 8px; padding: 4px 10px; font-size: 0.75rem;" onclick="openCarDetailModal(${Number(cars[1].id)})">Xem 360° &amp; Chi tiết</button>
        </div>
        <img src="${escCmp(safeCmpUrl(cars[1].thumbnail))}" alt="${escCmp(cars[1].name)}" style="width: 110px; height: 74px; object-fit: cover; border-radius: 8px; border: 2px solid rgba(255,255,255,0.2);" onerror="this.src='assets/placeholder-car.svg'" />
      </div>
    </div>

    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
      <div style="font-size: 0.9rem; color: var(--color-text-muted);">
        Hệ thống tự động làm nổi bật (highlight) các thông số ưu việt hơn giữa hai mẫu xe.
      </div>
      <label style="display: inline-flex; align-items: center; gap: 8px; font-size: 0.88rem; font-weight: 700; color: var(--color-navy); cursor: pointer; background: #EFF6FF; padding: 8px 14px; border-radius: 8px; border: 1px solid #BFDBFE;">
        <input type="checkbox" id="${checkboxId}" onchange="toggleCompareDiffOnly(this.checked, '${tableId}')" />
        <span>Chỉ hiển thị thông số khác biệt</span>
      </label>
    </div>

    <div class="compare-table-wrapper">
      <table class="compare-table" id="${tableId}">
        <thead>
          <tr>
            <th style="width: 26%;">Hạng mục so sánh</th>
            <th style="width: 37%;">${escCmp(cars[0].name)}</th>
            <th style="width: 37%;">${escCmp(cars[1].name)}</th>
          </tr>
        </thead>
        <tbody>
          ${Object.entries(grouped).map(([category, list]) => `
            <tr class="compare-category-header">
              <td colspan="3">${escCmp(category)}</td>
            </tr>
            ${list.map(item => {
              const isDifferent = item.val1 !== item.val2;
              return `
                <tr class="compare-data-row ${isDifferent ? 'row-different' : 'row-identical'}">
                  <td style="font-weight: 700; color: var(--color-navy);">
                    ${escCmp(item.spec_name)}
                    ${isDifferent ? '<span style="display:inline-block; margin-left:6px; font-size:0.7rem; color:#2563EB; background:#DBEAFE; padding:1px 6px; border-radius:4px;">Khác biệt</span>' : ''}
                  </td>
                  <td class="${item.winner === 1 ? 'cell-winner' : ''}">
                    <div style="font-weight: ${item.winner === 1 ? '800' : '500'};">${escCmp(item.val1)}</div>
                    ${item.winner === 1 ? `<span class="badge badge--winner">${escCmp(item.highlight_note || 'Vượt trội hơn')}</span>` : ''}
                  </td>
                  <td class="${item.winner === 2 ? 'cell-winner' : ''}">
                    <div style="font-weight: ${item.winner === 2 ? '800' : '500'};">${escCmp(item.val2)}</div>
                    ${item.winner === 2 ? `<span class="badge badge--winner">${escCmp(item.highlight_note || 'Vượt trội hơn')}</span>` : ''}
                  </td>
                </tr>
              `;
            }).join('')}
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

window.isCarSelectedInCompare = function(carId) {
  return compareState.selectedCars.some(c => c.id === carId);
};

window.toggleCompareCar = function(id, name, thumbnail, price) {
  const existingIdx = compareState.selectedCars.findIndex(c => c.id === id);

  if (existingIdx >= 0) {
    const removedName = compareState.selectedCars[existingIdx].name || name || '';
    compareState.selectedCars.splice(existingIdx, 1);
    window.api.showToast(`Đã bỏ ${removedName} khỏi danh sách so sánh`, 'info');
  } else {
    if (compareState.selectedCars.length >= 2) {
      compareState.selectedCars.shift();
    }
    compareState.selectedCars.push({ id, name, thumbnail, price });
    if (compareState.selectedCars.length === 2) {
      window.api.showToast(`Đã chọn đủ 2 xe! Đang cập nhật bảng so sánh đối đầu...`, 'success');
      const sel1 = document.querySelector('#compareSelectCar1');
      const sel2 = document.querySelector('#compareSelectCar2');
      if (sel1 && sel2) {
        sel1.value = String(compareState.selectedCars[0].id);
        sel2.value = String(compareState.selectedCars[1].id);
        renderInlineComparison(compareState.selectedCars[0].id, compareState.selectedCars[1].id);
      }
    } else {
      window.api.showToast(`Đã thêm ${name} vào so sánh (Chọn thêm 1 xe nữa hoặc xem tại mục So sánh 2 xe)`, 'success');
    }
  }

  saveCompareToStorage();
};

window.clearCompareList = function() {
  compareState.selectedCars = [];
  saveCompareToStorage();
  window.api.showToast('Đã xóa khay so sánh nhanh', 'info');
};

function updateCompareTrayUI() {
  const tray = document.querySelector('#compareTray');
  const carsContainer = document.querySelector('#compareTrayCars');
  const btnRun = document.querySelector('#btnRunCompare');

  if (!tray || !carsContainer) return;

  if (compareState.selectedCars.length > 0) {
    tray.classList.add('show');
  } else {
    tray.classList.remove('show');
  }

  carsContainer.innerHTML = compareState.selectedCars.map(c => `
    <div class="compare-car-pill">
      <img src="${escCmp(safeCmpUrl(c.thumbnail))}" alt="${escCmp(c.name)}" style="width: 32px; height: 22px; object-fit: cover; border-radius: 2px;" />
      <span>${escCmp(c.name)}</span>
      <button class="remove-pill-btn" onclick="toggleCompareCar(${Number(c.id) || 0}, '', '', 0)">×</button>
    </div>
  `).join('');

  if (btnRun) {
    btnRun.disabled = compareState.selectedCars.length < 2;
    btnRun.textContent = compareState.selectedCars.length === 2
      ? 'Mở Bảng So Sánh Đối Đầu'
      : `Chọn thêm ${2 - compareState.selectedCars.length} xe nữa`;
  }
}

function updateCatalogCompareButtons() {
  const cards = document.querySelectorAll('.car-card');
  cards.forEach(card => {
    const cardIdStr = card.id.replace('carCard-', '');
    const carId = parseInt(cardIdStr, 10);
    const btn = card.querySelector('.car-card-actions button[data-compare-btn]');
    if (btn) {
      const isSelected = isCarSelectedInCompare(carId);
      btn.className = `btn btn--sm ${isSelected ? 'btn--tech' : 'btn--outline'}`;
      btn.innerHTML = `${isSelected ? 'Đã chọn' : 'So sánh'}`;
    }
  });
}

window.runComparison = async function() {
  if (compareState.selectedCars.length < 2) {
    const section = document.querySelector('#compareSection');
    if (section) {
      section.scrollIntoView({ behavior: 'smooth' });
      window.api.showToast('Mời bạn chọn 2 mẫu xe bất kỳ tại Bảng So Sánh Đối Đầu!', 'info');
      return;
    }
  }

  const [car1, car2] = compareState.selectedCars;
  const modal = document.querySelector('#compareModal');
  const body = document.querySelector('#compareModalBody');
  if (!modal || !body) return;

  body.innerHTML = `
    <div style="text-align: center; padding: 48px;">
      <p>Đang phân tích và đối đầu thông số kỹ thuật...</p>
    </div>
  `;
  modal.classList.add('open');

  try {
    const res = await window.api.get('/api/cars/compare', { ids: `${car1.id},${car2.id}` });
    body.innerHTML = buildComparisonTableHtml(res.cars, res.comparisons, 'modal');
  } catch (err) {
    body.innerHTML = `
      <div style="padding: 30px; text-align: center; color: var(--color-crimson);">
        <p>Lỗi so sánh xe: ${escCmp(err.message)}</p>
      </div>
    `;
  }
};

window.toggleCompareDiffOnly = function(diffOnly, tableId = 'compareDataTable') {
  const table = document.getElementById(tableId) || document;
  const rows = table.querySelectorAll('.compare-data-row');
  rows.forEach(r => {
    if (diffOnly && r.classList.contains('row-identical')) {
      r.style.display = 'none';
    } else {
      r.style.display = '';
    }
  });
};

window.closeCompareModal = function() {
  const modal = document.querySelector('#compareModal');
  if (modal) {
    modal.classList.remove('open');
  }
};
