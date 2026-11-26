/**
 * Mucardi — Hệ Thống Xác Thực & Quản Lý Phiên Người Dùng (FR01, FR02)
 * - Chuyển đổi Đăng nhập / Đăng ký tài khoản mới
 * - Xác thực mã CAPTCHA sinh ngẫu nhiên bắt buộc chữ IN HOA khi đăng nhập
 * - Đăng nhập OAuth 2.0 thực tế qua Google, Facebook, Zalo (yêu cầu nhập tài khoản & mật khẩu)
 * - Đăng ký xác thực mã OTP gửi qua Email khách hàng (tích hợp Nodemailer SMTP & thông báo hộp thư đến)
 * - Bảo mật 2 lớp (2FA TOTP) cho Quản trị viên
 */

document.addEventListener('DOMContentLoaded', () => {
  initAuthUI();
});

let pendingOtpIdentifier = null;
let pendingRegisterPayload = null;
let pending2faTempToken = null;
let otpCountdownInterval = null;
let selectedSocialProvider = 'google';
let currentLoginCaptcha = '';

function escAuth(v) {
  return (window.api && window.api.escapeHtml) ? window.api.escapeHtml(v) : String(v ?? '');
}

function initAuthUI() {
  updateHeaderAuthState();
  setupAuthModalListeners();
  generateLoginCaptcha();

  const params = new URLSearchParams(window.location.search);
  const authParam = params.get('auth');
  if (authParam === 'login' || authParam === 'register') {
    setTimeout(() => window.openAuthModal(authParam), 250);
  }
}

/**
 * Generate a random 6-character UPPERCASE Captcha and render onto #loginCaptchaCanvas
 */
window.generateLoginCaptcha = function() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  currentLoginCaptcha = code;

  const canvas = document.querySelector('#loginCaptchaCanvas');
  if (!canvas) return code;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  // Background
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 0, w, h);

  // Security noise lines
  for (let i = 0; i < 5; i++) {
    ctx.strokeStyle = i % 2 === 0 ? '#94A3B8' : '#CBD5E1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.random() * w * 0.2, Math.random() * h);
    ctx.bezierCurveTo(
      w * 0.3, Math.random() * h,
      w * 0.7, Math.random() * h,
      w, Math.random() * h
    );
    ctx.stroke();
  }

  // Noise dots
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = '#64748B';
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  }

  // Draw each UPPERCASE character
  ctx.font = 'bold 22px "Plus Jakarta Sans", monospace';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const x = 18 + i * 21;
    const y = h / 2 + (Math.random() * 6 - 3);
    const angle = (Math.random() - 0.5) * 0.28;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = i % 2 === 0 ? '#1B365D' : '#1E40AF';
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }

  const inp = document.querySelector('#loginCaptchaInput');
  if (inp) inp.value = '';
  return code;
};

function updateHeaderAuthState() {
  const authContainer = document.querySelector('#headerAuthActions');
  if (!authContainer) return;

  const user = window.api.getUser();
  const token = window.api.getToken();

  if (user && token) {
    const isAdmin = user.role === 'admin' || user.role === 'staff';
    const displayName = user.full_name || user.email || 'Khách hàng';
    const roleBadge = user.role === 'admin' ? 'Quản trị viên' : (user.role === 'staff' ? 'Nhân viên kinh doanh' : 'Khách hàng thành viên');
    authContainer.innerHTML = `
      <div class="user-profile-menu">
        <button class="user-profile-btn" id="userProfileBtn" onclick="toggleUserDropdown(event)">
          <div class="user-avatar">${escAuth(displayName.charAt(0).toUpperCase())}</div>
          <div style="text-align: left; line-height: 1.2;">
            <div style="font-weight: 700; font-size: 0.86rem; color: var(--color-navy);">${escAuth(displayName)}</div>
            <div style="font-size: 0.72rem; color: var(--color-text-muted); font-weight: 600;">${escAuth(roleBadge)}</div>
          </div>
          <span style="font-size: 0.72rem; color: var(--color-text-muted);">▾</span>
        </button>
        <div class="user-dropdown" id="userDropdown">
          <div style="padding: 12px 16px; background: #F8FAFC; border-bottom: 1px solid #E2E8F0;">
            <div style="font-weight: 800; color: var(--color-navy); font-size: 0.9rem;">${escAuth(displayName)}</div>
            <div style="font-size: 0.78rem; color: var(--color-text-muted); margin-top: 2px;">${escAuth(user.email || user.phone || '')}</div>
          </div>
          ${isAdmin ? `<a href="admin.html" class="user-dropdown-item" style="font-weight: 700; color: var(--color-navy);">Cổng Quản trị hệ thống</a>` : ''}
          <a href="#inventory" class="user-dropdown-item" onclick="window.openBookingModal && window.openBookingModal(); return false;">Đặt lịch lái thử</a>
          <a href="#compareSection" class="user-dropdown-item">So sánh mẫu xe</a>
          <div class="user-dropdown-divider"></div>
          <a href="#" class="user-dropdown-item" style="color: var(--color-crimson); font-weight: 700;" onclick="handleLogout(event)">Đăng xuất</a>
        </div>
      </div>
    `;
  } else {
    // Public customer navbar: NO Admin link exposed to guests
    authContainer.innerHTML = `
      <div style="display: flex; align-items: center; gap: 8px;">
        <button class="btn btn--outline btn--sm" onclick="openAuthModal('login')">Đăng nhập</button>
        <button class="btn btn--primary btn--sm" onclick="openAuthModal('register')">Đăng ký</button>
      </div>
    `;
  }
}

window.toggleUserDropdown = function(e) {
  e.stopPropagation();
  const dropdown = document.querySelector('#userDropdown');
  if (dropdown) {
    dropdown.classList.toggle('show');
  }
};

document.addEventListener('click', () => {
  const dropdown = document.querySelector('#userDropdown');
  if (dropdown && dropdown.classList.contains('show')) {
    dropdown.classList.remove('show');
  }
});

window.handleLogout = function(e) {
  if (e) e.preventDefault();
  window.api.logout();
};

window.openAuthModal = function(tab = 'login') {
  const modal = document.querySelector('#authModal');
  if (!modal) return;

  switchAuthTab(tab);
  if (tab === 'login') {
    generateLoginCaptcha();
  }
  modal.classList.add('open');
};

window.closeAuthModal = function() {
  const modal = document.querySelector('#authModal');
  if (modal) {
    modal.classList.remove('open');
  }
  if (otpCountdownInterval) {
    clearInterval(otpCountdownInterval);
  }
};

window.switchAuthTab = function(tab) {
  const containers = [
    '#loginFormContainer',
    '#registerFormContainer',
    '#otpFormContainer',
    '#twoFactorFormContainer',
    '#socialAuthContainer'
  ];
  containers.forEach(sel => {
    const el = document.querySelector(sel);
    if (el) el.style.display = 'none';
  });

  const tabLoginBtn = document.querySelector('#tabLoginBtn');
  const tabRegisterBtn = document.querySelector('#tabRegisterBtn');
  const modeBanner = document.querySelector('#authCurrentModeBanner');

  if (tabLoginBtn) tabLoginBtn.classList.remove('active');
  if (tabRegisterBtn) tabRegisterBtn.classList.remove('active');

  if (tab === 'login') {
    const el = document.querySelector('#loginFormContainer');
    if (el) el.style.display = 'block';
    if (tabLoginBtn) tabLoginBtn.classList.add('active');
    if (modeBanner) {
      modeBanner.style.background = '#1B365D';
      modeBanner.innerHTML = 'Chế độ hiện tại: <strong>ĐĂNG NHẬP HỆ THỐNG</strong>';
    }
    generateLoginCaptcha();
  } else if (tab === 'register') {
    const el = document.querySelector('#registerFormContainer');
    if (el) el.style.display = 'block';
    if (tabRegisterBtn) tabRegisterBtn.classList.add('active');
    if (modeBanner) {
      modeBanner.style.background = '#0F766E';
      modeBanner.innerHTML = 'Chế độ hiện tại: <strong>ĐĂNG KÝ TÀI KHOẢN MỚI</strong>';
    }
  } else if (tab === 'otp') {
    const el = document.querySelector('#otpFormContainer');
    if (el) el.style.display = 'block';
    if (tabRegisterBtn) tabRegisterBtn.classList.add('active');
    if (modeBanner) {
      modeBanner.style.background = '#1E40AF';
      modeBanner.innerHTML = 'Bước xác thực: <strong>NHẬP MÃ OTP ĐÃ GỬI QUA EMAIL</strong>';
    }
  } else if (tab === '2fa') {
    const el = document.querySelector('#twoFactorFormContainer');
    if (el) el.style.display = 'block';
    if (tabLoginBtn) tabLoginBtn.classList.add('active');
    if (modeBanner) {
      modeBanner.style.background = '#1E3A8A';
      modeBanner.innerHTML = 'Bảo mật 2 lớp: <strong>XÁC THỰC MÃ TOTP QUẢN TRỊ VIÊN</strong>';
    }
  } else if (tab === 'social') {
    const el = document.querySelector('#socialAuthContainer');
    if (el) el.style.display = 'block';
    if (tabLoginBtn) tabLoginBtn.classList.add('active');
    if (modeBanner) {
      modeBanner.style.background = '#1B365D';
      modeBanner.innerHTML = 'Liên kết tài khoản: <strong>XÁC THỰC ĐĂNG NHẬP MẠNG XÃ HỘI</strong>';
    }
  }
};

function resumePendingActionAfterLogin() {
  if (window._pendingBookingAfterLogin) {
    const pending = window._pendingBookingAfterLogin;
    window._pendingBookingAfterLogin = null;
    if (typeof window.openBookingModal === 'function') {
      setTimeout(() => {
        window.openBookingModal(pending.carId, pending.carName);
      }, 220);
    }
  }
}

function setupAuthModalListeners() {
  // 1. Login form submission with strict UPPERCASE CAPTCHA verification
  const loginForm = document.querySelector('#loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const identifier = document.querySelector('#loginIdentifier').value.trim();
      const password = document.querySelector('#loginPassword').value;
      const captchaInputEl = document.querySelector('#loginCaptchaInput');
      const captchaVal = captchaInputEl ? captchaInputEl.value.trim() : '';

      // Enforce strict UPPERCASE Captcha verification
      if (!captchaVal) {
        window.api.showToast('Vui lòng nhập mã xác thực Captcha (chữ IN HOA)', 'error');
        return;
      }
      if (captchaVal !== captchaVal.toUpperCase()) {
        window.api.showToast('Mã Captcha bắt buộc phải nhập bằng chữ IN HOA!', 'error');
        generateLoginCaptcha();
        return;
      }
      if (captchaVal !== currentLoginCaptcha) {
        window.api.showToast('Mã xác thực Captcha không chính xác. Vui lòng nhập lại!', 'error');
        generateLoginCaptcha();
        return;
      }

      try {
        const res = await window.api.post('/api/auth/login', { identifier, password });

        if (res.require_2fa) {
          pending2faTempToken = res.temp_token;
          switchAuthTab('2fa');
          window.api.showToast('Vui lòng nhập mã bảo mật 2FA gồm 6 chữ số', 'info');
        } else {
          window.api.setToken(res.token);
          window.api.setUser(res.user);
          window.api.showToast(`Đăng nhập thành công. Xin chào ${res.user.full_name || 'Quý khách'}!`, 'success');
          closeAuthModal();
          updateHeaderAuthState();
          resumePendingActionAfterLogin();
        }
      } catch (err) {
        generateLoginCaptcha();
        window.api.showToast(err.message, 'error');
      }
    });
  }

  // 2. Register form submission -> Send OTP to Customer Email
  const registerForm = document.querySelector('#registerForm');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const full_name = document.querySelector('#regFullName').value.trim();
      const email = document.querySelector('#regEmail').value.trim();
      const phone = document.querySelector('#regPhone').value.trim();
      const password = document.querySelector('#regPassword').value;

      await triggerRegisterOtpRequest({ full_name, email, phone, password });
    });
  }

  // 3. OTP Verification form submission
  const otpForm = document.querySelector('#otpForm');
  if (otpForm) {
    otpForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = document.querySelector('#otpCodeInput').value.trim();

      try {
        const res = await window.api.post('/api/auth/verify-otp', {
          identifier: pendingOtpIdentifier,
          code
        });

        window.api.setToken(res.token);
        window.api.setUser(res.user);
        window.api.showToast(`Xác thực tài khoản thành công! Chào mừng ${res.user.full_name}.`, 'success');
        closeAuthModal();
        updateHeaderAuthState();
        resumePendingActionAfterLogin();
      } catch (err) {
        window.api.showToast(err.message, 'error');
      }
    });
  }

  // 4. 2FA Verification form submission
  const twoFactorForm = document.querySelector('#twoFactorForm');
  if (twoFactorForm) {
    twoFactorForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const totp_code = document.querySelector('#twoFactorCodeInput').value.trim();

      try {
        const res = await window.api.post('/api/auth/verify-2fa', {
          temp_token: pending2faTempToken,
          totp_code
        });

        window.api.setToken(res.token);
        window.api.setUser(res.user);
        window.api.showToast('Xác thực 2FA thành công!', 'success');
        closeAuthModal();
        updateHeaderAuthState();

        const redirect = new URLSearchParams(window.location.search).get('redirect');
        if (redirect === 'admin') {
          window.location.href = 'admin.html';
        } else {
          resumePendingActionAfterLogin();
        }
      } catch (err) {
        window.api.showToast(err.message, 'error');
      }
    });
  }
}

async function triggerRegisterOtpRequest(payload) {
  const submitBtn = document.querySelector('#registerForm button[type="submit"]');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang gửi mã OTP tới Email của bạn...';
  }

  try {
    const res = await window.api.post('/api/auth/register', payload);
    pendingOtpIdentifier = payload.email;
    pendingRegisterPayload = payload;
    switchAuthTab('otp');

    renderOtpEmailNotification(payload.email, res);
    startOtpCountdown();
    window.api.showToast(
      res.email_sent_real
        ? `Mã OTP 6 chữ số đã được gửi trực tiếp tới hộp thư ${payload.email}!`
        : `Đã khởi tạo mã OTP cho ${payload.email}.`,
      'success'
    );
  } catch (err) {
    // If email already registered previously but unverified, allow resending OTP to that email
    if (err.message && err.message.includes('đã tồn tại')) {
      try {
        const resendRes = await window.api.post('/api/auth/resend-otp', {
          email: payload.email,
          full_name: payload.full_name
        });
        pendingOtpIdentifier = payload.email;
        pendingRegisterPayload = payload;
        switchAuthTab('otp');
        renderOtpEmailNotification(payload.email, resendRes);
        startOtpCountdown();
        window.api.showToast(
          resendRes.email_sent_real
            ? `Đã gửi lại mã OTP mới trực tiếp tới hộp thư ${payload.email}!`
            : `Đã gửi lại mã OTP mới cho ${payload.email}.`,
          'success'
        );
        return;
      } catch (e2) {
        window.api.showToast(err.message, 'error');
      }
    } else {
      window.api.showToast(err.message, 'error');
    }
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Gửi mã xác thực OTP qua Email';
    }
  }
}

function renderOtpEmailNotification(email, res) {
  const emailSentReal = Boolean(res && res.email_sent_real);
  const smtpError = res && res.smtp_error ? res.smtp_error : null;

  const otpInfo = document.querySelector('#otpInfoText');
  if (otpInfo) {
    otpInfo.innerHTML = emailSentReal
      ? `Mã xác thực OTP gồm 6 chữ số đã được gửi trực tiếp đến hộp thư <strong>${escAuth(email)}</strong>. Vui lòng mở Email (hoặc mục Thư rác/Spam) để lấy mã và nhập vào ô bên dưới.`
      : `Không thể gửi Email tới <strong>${escAuth(email)}</strong>. Vui lòng kiểm tra lại cấu hình Gmail SMTP và bấm gửi lại mã.`;
  }

  const devPill = document.querySelector('#otpDevPill');
  if (devPill) {
    if (emailSentReal) {
      devPill.style.display = 'block';
      devPill.style.background = '#ECFDF5';
      devPill.style.borderColor = '#6EE7B7';
      devPill.innerHTML = `
        <div style="border-left: 3px solid #059669; padding-left: 10px; color: #065F46; font-size: 0.85rem;">
          <strong>Đã gửi mã OTP thành công tới ${escAuth(email)}</strong><br/>
          Vui lòng kiểm tra hộp thư đến của bạn và nhập mã gồm 6 chữ số để hoàn tất xác thực.
        </div>
      `;
    } else {
      devPill.style.display = 'block';
      devPill.style.background = '#FEF2F2';
      devPill.style.borderColor = '#FCA5A5';
      devPill.innerHTML = `
        <div style="border-left: 3px solid #DC2626; padding-left: 10px; color: #991B1B; font-size: 0.84rem;">
          <strong>Chưa thể gửi email tới ${escAuth(email)}</strong><br/>
          ${smtpError ? `Chi tiết lỗi: ${escAuth(smtpError)}` : 'Vui lòng kiểm tra lại SMTP_USER / SMTP_PASS trong tệp backend/.env rồi khởi động lại server.'}
        </div>
      `;
    }
  }

  const otpCodeInput = document.querySelector('#otpCodeInput');
  if (otpCodeInput) {
    otpCodeInput.value = '';
    otpCodeInput.focus();
  }
}

window.resendEmailOtp = async function() {
  if (!pendingOtpIdentifier) return;
  try {
    const res = await window.api.post('/api/auth/resend-otp', {
      email: pendingOtpIdentifier,
      full_name: pendingRegisterPayload ? pendingRegisterPayload.full_name : 'Quý khách'
    });
    renderOtpEmailNotification(pendingOtpIdentifier, res);
    startOtpCountdown();
    window.api.showToast(
      res.email_sent_real
        ? `Đã gửi lại mã OTP mới trực tiếp tới hộp thư ${pendingOtpIdentifier}!`
        : `Không thể gửi lại mã OTP tới ${pendingOtpIdentifier}.`,
      res.email_sent_real ? 'success' : 'error'
    );
  } catch (err) {
    window.api.showToast(err.message, 'error');
  }
};

function formatOtpCountdown(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function startOtpCountdown() {
  let seconds = 120; // 2 phút = 2:00
  const timerSpan = document.querySelector('#otpTimer');
  if (otpCountdownInterval) clearInterval(otpCountdownInterval);
  if (timerSpan) timerSpan.textContent = formatOtpCountdown(seconds);

  otpCountdownInterval = setInterval(() => {
    seconds--;
    if (seconds <= 0) {
      clearInterval(otpCountdownInterval);
      if (timerSpan) timerSpan.textContent = '0:00 (Hết hạn)';
    } else if (timerSpan) {
      timerSpan.textContent = formatOtpCountdown(seconds);
    }
  }, 1000);
}

// =========================================================================
// 5. REAL OAUTH 2.0 POPUP LOGIN FLOW (GOOGLE & FACEBOOK ONLY)
// =========================================================================
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'MUCARDI_OAUTH_SUCCESS' && data.token && data.user) {
    window.api.setToken(data.token);
    window.api.setUser(data.user);
    const providerLabel = data.provider === 'facebook' ? 'Facebook' : 'Google';
    window.api.showToast(`Đăng nhập ${providerLabel} thành công! Xin chào ${data.user.full_name || data.user.email}.`, 'success');
    closeAuthModal();
    updateHeaderAuthState();
    resumePendingActionAfterLogin();
  } else if (data.type === 'MUCARDI_OAUTH_ERROR' && data.error) {
    window.api.showToast(data.error, 'error');
  }
});

window.handleSocialLogin = function(provider) {
  const cleanProvider = (provider || 'google').toLowerCase();
  if (cleanProvider !== 'google' && cleanProvider !== 'facebook') {
    window.api.showToast('Hệ thống chỉ hỗ trợ đăng nhập qua Google và Facebook.', 'error');
    return;
  }

  const baseUrl = (window.api && window.api.baseUrl) ? window.api.baseUrl : '';
  const oauthUrl = `${baseUrl}/api/auth/oauth/${cleanProvider}`;

  const width = 520;
  const height = 640;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

  const popup = window.open(
    oauthUrl,
    `mucardi_oauth_${cleanProvider}`,
    `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=yes,status=no,resizable=yes,scrollbars=yes`
  );

  if (!popup) {
    // Fallback if browser blocked popup
    window.location.href = oauthUrl;
  } else {
    popup.focus();
  }
};
