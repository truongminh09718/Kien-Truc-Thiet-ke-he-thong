/**
 * FastCar Smart Search AI Module (FR04)
 * - Autocomplete with debounced live suggestions
 * - Voice Search AI with Vietnamese speech recognition & intent extraction
 * - Visual Image Search AI with preset samples & drag-and-drop classifier
 */

(function () {
  'use strict';

  let debounceTimer = null;
  let speechRecognizer = null;
  let isListening = false;

  // ==========================================
  // 1. AUTOCOMPLETE ENGINE
  // ==========================================

  function initAutocomplete() {
    const queryInput = document.querySelector('#queryFilter');
    const menu = document.querySelector('#searchAutocompleteMenu');
    if (!queryInput || !menu) return;

    queryInput.addEventListener('input', (e) => {
      const q = e.target.value.trim();
      clearTimeout(debounceTimer);

      if (q.length < 1) {
        menu.style.display = 'none';
        menu.innerHTML = '';
        return;
      }

      debounceTimer = setTimeout(async () => {
        try {
          const res = await window.api.get('/api/cars/autocomplete', { q });
          const items = res.suggestions || res.data || [];
          renderAutocompleteSuggestions(items, q);
        } catch (err) {
          console.warn('[Autocomplete] Error fetching suggestions:', err);
        }
      }, 200);
    });

    // Close autocomplete on click outside
    document.addEventListener('click', (e) => {
      if (!queryInput.contains(e.target) && !menu.contains(e.target)) {
        menu.style.display = 'none';
      }
    });
  }

  function renderAutocompleteSuggestions(items, query) {
    const menu = document.querySelector('#searchAutocompleteMenu');
    if (!menu) return;

    if (!items || items.length === 0) {
      menu.innerHTML = `
        <div class="autocomplete-empty">
          <span>Không tìm thấy xe nào khớp với "${escapeHtml(query)}"</span>
        </div>
      `;
      menu.style.display = 'block';
      return;
    }

    const html = items.map((car) => {
      const formattedPrice = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(car.price);
      const defaultThumb = 'https://images.unsplash.com/photo-1617788138017-80ad40651399?auto=format&fit=crop&w=120&q=80';
      const safeThumb = sanitizeUrlSearch(car.thumbnail, defaultThumb);
      return `
        <div class="autocomplete-item" data-car-name="${escapeHtml(car.name)}" onclick="window.selectAutocompleteItem(${Number(car.id) || 0}, this.dataset.carName)">
          <img src="${escapeHtml(safeThumb)}" alt="${escapeHtml(car.name)}" class="autocomplete-thumb" onerror="this.src='${defaultThumb}'" />
          <div class="autocomplete-info">
            <div class="autocomplete-name">${highlightMatch(car.name, query)}</div>
            <div class="autocomplete-meta">
              <span class="badge badge--pill badge--navy" style="font-size: 0.72rem; padding: 2px 6px;">${escapeHtml(car.brand || 'FastCar')}</span>
              <span class="badge badge--pill badge--silver" style="font-size: 0.72rem; padding: 2px 6px;">${escapeHtml(car.body_type)}</span>
              <span class="badge badge--pill badge--blue" style="font-size: 0.72rem; padding: 2px 6px;">${escapeHtml(car.fuel_type)}</span>
            </div>
          </div>
          <div class="autocomplete-price">${formattedPrice}</div>
        </div>
      `;
    }).join('');

    menu.innerHTML = html;
    menu.style.display = 'block';
  }

  window.selectAutocompleteItem = function (carId, carName) {
    const queryInput = document.querySelector('#queryFilter');
    const menu = document.querySelector('#searchAutocompleteMenu');
    if (queryInput) queryInput.value = carName;
    if (menu) menu.style.display = 'none';

    // Trigger car detail modal directly if available
    if (typeof window.openCarDetailModal === 'function') {
      window.openCarDetailModal(carId);
    } else if (typeof window.fetchCars === 'function') {
      window.fetchCars();
    }
  };

  function highlightMatch(text, query) {
    if (!query) return escapeHtml(text);
    const regex = new RegExp(`(${escapeRegExp(query)})`, 'gi');
    return escapeHtml(text).replace(regex, '<mark class="search-highlight">$1</mark>');
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function escapeHtml(str) {
    if (window.api && window.api.escapeHtml) return window.api.escapeHtml(str);
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrlSearch(url, fallback = '') {
    if (window.api && window.api.sanitizeUrl) return window.api.sanitizeUrl(url, fallback);
    const t = String(url || '').trim();
    return /^(https?:\/\/|\/(?!\/)|assets\/)/i.test(t) ? t : fallback;
  }

  // ==========================================
  // 2. VOICE SEARCH AI (NLP PARSER)
  // ==========================================

  window.openVoiceSearchModal = function () {
    const modal = document.querySelector('#voiceSearchModal');
    if (!modal) return;
    modal.classList.add('show');
    resetVoiceSearchState();
  };

  window.closeVoiceSearchModal = function () {
    const modal = document.querySelector('#voiceSearchModal');
    if (!modal) return;
    modal.classList.remove('show');
    stopVoiceRecognition();
  };

  function resetVoiceSearchState() {
    const statusText = document.querySelector('#voiceStatusText');
    const visualizer = document.querySelector('#voiceVisualizer');
    const resultBox = document.querySelector('#voiceResultsContainer');
    const input = document.querySelector('#voiceSpeechInput');

    if (statusText) statusText.textContent = 'Bấm micro để nói hoặc chọn câu gợi ý bên dưới...';
    if (visualizer) visualizer.classList.remove('active');
    if (resultBox) resultBox.style.display = 'none';
    if (input) input.value = '';
    isListening = false;
  }

  window.toggleVoiceRecognition = function () {
    if (isListening) {
      stopVoiceRecognition();
    } else {
      startVoiceRecognition();
    }
  };

  function startVoiceRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const statusText = document.querySelector('#voiceStatusText');
    const visualizer = document.querySelector('#voiceVisualizer');
    const micBtn = document.querySelector('#voiceMicBtn');

    if (!SpeechRecognition) {
      if (statusText) {
        statusText.innerHTML = '⚠️ Trình duyệt không hỗ trợ Web Speech API trực tiếp. Vui lòng chọn câu gợi ý hoặc nhập văn bản mô phỏng.';
      }
      return;
    }

    try {
      speechRecognizer = new SpeechRecognition();
      speechRecognizer.lang = 'vi-VN';
      speechRecognizer.interimResults = true;
      speechRecognizer.continuous = false;

      speechRecognizer.onstart = () => {
        isListening = true;
        if (statusText) statusText.textContent = 'Đang lắng nghe bạn nói... (Hãy nói bằng tiếng Việt)';
        if (visualizer) visualizer.classList.add('active');
        if (micBtn) micBtn.classList.add('recording');
      };

      speechRecognizer.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map(r => r[0].transcript)
          .join('');
        const input = document.querySelector('#voiceSpeechInput');
        if (input) input.value = transcript;
      };

      speechRecognizer.onerror = (event) => {
        console.warn('[VoiceSearch] Speech error:', event.error);
        if (statusText) {
          statusText.textContent = `Lỗi nhận diện âm thanh (${event.error}). Vui lòng bấm câu gợi ý bên dưới.`;
        }
        stopVoiceRecognition();
      };

      speechRecognizer.onend = () => {
        stopVoiceRecognition();
        const input = document.querySelector('#voiceSpeechInput');
        if (input && input.value.trim()) {
          window.submitVoiceQuery(input.value.trim());
        }
      };

      speechRecognizer.start();
    } catch (err) {
      console.warn('[VoiceSearch] Start failed:', err);
      stopVoiceRecognition();
    }
  }

  function stopVoiceRecognition() {
    isListening = false;
    const visualizer = document.querySelector('#voiceVisualizer');
    const micBtn = document.querySelector('#voiceMicBtn');
    if (visualizer) visualizer.classList.remove('active');
    if (micBtn) micBtn.classList.remove('recording');

    if (speechRecognizer) {
      try {
        speechRecognizer.stop();
      } catch (e) {}
      speechRecognizer = null;
    }
  }

  window.selectVoicePrompt = function (promptText) {
    const input = document.querySelector('#voiceSpeechInput');
    if (input) input.value = promptText;
    window.submitVoiceQuery(promptText);
  };

  window.submitVoiceQuery = async function (text) {
    const query = text || (document.querySelector('#voiceSpeechInput')?.value || '').trim();
    if (!query) return;

    const statusText = document.querySelector('#voiceStatusText');
    const resultBox = document.querySelector('#voiceResultsContainer');
    if (statusText) statusText.textContent = 'FastCar AI đang phân tích ý định tìm kiếm...';

    try {
      const res = await window.api.post('/api/ai/voice-search', { speech_text: query });
      if (res.success) {
        renderVoiceResults(res);
      } else {
        if (statusText) statusText.textContent = 'Không tìm thấy kết quả phù hợp. Hãy thử câu nói khác.';
      }
    } catch (err) {
      console.error('[VoiceSearch] Error submitting voice search:', err);
      if (statusText) statusText.textContent = 'Lỗi kết nối tới máy chủ AI.';
    }
  };

  function renderVoiceResults(data) {
    const resultBox = document.querySelector('#voiceResultsContainer');
    const intentBox = document.querySelector('#voiceParsedIntent');
    const carList = document.querySelector('#voiceMatchedCars');
    const statusText = document.querySelector('#voiceStatusText');

    if (!resultBox || !intentBox || !carList) return;

    const intent = data.parsed_intent || {};
    const cars = data.matched_cars || [];

    if (statusText) statusText.textContent = `AI đã nhận diện và tìm thấy ${cars.length} mẫu xe tương thích!`;

    // Render parsed intent tags
    let tags = [];
    if (intent.brand) tags.push(`<span class="badge badge--pill badge--navy">Hãng: ${escapeHtml(intent.brand)}</span>`);
    if (intent.body_type) tags.push(`<span class="badge badge--pill badge--silver">Kiểu dáng: ${escapeHtml(intent.body_type)}</span>`);
    if (intent.fuel_type) tags.push(`<span class="badge badge--pill badge--blue">Nhiên liệu: ${escapeHtml(intent.fuel_type)}</span>`);
    if (intent.seats) tags.push(`<span class="badge badge--pill badge--gold">${escapeHtml(intent.seats)} chỗ</span>`);
    if (intent.max_price) {
      const maxFormatted = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(intent.max_price);
      tags.push(`<span class="badge badge--pill badge--emerald">Ngân sách: ≤ ${maxFormatted}</span>`);
    }

    intentBox.innerHTML = `
      <div style="font-size: 0.85rem; color: var(--color-navy); font-weight: 700; margin-bottom: 6px;">
        🤖 Trích xuất ý định AI (Vietnamese NLP):
      </div>
      <div style="display: flex; gap: 6px; flex-wrap: wrap;">
        ${tags.length > 0 ? tags.join('') : '<span class="badge badge--pill badge--silver">Tìm kiếm chung</span>'}
      </div>
    `;

    // Render cars list
    if (cars.length === 0) {
      carList.innerHTML = `<div style="text-align: center; color: var(--color-text-muted); padding: 16px;">Không tìm thấy mẫu xe phù hợp tiêu chí.</div>`;
    } else {
      carList.innerHTML = cars.map(car => {
        const formattedPrice = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(car.price);
        const defaultThumb = 'https://images.unsplash.com/photo-1617788138017-80ad40651399?auto=format&fit=crop&w=160&q=80';
        const safeThumb = sanitizeUrlSearch(car.thumbnail, defaultThumb);
        return `
          <div class="voice-car-item">
            <img src="${escapeHtml(safeThumb)}" alt="${escapeHtml(car.name)}" class="voice-car-thumb" onerror="this.src='${defaultThumb}'" />
            <div class="voice-car-info">
              <div class="voice-car-name">${escapeHtml(car.name)}</div>
              <div class="voice-car-meta">
                <span>${escapeHtml(car.body_type)}</span> • <span>${escapeHtml(car.fuel_type)}</span> • <span>${Number(car.seats) || 5} chỗ</span>
              </div>
              <div class="voice-car-price">${formattedPrice}</div>
            </div>
            <div class="voice-car-actions">
              <button class="btn btn--primary btn--sm" onclick="window.selectVoiceCar(${Number(car.id) || 0})">🚗 Lái thử</button>
            </div>
          </div>
        `;
      }).join('');
    }

    resultBox.style.display = 'block';
  }

  window.selectVoiceCar = function (carId) {
    window.closeVoiceSearchModal();
    if (typeof window.openBookingModal === 'function') {
      window.openBookingModal(carId);
    } else if (typeof window.openCarDetailModal === 'function') {
      window.openCarDetailModal(carId);
    }
  };

  // ==========================================
  // 3. IMAGE SEARCH AI (FEATURE CLASSIFIER)
  // ==========================================

  window.openImageSearchModal = function () {
    const modal = document.querySelector('#imageSearchModal');
    if (!modal) return;
    modal.classList.add('show');
    resetImageSearchState();
  };

  window.closeImageSearchModal = function () {
    const modal = document.querySelector('#imageSearchModal');
    if (!modal) return;
    modal.classList.remove('show');
  };

  function resetImageSearchState() {
    const dropzone = document.querySelector('#imageDropzone');
    const preview = document.querySelector('#imageUploadPreview');
    const resultBox = document.querySelector('#imageResultsContainer');
    const statusText = document.querySelector('#imageStatusText');

    if (dropzone) dropzone.style.display = 'block';
    if (preview) {
      preview.style.display = 'none';
      preview.src = '';
    }
    if (resultBox) resultBox.style.display = 'none';
    if (statusText) statusText.textContent = 'Kéo thả ảnh xe vào đây hoặc chọn loại xe mẫu bên dưới:';
  }

  window.selectPresetImageSample = async function (sampleType) {
    const statusText = document.querySelector('#imageStatusText');
    if (statusText) statusText.textContent = `Đang phân tích hình ảnh mẫu ${sampleType.toUpperCase()} bằng AI...`;

    try {
      const res = await window.api.post('/api/ai/image-search', { sample_type: sampleType });
      if (res.success) {
        renderImageResults(res);
      }
    } catch (err) {
      console.error('[ImageSearch] Error with preset sample:', err);
      if (statusText) statusText.textContent = 'Lỗi phân tích hình ảnh mẫu.';
    }
  };

  window.handleImageFileInput = async function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    // Show preview
    const reader = new FileReader();
    reader.onload = (e) => {
      const preview = document.querySelector('#imageUploadPreview');
      const dropzone = document.querySelector('#imageDropzone');
      if (preview) {
        preview.src = e.target.result;
        preview.style.display = 'block';
      }
      if (dropzone) dropzone.style.display = 'none';
    };
    reader.readAsDataURL(file);

    // Upload via FormData
    const formData = new FormData();
    formData.append('image', file);

    const statusText = document.querySelector('#imageStatusText');
    if (statusText) statusText.textContent = 'FastCar AI Vision đang trích xuất đặc trưng kiểu dáng...';

    try {
      const apiBase = typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : '';
      const response = await fetch(`${apiBase}/api/ai/image-search`, {
        method: 'POST',
        body: formData
      });
      const data = await response.json();
      if (data.success) {
        renderImageResults(data);
      } else {
        if (statusText) statusText.textContent = data.error || 'Không nhận diện được xe trong ảnh.';
      }
    } catch (err) {
      console.error('[ImageSearch] Error uploading image:', err);
      if (statusText) statusText.textContent = 'Lỗi khi gửi ảnh lên máy chủ AI.';
    }
  };

  function renderImageResults(data) {
    const resultBox = document.querySelector('#imageResultsContainer');
    const detectedBox = document.querySelector('#imageDetectedFeatures');
    const carList = document.querySelector('#imageMatchedCars');
    const statusText = document.querySelector('#imageStatusText');

    if (!resultBox || !detectedBox || !carList) return;

    const detected = data.detected || data.detected_features || {};
    const cars = data.matched_cars || [];
    const confidencePct = Math.round((detected.confidence || 0.94) * 100);

    if (statusText) statusText.textContent = `Nhận diện hoàn tất (Độ tin cậy: ${confidencePct}%). Tìm thấy ${cars.length} mẫu xe tương thích:`;

    detectedBox.innerHTML = `
      <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center; justify-content: center; margin-bottom: 12px;">
        <span class="badge badge--pill badge--navy" style="font-size: 0.82rem;">Kiểu dáng: <strong>${escapeHtml(detected.body_type || detected.body || 'SUV')}</strong></span>
        <span class="badge badge--pill badge--silver" style="font-size: 0.82rem;">Màu sắc: <strong>${escapeHtml(detected.color || 'Trắng')}</strong></span>
        <span class="badge badge--pill badge--emerald" style="font-size: 0.82rem;">Độ khớp AI: <strong>${confidencePct}%</strong></span>
      </div>
    `;

    if (cars.length === 0) {
      carList.innerHTML = `<div style="text-align: center; color: var(--color-text-muted);">Không có mẫu xe phù hợp.</div>`;
    } else {
      carList.innerHTML = cars.map(car => {
        const formattedPrice = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(car.price);
        const defaultThumb = 'https://images.unsplash.com/photo-1617788138017-80ad40651399?auto=format&fit=crop&w=160&q=80';
        const safeThumb = sanitizeUrlSearch(car.thumbnail, defaultThumb);
        return `
          <div class="voice-car-item">
            <img src="${escapeHtml(safeThumb)}" alt="${escapeHtml(car.name)}" class="voice-car-thumb" onerror="this.src='${defaultThumb}'" />
            <div class="voice-car-info">
              <div class="voice-car-name">${escapeHtml(car.name)}</div>
              <div class="voice-car-meta">
                <span>${escapeHtml(car.body_type)}</span> • <span>${escapeHtml(car.fuel_type)}</span> • <span>${Number(car.seats) || 5} chỗ</span>
              </div>
              <div class="voice-car-price">${formattedPrice}</div>
            </div>
            <div class="voice-car-actions">
              <button class="btn btn--primary btn--sm" onclick="window.selectVoiceCar(${Number(car.id) || 0})">🚗 Lái thử</button>
            </div>
          </div>
        `;
      }).join('');
    }

    resultBox.style.display = 'block';
  }

  // Initialize on DOM Ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAutocomplete);
  } else {
    initAutocomplete();
  }
})();
