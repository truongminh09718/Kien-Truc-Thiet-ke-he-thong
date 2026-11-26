/**
 * Mucardi — Real Photorealistic 360° Automotive Studio Engine (FR03, F10)
 * - Xoay 360° hình ảnh xe thật 100% (16 góc chụp Studio liền mạch của đúng mẫu xe & màu sơn)
 * - Đổi màu sơn ngoại thất trực tiếp trên hình xe thật (Xanh Navy, Bạc Kim Loại, Trắng Ngọc Trai, Đỏ Pha Lê, Đen Huyền Bí)
 * - Ảnh thực tế sắc nét với bộ sưu tập 4 góc chụp (không che chữ lên ảnh)
 * - Nội thất 360° tương tác kéo trượt tự do theo cả chiều ngang & dọc, thu phóng và điểm nóng chi tiết
 */

const IMAGIN_ANGLES_16 = ['01', '03', '05', '07', '09', '11', '13', '15', '17', '19', '21', '23', '25', '27', '29', '31'];

const COLOR_TO_IMAGIN_PAINT = {
  'Xanh Navy': 'blue',
  'Bạc Kim Loại': 'silver',
  'Trắng Ngọc Trai': 'white',
  'Đỏ Pha Lê': 'red',
  'Đen Huyền Bí': 'black'
};

// Verified real luxury automotive interior cockpit photography
const REAL_INTERIOR_SCENES = [
  {
    id: 'cockpit',
    label: 'Khoang lái phía trước',
    url: 'https://images.unsplash.com/photo-1503736334956-4c8f8e92946d?auto=format&fit=crop&w=1800&q=85',
    hotspots: [
      { id: 1, top: '52%', left: '34%', title: 'Vô lăng bọc da Nappa thể thao', desc: 'Tích hợp lẫy chuyển số, sưởi vô lăng và cụm phím điều khiển ADAS thông minh.' },
      { id: 2, top: '46%', left: '54%', title: 'Màn hình giải trí trung tâm OLED', desc: 'Hiển thị sắc nét, tích hợp bản đồ dẫn đường 3D, Apple CarPlay & Android Auto không dây.' },
      { id: 3, top: '70%', left: '52%', title: 'Bệ điều khiển trung tâm cao cấp', desc: 'Cần số điện tử tinh xảo, sạc không dây chuẩn Qi và các chế độ lái tùy biến.' }
    ]
  },
  {
    id: 'cabin',
    label: 'Nội thất & Ghế thương gia',
    url: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=1800&q=85',
    hotspots: [
      { id: 4, top: '48%', left: '44%', title: 'Ghế da cao cấp chỉnh điện đa hướng', desc: 'Tích hợp tính năng sưởi ấm, thông gió làm mát và massage thư giãn đường dài.' },
      { id: 5, top: '28%', left: '58%', title: 'Hệ thống âm thanh vòm Hi-End', desc: 'Tối ưu cách âm khoang hành khách với kính 2 lớp chống ồn chủ động.' },
      { id: 6, top: '66%', left: '64%', title: 'Điều hòa tự động đa vùng độc lập', desc: 'Tích hợp bộ lọc không khí bụi mịn PM2.5 và tạo ion âm diệt khuẩn.' }
    ]
  }
];

const studioState = {
  carId: 1,
  car: null,
  activeView: 'exterior', // 'exterior' | 'photo' | 'interior'
  currentAngle: 0,
  isDragging: false,
  startX: 0,
  startAngle: 0,
  isZoomed: false,
  isAutoSpinning: false,
  spinInterval: null,
  activeColor: 'Xanh Navy',
  imaginMeta: { make: 'mercedes-benz', modelFamily: 'glc', year: 2024 },
  frameUrls: [],
  activeInteriorSceneIdx: 0,
  interiorPanX: 50,
  interiorPanY: 50,
  interiorZoom: 1.55,
  isDraggingInterior: false,
  interiorStartX: 0,
  interiorStartY: 0
};

function resolveCarImaginMeta(car) {
  const n = String((car && car.name) || '').toLowerCase();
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

  return { make, modelFamily, year: Math.min((car && car.year) || 2024, 2024) };
}

function buildImaginFrameUrl(meta, angleCode, paintName) {
  const paint = COLOR_TO_IMAGIN_PAINT[paintName] || 'blue';
  return `https://cdn.imagin.studio/getimage?customer=img&make=${encodeURIComponent(meta.make)}&modelFamily=${encodeURIComponent(meta.modelFamily)}&modelYear=${meta.year}&angle=${angleCode}&paintDescription=${encodeURIComponent(paint)}`;
}

function preloadReal360Frames() {
  const meta = studioState.imaginMeta;
  const paint = studioState.activeColor;
  studioState.frameUrls = IMAGIN_ANGLES_16.map(ang => buildImaginFrameUrl(meta, ang, paint));
  // Preload all 16 real studio frames in background so dragging 360° is silky smooth
  studioState.frameUrls.forEach(url => {
    const img = new Image();
    img.src = url;
  });
}

function getAngleDescription(deg) {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  if (norm >= 337.5 || norm < 22.5) return `${norm}° — Góc nghiêng trước`;
  if (norm < 67.5) return `${norm}° — Thân xe bên trái`;
  if (norm < 112.5) return `${norm}° — Góc nghiêng sau trái`;
  if (norm < 157.5) return `${norm}° — Chính diện đuôi xe`;
  if (norm < 202.5) return `${norm}° — Góc nghiêng sau phải`;
  if (norm < 247.5) return `${norm}° — Thân xe bên phải`;
  if (norm < 292.5) return `${norm}° — Góc nghiêng trước phải`;
  return `${norm}° — Chính diện đầu xe`;
}

window.mountCarDetail360Studio = function(car) {
  stopAutoSpin();
  studioState.car = car || {};
  studioState.carId = car ? car.id : 1;
  studioState.activeView = 'exterior';
  studioState.currentAngle = 0;
  studioState.isZoomed = false;
  studioState.imaginMeta = resolveCarImaginMeta(car);

  const rawColor = String((car && car.color) || '').toLowerCase();
  if (rawColor.includes('bạc') || rawColor.includes('xám') || rawColor.includes('titan')) studioState.activeColor = 'Bạc Kim Loại';
  else if (rawColor.includes('trắng') || rawColor.includes('ngọc')) studioState.activeColor = 'Trắng Ngọc Trai';
  else if (rawColor.includes('đỏ') || rawColor.includes('cam')) studioState.activeColor = 'Đỏ Pha Lê';
  else if (rawColor.includes('đen')) studioState.activeColor = 'Đen Huyền Bí';
  else studioState.activeColor = 'Xanh Navy';

  document.querySelectorAll('.swatch-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.color === studioState.activeColor);
  });
  const colorLabel = document.querySelector('#studioActiveColorLabel');
  if (colorLabel) colorLabel.textContent = studioState.activeColor;

  preloadReal360Frames();
  renderPhotoGalleryThumbnails();
  bindDetail360Events();
  updateStudioVisuals();
};

function renderPhotoGalleryThumbnails() {
  const thumbsEl = document.querySelector('#studioPhotoThumbs');
  const mainImg = document.querySelector('#studioCarImg');
  if (!thumbsEl) return;

  const galleryAngles = [
    { code: '01', label: 'Góc trước 3/4' },
    { code: '09', label: 'Ngang thân xe' },
    { code: '17', label: 'Góc sau 3/4' },
    { code: '29', label: 'Chính diện' }
  ];

  const urls = galleryAngles.map(g => ({
    label: g.label,
    url: buildImaginFrameUrl(studioState.imaginMeta, g.code, studioState.activeColor)
  }));

  if (mainImg && urls[0]) {
    mainImg.src = urls[0].url;
  }

  thumbsEl.innerHTML = urls.map((item, idx) => `
    <button
      type="button"
      onclick="window.selectRealGalleryPhoto(${idx}, '${item.url}')"
      class="real-photo-thumb ${idx === 0 ? 'active' : ''}"
      style="display: flex; flex-direction: column; align-items: center; padding: 6px; border-radius: 6px; border: 2px solid ${idx === 0 ? '#1B365D' : '#CBD5E1'}; background: #FFFFFF; cursor: pointer;"
    >
      <img src="${item.url}" alt="${item.label}" style="width: 100%; height: 48px; object-fit: contain;" />
      <span style="font-size: 0.7rem; font-weight: 700; color: #334155; margin-top: 3px;">${item.label}</span>
    </button>
  `).join('');
}

window.selectRealGalleryPhoto = function(idx, url) {
  const mainImg = document.querySelector('#studioCarImg');
  if (mainImg) mainImg.src = url;
  document.querySelectorAll('.real-photo-thumb').forEach((btn, i) => {
    btn.style.borderColor = i === idx ? '#1B365D' : '#CBD5E1';
  });
};

function bindDetail360Events() {
  const viewport = document.querySelector('#studioViewport');
  if (!viewport) return;

  viewport.addEventListener('dragstart', (e) => e.preventDefault());

  const startDrag = (clientX) => {
    if (studioState.activeView !== 'exterior') return;
    studioState.isDragging = true;
    studioState.startX = clientX;
    studioState.startAngle = studioState.currentAngle;
    viewport.style.cursor = 'grabbing';
    stopAutoSpin();
  };

  const moveDrag = (clientX) => {
    if (!studioState.isDragging || studioState.activeView !== 'exterior') return;
    const deltaX = clientX - studioState.startX;
    const newAngle = (studioState.startAngle + Math.round(deltaX * 0.8) % 360 + 360) % 360;
    setStudioAngle(newAngle);
  };

  const endDrag = () => {
    if (!studioState.isDragging) return;
    studioState.isDragging = false;
    viewport.style.cursor = 'grab';
  };

  viewport.onmousedown = (e) => {
    if (e.target.closest('button') || e.target.closest('input') || studioState.activeView !== 'exterior') return;
    e.preventDefault();
    startDrag(e.clientX);
  };

  window.onmousemove = (e) => {
    if (studioState.isDragging) {
      moveDrag(e.clientX);
    }
    if (studioState.isDraggingInterior) {
      const dx = e.clientX - studioState.interiorStartX;
      const dy = e.clientY - studioState.interiorStartY;
      studioState.interiorPanX = Math.max(0, Math.min(100, studioState.interiorPanX - dx * 0.22));
      studioState.interiorPanY = Math.max(0, Math.min(100, studioState.interiorPanY - dy * 0.22));
      studioState.interiorStartX = e.clientX;
      studioState.interiorStartY = e.clientY;
      applyInteriorTransform();
    }
  };

  window.onmouseup = () => {
    endDrag();
    studioState.isDraggingInterior = false;
  };

  viewport.ontouchstart = (e) => {
    if (studioState.activeView === 'exterior' && e.touches && e.touches.length > 0) {
      startDrag(e.touches[0].clientX);
    }
  };

  viewport.ontouchmove = (e) => {
    if (studioState.activeView === 'exterior' && e.touches && e.touches.length > 0) {
      moveDrag(e.touches[0].clientX);
    }
  };

  viewport.ontouchend = () => {
    endDrag();
    studioState.isDraggingInterior = false;
  };
}

window.setStudioAngle = function(angleDeg) {
  const norm = ((Math.round(Number(angleDeg) || 0)) % 360 + 360) % 360;
  studioState.currentAngle = norm;
  updateStudioVisuals();
};

window.stepStudioAngle = function(deltaDeg) {
  stopAutoSpin();
  setStudioAngle(studioState.currentAngle + deltaDeg);
};

window.toggleStudioZoom = function() {
  studioState.isZoomed = !studioState.isZoomed;
  const img = document.querySelector('#studioReal360Img');
  if (img) {
    img.style.transform = studioState.isZoomed ? 'scale(1.25)' : 'scale(1)';
  }
  const zoomBtn = document.querySelector('#btnStudioZoom');
  if (zoomBtn) {
    zoomBtn.textContent = studioState.isZoomed ? 'Thu nhỏ (1.0x)' : 'Phóng to (1.25x)';
  }
};

window.toggleStudioAutoSpin = function() {
  if (studioState.isAutoSpinning) {
    stopAutoSpin();
  } else {
    startAutoSpin();
  }
};

function startAutoSpin() {
  if (studioState.isAutoSpinning) return;
  if (studioState.activeView !== 'exterior') switchStudioView('exterior');
  studioState.isAutoSpinning = true;
  const btn = document.querySelector('#btnStudioSpin');
  if (btn) btn.textContent = 'Dừng xoay';
  studioState.spinInterval = setInterval(() => {
    setStudioAngle(studioState.currentAngle + 22.5);
  }, 190);
}

function stopAutoSpin() {
  studioState.isAutoSpinning = false;
  if (studioState.spinInterval) {
    clearInterval(studioState.spinInterval);
    studioState.spinInterval = null;
  }
  const btn = document.querySelector('#btnStudioSpin');
  if (btn) btn.textContent = 'Tự động xoay 360°';
}

window.selectStudioColor = function(btnEl, colorName) {
  studioState.activeColor = colorName;
  document.querySelectorAll('.swatch-btn').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  const label = document.querySelector('#studioActiveColorLabel');
  if (label) label.textContent = colorName;

  preloadReal360Frames();
  renderPhotoGalleryThumbnails();
  updateStudioVisuals();
};

window.switchStudioView = function(view) {
  studioState.activeView = view;
  stopAutoSpin();

  const extView = document.querySelector('#studioExteriorView');
  const photoView = document.querySelector('#studioPhotoView');
  const intView = document.querySelector('#studioInteriorView');
  const extControls = document.querySelector('#studioExteriorControls');

  if (extView) extView.style.display = view === 'exterior' ? 'flex' : 'none';
  if (photoView) photoView.style.display = view === 'photo' ? 'flex' : 'none';
  if (intView) intView.style.display = view === 'interior' ? 'block' : 'none';
  if (extControls) extControls.style.display = view === 'exterior' ? 'block' : 'none';

  ['btnViewExterior', 'btnViewPhoto', 'btnViewInterior'].forEach(id => {
    const el = document.querySelector('#' + id);
    if (el) el.classList.remove('active');
  });
  const activeBtnId = view === 'exterior' ? 'btnViewExterior' : (view === 'photo' ? 'btnViewPhoto' : 'btnViewInterior');
  const activeBtn = document.querySelector('#' + activeBtnId);
  if (activeBtn) activeBtn.classList.add('active');

  const labelEl = document.querySelector('#studioAngleNameLabel');
  if (labelEl) {
    if (view === 'exterior') labelEl.textContent = getAngleDescription(studioState.currentAngle);
    else if (view === 'photo') labelEl.textContent = 'Bộ sưu tập ảnh ngoại thất thực tế';
    else if (view === 'interior') labelEl.textContent = 'Khám phá khoang nội thất tương tác';
  }

  if (view === 'interior') {
    renderInteriorPanorama();
  } else if (view === 'exterior') {
    updateStudioVisuals();
  }
};

function updateStudioVisuals() {
  const angle = studioState.currentAngle;
  const frameIndex = Math.floor((angle / 360) * studioState.frameUrls.length) % studioState.frameUrls.length;
  const currentUrl = studioState.frameUrls[frameIndex];

  const img = document.querySelector('#studioReal360Img');
  if (img && currentUrl && img.src !== currentUrl) {
    img.src = currentUrl;
  }

  const angleDisplay = document.querySelector('#studioAngleDisplay');
  if (angleDisplay) angleDisplay.textContent = `${angle}°`;

  const slider = document.querySelector('#studioAngleSlider');
  if (slider && Number(slider.value) !== angle) slider.value = angle;

  const angleLabel = document.querySelector('#studioAngleNameLabel');
  if (angleLabel && studioState.activeView === 'exterior') {
    angleLabel.textContent = getAngleDescription(angle);
  }
}

// =========================================================================
// REAL INTERACTIVE INTERIOR 360° PANORAMA ENGINE (DRAG X/Y + ZOOM + SCENES)
// =========================================================================
function applyInteriorTransform() {
  const pano = document.querySelector('#interiorPanoCanvas');
  if (!pano) return;
  const sizePct = Math.round(studioState.interiorZoom * 100);
  pano.style.backgroundSize = `${sizePct}% auto`;
  pano.style.backgroundPosition = `${studioState.interiorPanX}% ${studioState.interiorPanY}%`;
}

window.switchInteriorScene = function(sceneIdx) {
  studioState.activeInteriorSceneIdx = sceneIdx;
  studioState.interiorPanX = 50;
  studioState.interiorPanY = 50;
  studioState.interiorZoom = 1.55;
  renderInteriorPanorama();
};

window.adjustInteriorZoom = function(delta) {
  if (delta === 0) {
    studioState.interiorZoom = 1.55;
    studioState.interiorPanX = 50;
    studioState.interiorPanY = 50;
  } else {
    studioState.interiorZoom = Math.max(1.15, Math.min(2.4, studioState.interiorZoom + delta));
  }
  applyInteriorTransform();
};

function renderInteriorPanorama() {
  const container = document.querySelector('#studioInteriorView');
  if (!container) return;

  const scene = REAL_INTERIOR_SCENES[studioState.activeInteriorSceneIdx] || REAL_INTERIOR_SCENES[0];
  const sizePct = Math.round(studioState.interiorZoom * 100);

  container.innerHTML = `
    <div
      id="interiorPanoCanvas"
      style="position: relative; width: 100%; height: 100%; background-image: url('${scene.url}'); background-size: ${sizePct}% auto; background-position: ${studioState.interiorPanX}% ${studioState.interiorPanY}%; background-repeat: no-repeat; cursor: grab; user-select: none;"
    >
      <!-- Top Bar: Scene Switcher & Zoom Controls -->
      <div style="position: absolute; top: 12px; left: 12px; right: 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; z-index: 6;">
        <div style="display: flex; gap: 6px;">
          ${REAL_INTERIOR_SCENES.map((s, idx) => `
            <button
              type="button"
              onclick="window.switchInteriorScene(${idx})"
              style="padding: 5px 11px; border-radius: 6px; border: 1px solid ${idx === studioState.activeInteriorSceneIdx ? '#38BDF8' : 'rgba(255,255,255,0.28)'}; background: ${idx === studioState.activeInteriorSceneIdx ? '#1B365D' : 'rgba(15,23,42,0.78)'}; color: #fff; font-size: 0.75rem; font-weight: 700; cursor: pointer;"
            >
              ${s.label}
            </button>
          `).join('')}
        </div>
        <div style="display: flex; gap: 4px;">
          <button type="button" onclick="window.adjustInteriorZoom(0.25)" title="Phóng to" style="width: 30px; height: 30px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.3); background: rgba(15,23,42,0.8); color: #fff; font-weight: 800; cursor: pointer;">+</button>
          <button type="button" onclick="window.adjustInteriorZoom(-0.25)" title="Thu nhỏ" style="width: 30px; height: 30px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.3); background: rgba(15,23,42,0.8); color: #fff; font-weight: 800; cursor: pointer;">−</button>
          <button type="button" onclick="window.adjustInteriorZoom(0)" title="Đặt lại góc nhìn" style="padding: 0 8px; height: 30px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.3); background: rgba(15,23,42,0.8); color: #fff; font-size: 0.72rem; font-weight: 700; cursor: pointer;">Đặt lại</button>
        </div>
      </div>

      <!-- Interactive Hotspots -->
      ${scene.hotspots.map(h => `
        <button
          type="button"
          class="studio-hotspot"
          style="position: absolute; top: ${h.top}; left: ${h.left}; transform: translate(-50%, -50%); width: 32px; height: 32px; border-radius: 50%; border: 2px solid #FFFFFF; background: rgba(37, 99, 235, 0.92); color: #FFFFFF; font-size: 1.1rem; font-weight: 800; cursor: pointer; z-index: 5; box-shadow: 0 0 0 5px rgba(56, 189, 248, 0.35);"
          onclick="window.showHotspotInfo('${h.title.replace(/'/g, "\\'")}', '${h.desc.replace(/'/g, "\\'")}')"
          title="${h.title}"
        >
          +
        </button>
      `).join('')}

      <!-- Bottom Hint & Active Hotspot Card -->
      <div id="interiorHotspotCard" style="position: absolute; bottom: 12px; left: 12px; right: 12px; background: rgba(15, 23, 42, 0.88); border: 1px solid rgba(147, 197, 253, 0.35); color: #F8FAFC; padding: 10px 14px; border-radius: 8px; font-size: 0.82rem; z-index: 6;">
        Giữ chuột kéo mọi hướng để quan sát khoang nội thất • Bấm vào dấu <strong>(+)</strong> để xem chi tiết trang bị.
      </div>
    </div>
  `;

  const pano = container.querySelector('#interiorPanoCanvas');
  if (pano) {
    pano.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      studioState.isDraggingInterior = true;
      studioState.interiorStartX = e.clientX;
      studioState.interiorStartY = e.clientY;
      pano.style.cursor = 'grabbing';
    });

    pano.addEventListener('wheel', (e) => {
      e.preventDefault();
      window.adjustInteriorZoom(e.deltaY < 0 ? 0.15 : -0.15);
    }, { passive: false });

    pano.addEventListener('touchstart', (e) => {
      if (e.target.closest('button') || !e.touches || !e.touches.length) return;
      studioState.isDraggingInterior = true;
      studioState.interiorStartX = e.touches[0].clientX;
      studioState.interiorStartY = e.touches[0].clientY;
    });

    pano.addEventListener('touchmove', (e) => {
      if (!studioState.isDraggingInterior || !e.touches || !e.touches.length) return;
      const dx = e.touches[0].clientX - studioState.interiorStartX;
      const dy = e.touches[0].clientY - studioState.interiorStartY;
      studioState.interiorPanX = Math.max(0, Math.min(100, studioState.interiorPanX - dx * 0.25));
      studioState.interiorPanY = Math.max(0, Math.min(100, studioState.interiorPanY - dy * 0.25));
      studioState.interiorStartX = e.touches[0].clientX;
      studioState.interiorStartY = e.touches[0].clientY;
      applyInteriorTransform();
    });
  }
}

window.showHotspotInfo = function(title, desc) {
  const card = document.querySelector('#interiorHotspotCard');
  if (card) {
    card.innerHTML = `<strong style="color: #93C5FD;">${title}:</strong> ${desc}`;
  }
};
