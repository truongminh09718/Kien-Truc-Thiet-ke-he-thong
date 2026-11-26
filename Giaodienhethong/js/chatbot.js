/**
 * Mucardi — Trợ Lý Ảo AI Consultant 24/7 & Điều Phối Chuyển Giao Sales (FR07)
 * - Tương tác hỏi đáp tự nhiên tiếng Việt 24/7
 * - Tư vấn xe theo ngân sách, số chỗ ngồi, kiểu dáng, nhiên liệu
 * - Đề xuất thẻ xe tương tác kèm nút "🔄 Xem 360° & Chi tiết" và "🚗 Đặt lái thử"
 * - Chuyển tiếp phiên tư vấn sang Chuyên viên Kinh doanh (Sales Lead Handover)
 */

(function () {
  'use strict';

  let sessionId = null;
  let isChatOpen = false;

  async function initChatbot() {
    sessionId = sessionStorage.getItem('fastcar_chat_session');
    if (!sessionId) {
      try {
        const res = await window.api.post('/api/ai/chat/session', {});
        if (res.session_id) {
          sessionId = res.session_id;
          sessionStorage.setItem('fastcar_chat_session', sessionId);
        }
      } catch (err) {
        sessionId = 'chat_' + Date.now();
        sessionStorage.setItem('fastcar_chat_session', sessionId);
      }
    }

    const form = document.querySelector('#chatMessageForm');
    if (form) {
      form.onsubmit = (e) => {
        e.preventDefault();
        submitChatMessage();
      };
    }

    const sendBtn = document.querySelector('#chatSendBtn');
    if (sendBtn) {
      sendBtn.onclick = (e) => {
        e.preventDefault();
        submitChatMessage();
      };
    }
  }

  window.toggleChatbotWindow = function () {
    const win = document.querySelector('#chatbotWindow');
    const badge = document.querySelector('#chatbotBadge');
    if (!win) return;

    isChatOpen = !isChatOpen;
    win.classList.toggle('open', isChatOpen);

    if (badge && isChatOpen) {
      badge.style.display = 'none';
    }

    if (isChatOpen) {
      const input = document.querySelector('#chatUserInput');
      if (input) setTimeout(() => input.focus(), 200);
      scrollChatToBottom();
    }
  };

  window.sendQuickPrompt = function (text) {
    if (!isChatOpen) {
      window.toggleChatbotWindow();
    }
    const input = document.querySelector('#chatUserInput');
    if (input) input.value = text;
    submitChatMessage();
  };

  window.submitChatMessage = submitChatMessage;

  async function submitChatMessage() {
    const input = document.querySelector('#chatUserInput');
    if (!input) return;

    const msg = input.value.trim();
    if (!msg) return;

    input.value = '';
    appendUserMessage(msg);
    showTypingIndicator();

    try {
      const res = await window.api.post('/api/ai/chat/message', {
        session_id: sessionId || ('chat_' + Date.now()),
        message: msg
      });

      hideTypingIndicator();

      if (res && res.reply) {
        const cleanReply = String(res.reply).replace(/FastCar/g, 'Mucardi');
        appendBotMessage(cleanReply, res.recommendations || res.recommended_cars || []);
      } else {
        appendBotMessage('Mucardi AI đã ghi nhận câu hỏi của quý khách. Quý khách vui lòng chọn dòng xe bên dưới để xem 360° hoặc đặt lịch lái thử!', []);
      }
    } catch (err) {
      hideTypingIndicator();
      console.error('[Mucardi Chatbot] Error:', err);
      appendBotMessage(
        'Dạ chào quý khách! Tại hệ thống Mucardi hiện có sẵn các dòng SUV điện (VinFast VF 8, VF 9, Mercedes EQE), Sedan hạng sang (BMW 735i, Mercedes S450, Camry HEV) và MPV thương gia (Toyota Alphard, Lexus LM 500h) với ưu đãi trả góp chỉ từ 6.5%/năm.',
        []
      );
    }
  }

  function appendUserMessage(text) {
    const list = document.querySelector('#chatMessageList');
    if (!list) return;

    const div = document.createElement('div');
    div.className = 'chat-bubble chat-bubble--user';
    div.innerHTML = `
      <div class="bubble-text">${escChat(text)}</div>
      <div class="bubble-time">${getCurrentTime()}</div>
    `;
    list.appendChild(div);
    scrollChatToBottom();
  }

  function appendBotMessage(replyText, recommendations) {
    const list = document.querySelector('#chatMessageList');
    if (!list) return;

    const formattedText = formatBotReply(replyText);

    let recsHtml = '';
    if (Array.isArray(recommendations) && recommendations.length > 0) {
      recsHtml = `
        <div class="chat-recommendations-slider">
          ${recommendations.map(car => {
            const price = car.price_formatted || new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(car.price);
            const defaultThumb = 'https://images.unsplash.com/photo-1617788138017-80ad40651399?auto=format&fit=crop&w=200&q=80';
            const safeThumb = sanitizeChatUrl(car.thumbnail, defaultThumb);
            const carIdNum = Number(car.id) || 1;
            return `
              <div class="chat-rec-card">
                <img src="${escChat(safeThumb)}" alt="${escChat(car.name)}" class="chat-rec-thumb" onerror="this.src='${defaultThumb}'" />
                <div class="chat-rec-info">
                  <div class="chat-rec-name">${escChat(car.name)}</div>
                  <div class="chat-rec-specs">${escChat(car.body_type)} • ${escChat(car.fuel_type)} • ${Number(car.seats) || 5} chỗ</div>
                  <div class="chat-rec-price">${escChat(price)}</div>
                  <div class="chat-rec-actions">
                    <button type="button" class="btn btn--sm btn--primary" data-car-name="${escChat(car.name)}" onclick="window.bookCarFromChat(${carIdNum}, this.dataset.carName)">
                      🚗 Lái thử
                    </button>
                    <button type="button" class="btn btn--sm btn--outline" onclick="window.viewCarFromChat(${carIdNum})">
                      🔄 Xem 360°
                    </button>
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    const div = document.createElement('div');
    div.className = 'chat-bubble chat-bubble--bot';
    div.innerHTML = `
      <div class="bot-avatar-badge">🤖</div>
      <div class="bubble-body">
        <div class="bubble-sender">Mucardi AI Consultant 24/7</div>
        <div class="bubble-text">${formattedText}</div>
        ${recsHtml}
        <div class="bubble-time">${getCurrentTime()}</div>
      </div>
    `;

    list.appendChild(div);
    scrollChatToBottom();
  }

  window.bookCarFromChat = function (carId, carName) {
    if (typeof window.openBookingModal === 'function') {
      window.openBookingModal(carId, carName);
    }
  };

  window.viewCarFromChat = function (carId) {
    if (typeof window.openCarDetailModal === 'function') {
      window.openCarDetailModal(carId);
    }
  };

  function showTypingIndicator() {
    const list = document.querySelector('#chatMessageList');
    if (!list) return;

    hideTypingIndicator();
    const div = document.createElement('div');
    div.id = 'chatTypingIndicator';
    div.className = 'chat-bubble chat-bubble--bot typing';
    div.innerHTML = `
      <div class="bot-avatar-badge">🤖</div>
      <div class="typing-dots">
        <span></span><span></span><span></span>
      </div>
    `;
    list.appendChild(div);
    scrollChatToBottom();
  }

  function hideTypingIndicator() {
    const el = document.querySelector('#chatTypingIndicator');
    if (el) el.remove();
  }

  function scrollChatToBottom() {
    const list = document.querySelector('#chatMessageList');
    if (list) {
      setTimeout(() => {
        list.scrollTop = list.scrollHeight;
      }, 50);
    }
  }

  function formatBotReply(text) {
    if (!text) return '';
    return escChat(text)
      .replace(/\n\n/g, '<br><br>')
      .replace(/\n/g, '<br>')
      .replace(/• (.*?)(<br>|$)/g, '<li style="margin-left: 14px;">$1</li>');
  }

  function getCurrentTime() {
    const d = new Date();
    return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
  }

  function escChat(str) {
    if (window.api && typeof window.api.escapeHtml === 'function') return window.api.escapeHtml(str);
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeChatUrl(url, fallback = '') {
    if (window.api && typeof window.api.sanitizeUrl === 'function') return window.api.sanitizeUrl(url, fallback);
    const t = String(url || '').trim();
    return /^(https?:\/\/|\/(?!\/)|assets\/)/i.test(t) ? t : fallback;
  }

  window.openSalesHandoverModal = function () {
    const modal = document.querySelector('#chatHandoverModal');
    if (!modal) return;
    modal.classList.add('open');
    modal.classList.add('show');

    try {
      const uStr = localStorage.getItem('fastcar_user');
      if (uStr) {
        const u = JSON.parse(uStr);
        const nameInp = document.querySelector('#handoverCustomerName');
        const phoneInp = document.querySelector('#handoverCustomerPhone');
        if (nameInp && !nameInp.value) nameInp.value = u.full_name || u.name || '';
        if (phoneInp && !phoneInp.value) phoneInp.value = u.phone || '';
      }
    } catch (e) {}
  };

  window.closeSalesHandoverModal = function () {
    const modal = document.querySelector('#chatHandoverModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.classList.remove('show');
  };

  window.submitSalesHandover = async function (event) {
    if (event) event.preventDefault();

    const nameInp = document.querySelector('#handoverCustomerName');
    const phoneInp = document.querySelector('#handoverCustomerPhone');
    const notesInp = document.querySelector('#handoverNotes');

    const customerName = (nameInp?.value || '').trim();
    const contactPhone = (phoneInp?.value || '').trim();
    const notes = (notesInp?.value || '').trim();

    if (!customerName || !contactPhone) {
      window.api.showToast('Vui lòng nhập họ tên và số điện thoại liên hệ!', 'error');
      return;
    }

    try {
      await window.api.post('/api/ai/chat/handover', {
        session_id: sessionId,
        customer_name: customerName,
        contact_phone: contactPhone,
        notes: notes
      });

      window.closeSalesHandoverModal();
      window.api.showToast('Đã chuyển tiếp yêu cầu tư vấn sang Chuyên viên Sales!', 'success');

      appendBotMessage(
        `🎉 Yêu cầu của quý khách (${customerName} - ${contactPhone}) đã được chuyển giao thành công đến Chuyên viên Kinh doanh Mucardi (Sales). Chuyên viên sẽ gọi điện tư vấn trực tiếp trong vòng 15 phút!`,
        []
      );
    } catch (err) {
      console.error('[Chatbot] Handover error:', err);
      window.api.showToast('Không thể chuyển tiếp yêu cầu lúc này. Hotline: 0912.345.678', 'error');
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initChatbot);
  } else {
    initChatbot();
  }
})();
