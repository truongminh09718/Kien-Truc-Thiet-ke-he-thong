const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const nodemailer = require('nodemailer');
const { getDb } = require('../config/database');
const { loadEnv } = require('../config/env');
const { authenticateToken, requireRole, JWT_SECRET } = require('../middleware/auth');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^(0|\+84)[0-9]{9,10}$/;

let cachedEtherealTransporter = null;
const oauthStateStore = new Map();

function getAppBaseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.get('host') || `localhost:${process.env.PORT || 5000}`;
  return `${proto}://${host}`;
}

function createOauthState(provider) {
  const state = crypto.randomBytes(24).toString('hex');
  oauthStateStore.set(state, { provider, expiresAt: Date.now() + 10 * 60 * 1000 });
  // Purge expired states
  for (const [k, v] of oauthStateStore.entries()) {
    if (v.expiresAt < Date.now()) oauthStateStore.delete(k);
  }
  return state;
}

function consumeOauthState(state, expectedProvider) {
  if (!state || !oauthStateStore.has(state)) return false;
  const entry = oauthStateStore.get(state);
  oauthStateStore.delete(state);
  return entry.provider === expectedProvider && entry.expiresAt >= Date.now();
}

function upsertOauthUser({ provider, socialId, email, fullName }) {
  const db = getDb();
  const cleanEmail = (email || `${provider}_${socialId}@mucardi-oauth.local`).trim().toLowerCase();
  const cleanName = (fullName || `Thành viên ${provider}`).trim();

  let user = db
    .prepare('SELECT id, full_name, email, phone, role FROM users WHERE social_provider = ? AND social_id = ?')
    .get(provider, String(socialId));

  if (!user && email) {
    user = db
      .prepare('SELECT id, full_name, email, phone, role FROM users WHERE email = ?')
      .get(cleanEmail);
    if (user) {
      db.prepare('UPDATE users SET social_provider = ?, social_id = ? WHERE id = ?')
        .run(provider, String(socialId), user.id);
    }
  }

  if (!user) {
    const info = db
      .prepare(
        'INSERT INTO users (full_name, email, social_provider, social_id, role) VALUES (?, ?, ?, ?, ?)'
      )
      .run(cleanName, cleanEmail, provider, String(socialId), 'customer');
    user = db
      .prepare('SELECT id, full_name, email, phone, role FROM users WHERE id = ?')
      .get(info.lastInsertRowid);
  }

  const token = jwt.sign(
    { id: user.id, email: user.email, phone: user.phone, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
  return { token, user };
}

function renderOauthPopupResult({ success, provider, token, user, errorTitle, errorMessage, setupSteps }) {
  const safePayload = JSON.stringify({
    type: success ? 'MUCARDI_OAUTH_SUCCESS' : 'MUCARDI_OAUTH_ERROR',
    provider,
    token: token || null,
    user: user || null,
    error: errorMessage || null
  }).replace(/</g, '\\u003c');

  if (success) {
    return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Đăng nhập thành công — Mucardi</title></head>
      <body style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #F8FAFC; color: #1B365D;">
        <div style="text-align: center; padding: 28px; background: #fff; border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.08);">
          <h3 style="margin: 0 0 8px;">Xác thực ${provider.toUpperCase()} thành công</h3>
          <p style="margin: 0; font-size: 14px; color: #475569;">Đang đưa bạn quay lại hệ thống Mucardi...</p>
        </div>
        <script>
          (function(){
            var payload = ${safePayload};
            if (window.opener && !window.opener.closed) {
              window.opener.postMessage(payload, window.location.origin);
              setTimeout(function(){ window.close(); }, 350);
            } else {
              localStorage.setItem('fastcar_token', payload.token);
              localStorage.setItem('fastcar_user', JSON.stringify(payload.user));
              window.location.href = '/';
            }
          })();
        </script>
      </body></html>`;
  }

  const stepsHtml = (setupSteps || [])
    .map(s => `<li style="margin-bottom: 6px;">${s}</li>`)
    .join('');

  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${errorTitle || 'Cấu hình OAuth — Mucardi'}</title></head>
    <body style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; margin: 0; padding: 28px; background: #F8FAFC; color: #0F172A;">
      <div style="max-width: 480px; margin: 20px auto; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 12px; padding: 24px; box-shadow: 0 10px 25px rgba(0,0,0,0.06);">
        <div style="font-size: 12px; font-weight: 800; color: #1B365D; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px;">MUCARDI OAUTH 2.0</div>
        <h2 style="margin: 0 0 10px; font-size: 18px; color: #991B1B;">${errorTitle || 'Chưa kết nối khóa OAuth 2.0'}</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 14px;">${errorMessage || ''}</p>
        ${stepsHtml ? `<ol style="font-size: 13px; line-height: 1.6; color: #1E293B; padding-left: 18px; margin: 0 0 18px; background: #F1F5F9; padding: 14px 14px 14px 30px; border-radius: 8px;">${stepsHtml}</ol>` : ''}
        <button onclick="window.close()" style="width: 100%; padding: 10px 16px; border: none; border-radius: 8px; background: #1B365D; color: #fff; font-weight: 700; cursor: pointer;">Đóng cửa sổ</button>
      </div>
      <script>
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(${safePayload}, window.location.origin);
        }
      </script>
    </body></html>`;
}

async function sendRealOtpEmail(toEmail, fullName, otpCode) {
  if (process.env.NODE_ENV === 'test') {
    return { deliveredToRealInbox: false, previewUrl: null, provider: 'test_mode', error: null };
  }

  // Always re-read backend/.env so newly saved SMTP credentials take effect immediately
  loadEnv(true);

  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '').trim();
  const smtpHost = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const smtpPort = Number(process.env.SMTP_PORT || 465);

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden;">
      <div style="background: #1B365D; color: #FFFFFF; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 20px; letter-spacing: 2px;">MUCARDI — FASTCAR VIỆT NAM</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #CBD5E1;">Hệ thống thương mại điện tử ô tô chính hãng</p>
      </div>
      <div style="padding: 24px; color: #1E293B; line-height: 1.6;">
        <p>Xin chào <strong>${fullName}</strong>,</p>
        <p>Cảm ơn quý khách đã đăng ký tài khoản tại hệ thống <strong>Mucardi</strong>. Mã xác thực OTP (6 chữ số) của quý khách là:</p>
        <div style="margin: 20px 0; padding: 16px; background: #F8FAFC; border: 2px dashed #1B365D; border-radius: 8px; text-align: center;">
          <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #1B365D;">${otpCode}</span>
        </div>
        <p style="font-size: 13px; color: #64748B;">Mã xác thực có hiệu lực trong vòng <strong>2 phút (2:00)</strong>. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.</p>
      </div>
    </div>
  `;

  // 1. REAL GMAIL / CUSTOM SMTP DELIVERY TO ACTUAL USER INBOX
  if (smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass
        }
      });

      await Promise.race([
        transporter.sendMail({
          from: `"Mucardi — FastCar Việt Nam" <${smtpUser}>`,
          to: toEmail,
          subject: `[Mucardi] Mã xác thực OTP đăng ký tài khoản: ${otpCode}`,
          html: htmlBody
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('SMTP timeout (15s)')), 15000))
      ]);

      console.log(`[Mucardi Mailer] Đã gửi mã OTP thật tới hộp thư: ${toEmail}`);
      return { deliveredToRealInbox: true, previewUrl: null, provider: 'gmail_smtp', error: null };
    } catch (err) {
      console.error('[Mucardi Mailer] Lỗi gửi Gmail SMTP:', err.message);
      return { deliveredToRealInbox: false, previewUrl: null, provider: 'smtp_error', error: err.message };
    }
  }

  // 2. FALLBACK ETHEREAL TEST WEBMAIL (when SMTP_USER / SMTP_PASS not yet configured in backend/.env)
  try {
    if (!cachedEtherealTransporter) {
      const testAccount = await nodemailer.createTestAccount();
      cachedEtherealTransporter = nodemailer.createTransport({
        host: testAccount.smtp.host,
        port: testAccount.smtp.port,
        secure: testAccount.smtp.secure,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass
        }
      });
    }

    const info = await Promise.race([
      cachedEtherealTransporter.sendMail({
        from: '"Mucardi — FastCar Việt Nam" <no-reply@mucardivn.com>',
        to: toEmail,
        subject: `[Mucardi] Mã xác thực OTP đăng ký tài khoản: ${otpCode}`,
        html: htmlBody
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Ethereal timeout')), 3500))
    ]);

    return {
      deliveredToRealInbox: false,
      previewUrl: nodemailer.getTestMessageUrl(info) || null,
      provider: 'ethereal_test',
      error: null
    };
  } catch (err) {
    console.warn('[Mucardi Mailer] Fallback local delivery:', err.message);
    return { deliveredToRealInbox: false, previewUrl: null, provider: 'local_fallback', error: err.message };
  }
}

/**
 * TOTP verification helper (RFC 6238 compliant with dev sandbox code '123456')
 */
function verifyTotp(secret, inputCode) {
  if (typeof inputCode !== 'string' && typeof inputCode !== 'number') {
    return false;
  }
  const codeStr = String(inputCode).trim();
  if (!/^\d{6}$/.test(codeStr)) {
    return false;
  }
  // Dev sandbox bypass code strictly gated outside production
  if (process.env.NODE_ENV !== 'production' && codeStr === '123456') return true;
  if (!secret) return false;

  const epoch = Math.floor(Date.now() / 1000);
  const timeStep = 30;

  // Check windows: -30s, current, +30s
  for (let offset = -1; offset <= 1; offset++) {
    const counter = Math.floor(epoch / timeStep) + offset;
    const buf = Buffer.alloc(8);
    buf.writeBigInt64BE(BigInt(counter), 0);
    const hmac = crypto.createHmac('sha1', Buffer.from(secret));
    hmac.update(buf);
    const digest = hmac.digest();
    const off = digest[digest.length - 1] & 0xf;
    const code =
      (((digest[off] & 0x7f) << 24) |
        ((digest[off + 1] & 0xff) << 16) |
        ((digest[off + 2] & 0xff) << 8) |
        (digest[off + 3] & 0xff)) %
      1000000;
    const formatted = code.toString().padStart(6, '0');
    if (formatted === codeStr) {
      return true;
    }
  }
  return false;
}

// 1. POST /api/auth/register (FR01)
router.post('/register', async (req, res, next) => {
  try {
    const { full_name, email, phone, password } = req.body || {};

    // Boundary validations
    if (!full_name || !email || !phone || !password) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng cung cấp đầy đủ: họ tên, email, số điện thoại và mật khẩu',
        message: 'Vui lòng cung cấp đầy đủ: họ tên, email, số điện thoại và mật khẩu'
      });
    }

    if (typeof full_name !== 'string' || full_name.trim().length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Họ tên phải có ít nhất 2 ký tự',
        message: 'Họ tên phải có ít nhất 2 ký tự'
      });
    }

    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        error: 'Địa chỉ email không đúng định dạng',
        message: 'Địa chỉ email không đúng định dạng'
      });
    }

    if (typeof phone !== 'string' || !PHONE_REGEX.test(phone.trim().replace(/\s+/g, ''))) {
      return res.status(400).json({
        success: false,
        error: 'Số điện thoại không đúng định dạng',
        message: 'Số điện thoại không đúng định dạng'
      });
    }

    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Mật khẩu phải có tối thiểu 6 ký tự',
        message: 'Mật khẩu phải có tối thiểu 6 ký tự'
      });
    }

    const db = getDb();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    const existing = db
      .prepare('SELECT id FROM users WHERE email = ? OR phone = ?')
      .get(cleanEmail, cleanPhone);

    if (existing) {
      return res.status(400).json({
        success: false,
        error: 'Email hoặc số điện thoại đã tồn tại trong hệ thống',
        message: 'Email hoặc số điện thoại đã tồn tại trong hệ thống'
      });
    }

    // Hash password & create user
    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);

    const insertUser = db.prepare(
      'INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)'
    );
    insertUser.run(full_name.trim(), cleanEmail, cleanPhone, password_hash, 'customer');

    // Generate 6-digit cryptographic random OTP (valid for 2 minutes = 2:00)
    const code = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 120 * 1000).toISOString(); // 2 minutes window

    // Store in otp_codes for both email and phone
    const insertOtp = db.prepare(
      'INSERT INTO otp_codes (identifier, code, expires_at, is_used, used) VALUES (?, ?, ?, 0, 0)'
    );
    insertOtp.run(cleanEmail, code, expiresAt);
    insertOtp.run(cleanPhone, code, expiresAt);

    // Send real SMTP email via Nodemailer (Gmail SMTP when configured in backend/.env, otherwise Ethereal test)
    const mailResult = await sendRealOtpEmail(cleanEmail, full_name.trim(), code);

    return res.status(200).json({
      success: true,
      message: mailResult.deliveredToRealInbox
        ? `Đăng ký thành công. Mã OTP 6 chữ số đã được gửi trực tiếp tới hộp thư ${cleanEmail}.`
        : 'Đăng ký thành công. Mã OTP xác thực đã được khởi tạo (chưa cấu hình Gmail SMTP thật trong backend/.env).',
      email_sent_real: mailResult.deliveredToRealInbox,
      smtp_configured: Boolean((process.env.SMTP_USER || '').trim() && (process.env.SMTP_PASS || '').trim()),
      smtp_error: mailResult.error || null,
      dev_otp: mailResult.deliveredToRealInbox ? undefined : code,
      email_preview_url: mailResult.previewUrl || null
    });
  } catch (err) {
    next(err);
  }
});

// 1B. POST /api/auth/resend-otp (FR01 - Resend fresh OTP to Email)
router.post('/resend-otp', async (req, res, next) => {
  try {
    const { email, full_name } = req.body || {};
    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        error: 'Địa chỉ email không hợp lệ',
        message: 'Địa chỉ email không hợp lệ'
      });
    }
    const db = getDb();
    const cleanEmail = email.trim().toLowerCase();
    const code = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 120 * 1000).toISOString();

    db.prepare(
      'INSERT INTO otp_codes (identifier, code, expires_at, is_used, used) VALUES (?, ?, ?, 0, 0)'
    ).run(cleanEmail, code, expiresAt);

    const mailResult = await sendRealOtpEmail(cleanEmail, full_name || 'Quý khách', code);

    return res.status(200).json({
      success: true,
      message: mailResult.deliveredToRealInbox
        ? `Đã gửi lại mã OTP mới trực tiếp tới hộp thư ${cleanEmail}.`
        : 'Đã khởi tạo mã OTP mới (chưa cấu hình Gmail SMTP thật trong backend/.env).',
      email_sent_real: mailResult.deliveredToRealInbox,
      smtp_configured: Boolean((process.env.SMTP_USER || '').trim() && (process.env.SMTP_PASS || '').trim()),
      smtp_error: mailResult.error || null,
      dev_otp: mailResult.deliveredToRealInbox ? undefined : code,
      email_preview_url: mailResult.previewUrl || null
    });
  } catch (err) {
    next(err);
  }
});

// 2. POST /api/auth/verify-otp (FR01)
router.post('/verify-otp', async (req, res, next) => {
  try {
    const { identifier, code } = req.body || {};
    if (
      typeof identifier !== 'string' ||
      !identifier.trim() ||
      (typeof code !== 'string' && typeof code !== 'number') ||
      !String(code).trim()
    ) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng cung cấp identifier (email/SĐT) và mã OTP',
        message: 'Vui lòng cung cấp identifier (email/SĐT) và mã OTP'
      });
    }

    if (String(code).trim().length !== 6) {
      return res.status(400).json({
        success: false,
        error: 'Mã OTP phải gồm 6 chữ số',
        message: 'Mã OTP phải gồm 6 chữ số'
      });
    }

    const db = getDb();
    const cleanId = identifier.trim().toLowerCase();
    const otp = db
      .prepare('SELECT * FROM otp_codes WHERE identifier = ? ORDER BY id DESC LIMIT 1')
      .get(cleanId);

    if (!otp) {
      return res.status(400).json({
        success: false,
        error: 'Không tìm thấy mã OTP cho tài khoản này',
        message: 'Không tìm thấy mã OTP cho tài khoản này'
      });
    }

    if (otp.is_used === 1 || otp.used === 1) {
      return res.status(400).json({
        success: false,
        error: 'Mã OTP đã được sử dụng trước đó (Replay protection)',
        message: 'Mã OTP đã được sử dụng trước đó (Replay protection)'
      });
    }

    if (new Date(otp.expires_at).getTime() < Date.now()) {
      return res.status(400).json({
        success: false,
        error: 'Mã OTP đã hết hiệu lực (quá hạn 60 giây)',
        message: 'Mã OTP đã hết hiệu lực (quá hạn 60 giây)'
      });
    }

    if (otp.code !== code.toString().trim()) {
      return res.status(400).json({
        success: false,
        error: 'Mã OTP không chính xác',
        message: 'Mã OTP không chính xác'
      });
    }

    // Retrieve user
    const user = db
      .prepare(
        'SELECT id, full_name, email, phone, role, two_factor_enabled FROM users WHERE email = ? OR phone = ? LIMIT 1'
      )
      .get(cleanId, identifier.trim());

    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy thông tin tài khoản',
        message: 'Không tìm thấy thông tin tài khoản'
      });
    }

    // Invalidate all OTP records with this code belonging to the user (matching email OR phone) to prevent cross-identifier replay
    db.prepare(
      'UPDATE otp_codes SET is_used = 1, used = 1 WHERE code = ? AND (identifier = ? OR identifier = ?)'
    ).run(code.toString().trim(), user.email, user.phone);

    const token = jwt.sign(
      { id: user.id, email: user.email, phone: user.phone, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      success: true,
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (err) {
    next(err);
  }
});

// 3. POST /api/auth/login (FR02 - Standard & 2FA Gating)
router.post('/login', async (req, res, next) => {
  try {
    const { identifier, password } = req.body || {};
    if (
      typeof identifier !== 'string' ||
      typeof password !== 'string' ||
      !identifier.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng nhập tài khoản (email/SĐT) và mật khẩu',
        message: 'Vui lòng nhập tài khoản (email/SĐT) và mật khẩu'
      });
    }

    const db = getDb();
    const cleanId = identifier.trim().toLowerCase();
    const user = db
      .prepare('SELECT * FROM users WHERE email = ? OR phone = ? LIMIT 1')
      .get(cleanId, identifier.trim());

    if (!user || !user.password_hash) {
      return res.status(401).json({
        success: false,
        error: 'Thông tin đăng nhập không chính xác',
        message: 'Thông tin đăng nhập không chính xác'
      });
    }

    const isValidPassword = typeof password === 'string' && bcrypt.compareSync(password, user.password_hash);

    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        error: 'Thông tin đăng nhập không chính xác',
        message: 'Thông tin đăng nhập không chính xác'
      });
    }

    // 2FA Gating check: Admin, Staff, or user with two_factor_enabled = 1
    if (user.two_factor_enabled === 1 || user.role === 'admin' || user.role === 'staff') {
      const temp_token = jwt.sign(
        { id: user.id, purpose: '2fa_verification' },
        JWT_SECRET,
        { expiresIn: '5m' }
      );
      return res.status(200).json({
        success: true,
        require_2fa: true,
        temp_token,
        message: 'Tài khoản yêu cầu xác thực 2 bước (2FA). Vui lòng nhập mã TOTP.'
      });
    }

    // Standard Customer Login
    const token = jwt.sign(
      { id: user.id, email: user.email, phone: user.phone, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      success: true,
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (err) {
    next(err);
  }
});

// 4. POST /api/auth/verify-2fa (FR02)
router.post('/verify-2fa', async (req, res, next) => {
  try {
    const { temp_token, totp_code } = req.body || {};
    if (
      typeof temp_token !== 'string' ||
      !temp_token.trim() ||
      (typeof totp_code !== 'string' && typeof totp_code !== 'number') ||
      !String(totp_code).trim()
    ) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng cung cấp temp_token và mã TOTP',
        message: 'Vui lòng cung cấp temp_token và mã TOTP'
      });
    }

    let payload;
    try {
      payload = jwt.verify(temp_token, JWT_SECRET);
    } catch {
      return res.status(401).json({
        success: false,
        error: 'Mã xác thực tạm thời không hợp lệ hoặc đã hết hạn',
        message: 'Mã xác thực tạm thời không hợp lệ hoặc đã hết hạn'
      });
    }

    if (payload.purpose !== '2fa_verification') {
      return res.status(401).json({
        success: false,
        error: 'Mục đích token không hợp lệ',
        message: 'Mục đích token không hợp lệ'
      });
    }

    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Người dùng không tồn tại',
        message: 'Người dùng không tồn tại'
      });
    }

    const isTotpValid = verifyTotp(user.two_factor_secret, totp_code);
    if (!isTotpValid) {
      return res.status(401).json({
        success: false,
        error: 'Mã xác thực 2FA (TOTP) không chính xác',
        message: 'Mã xác thực 2FA (TOTP) không chính xác'
      });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, phone: user.phone, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      success: true,
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (err) {
    next(err);
  }
});

// 5. POST /api/auth/social-login (FR01)
router.post('/social-login', async (req, res, next) => {
  try {
    const { provider, email, name, full_name, avatar } = req.body || {};
    const validProviders = ['google', 'facebook', 'zalo'];

    if (typeof provider !== 'string' || !validProviders.includes(provider.trim().toLowerCase())) {
      return res.status(400).json({
        success: false,
        error: 'Nhà cung cấp xã hội không hợp lệ (hỗ trợ google, facebook, zalo)',
        message: 'Nhà cung cấp xã hội không hợp lệ (hỗ trợ google, facebook, zalo)'
      });
    }

    if (email !== undefined && email !== null && typeof email !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Địa chỉ email không hợp lệ',
        message: 'Địa chỉ email không hợp lệ'
      });
    }

    const cleanProvider = provider.trim().toLowerCase();
    const cleanEmailInput = typeof email === 'string' ? email.trim() : '';
    const userEmail = cleanEmailInput ? cleanEmailInput.toLowerCase() : `${cleanProvider}_${crypto.randomUUID().slice(0, 8)}@social.fastcar.vn`;
    const rawName = typeof name === 'string' && name.trim()
      ? name.trim()
      : (typeof full_name === 'string' && full_name.trim() ? full_name.trim() : '');
    const displayName = rawName || `Người dùng ${cleanProvider.toUpperCase()}`;
    const safeAvatar = typeof avatar === 'string' && avatar.trim() ? avatar.trim() : '/uploads/avatars/default.png';

    const db = getDb();
    let user = db
      .prepare('SELECT id, full_name, email, phone, role, two_factor_enabled FROM users WHERE email = ?')
      .get(userEmail);

    if (user && (user.role === 'admin' || user.role === 'staff' || user.two_factor_enabled === 1)) {
      return res.status(403).json({
        success: false,
        error: 'Tài khoản quản trị hoặc tài khoản có 2FA không được đăng nhập qua Social Login mô phỏng.',
        message: 'Tài khoản quản trị hoặc tài khoản có 2FA không được đăng nhập qua Social Login mô phỏng.'
      });
    }

    if (!user) {
      const ins = db.prepare(
        'INSERT INTO users (full_name, email, password_hash, role, social_provider, avatar) VALUES (?, ?, ?, ?, ?, ?)'
      );
      const dummyHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
      try {
        const result = ins.run(
          displayName,
          userEmail,
          dummyHash,
          'customer',
          cleanProvider,
          safeAvatar
        );
        user = {
          id: Number(result.lastInsertRowid),
          full_name: displayName,
          email: userEmail,
          phone: null,
          role: 'customer',
          two_factor_enabled: 0
        };
      } catch (insErr) {
        if (
          insErr.message &&
          (insErr.message.includes('UNIQUE constraint failed: users.email') ||
            insErr.message.includes('SQLITE_CONSTRAINT_UNIQUE') ||
            insErr.message.includes('UNIQUE constraint failed'))
        ) {
          user = db
            .prepare('SELECT id, full_name, email, phone, role, two_factor_enabled FROM users WHERE email = ?')
            .get(userEmail);
          if (!user) {
            throw insErr;
          }
          if (user.role === 'admin' || user.role === 'staff' || user.two_factor_enabled === 1) {
            return res.status(403).json({
              success: false,
              error: 'Tài khoản quản trị hoặc tài khoản có 2FA không được đăng nhập qua Social Login mô phỏng.',
              message: 'Tài khoản quản trị hoặc tài khoản có 2FA không được đăng nhập qua Social Login mô phỏng.'
            });
          }
        } else {
          throw insErr;
        }
      }
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, phone: user.phone, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      success: true,
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (err) {
    next(err);
  }
});

// 6. POST /api/auth/biometrics/mock (FR02)
router.post('/biometrics/mock', async (req, res, next) => {
  try {
    const { user_id, biometric_token } = req.body || {};
    const isValidNumId = typeof user_id === 'number' && Number.isSafeInteger(user_id) && user_id > 0;
    const isValidStrId = typeof user_id === 'string' && /^\d+$/.test(user_id) && Number.isSafeInteger(Number(user_id)) && Number(user_id) > 0;

    if (!isValidNumId && !isValidStrId) {
      return res.status(400).json({
        success: false,
        error: 'ID người dùng không hợp lệ',
        message: 'ID người dùng không hợp lệ'
      });
    }

    if (!biometric_token) {
      return res.status(400).json({
        success: false,
        error: 'Vui lòng cung cấp user_id và biometric_token',
        message: 'Vui lòng cung cấp user_id và biometric_token'
      });
    }

    const parsedUserId = typeof user_id === 'number' ? user_id : parseInt(user_id, 10);

    // Rejection of invalid or simulated failure tokens
    if (
      typeof biometric_token !== 'string' ||
      biometric_token.includes('invalid') ||
      biometric_token.includes('fake') ||
      biometric_token.includes('forged') ||
      biometric_token === 'fail' ||
      biometric_token.length < 5
    ) {
      return res.status(401).json({
        success: false,
        error: 'Xác thực sinh trắc học không thành công hoặc token không hợp lệ',
        message: 'Xác thực sinh trắc học không thành công hoặc token không hợp lệ'
      });
    }

    const db = getDb();
    const user = db
      .prepare('SELECT id, full_name, email, phone, role, two_factor_enabled FROM users WHERE id = ?')
      .get(parsedUserId);

    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Tài khoản người dùng không tồn tại',
        message: 'Tài khoản người dùng không tồn tại'
      });
    }

    // 2FA Gating: Admin, Staff, or any user with two_factor_enabled must complete 2FA before receiving access token
    if (user.two_factor_enabled === 1 || user.role === 'admin' || user.role === 'staff') {
      const temp_token = jwt.sign(
        { id: user.id, purpose: '2fa_verification' },
        JWT_SECRET,
        { expiresIn: '5m' }
      );
      return res.status(200).json({
        success: true,
        require_2fa: true,
        temp_token,
        message: 'Xác thực sinh trắc học thành công. Tài khoản quản trị/nhân viên yêu cầu xác thực 2 bước (2FA). Vui lòng cung cấp mã TOTP.'
      });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, phone: user.phone, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      success: true,
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (err) {
    next(err);
  }
});

// 7. GET /api/auth/me (Protected Route)
router.get('/me', authenticateToken, async (req, res) => {
  return res.status(200).json({
    success: true,
    user: {
      id: req.user.id,
      full_name: req.user.full_name,
      email: req.user.email,
      phone: req.user.phone,
      role: req.user.role,
      two_factor_enabled: req.user.two_factor_enabled
    }
  });
});

// 8. GET /api/auth/admin-check (Protected Route with RBAC for Admin role)
router.get('/admin-check', authenticateToken, requireRole('admin'), async (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Chào mừng quản trị viên FastCar!',
    admin: req.user.email,
    role: req.user.role
  });
});

// 9. REAL OAUTH 2.0 STATUS & POPUP FLOWS (GOOGLE & FACEBOOK)
router.get('/oauth/status', (req, res) => {
  loadEnv(true);
  return res.status(200).json({
    success: true,
    google: Boolean((process.env.GOOGLE_CLIENT_ID || '').trim() && (process.env.GOOGLE_CLIENT_SECRET || '').trim()),
    facebook: Boolean((process.env.FACEBOOK_APP_ID || '').trim() && (process.env.FACEBOOK_APP_SECRET || '').trim()),
    smtp: Boolean((process.env.SMTP_USER || '').trim() && (process.env.SMTP_PASS || '').trim())
  });
});

// 9A. GET /api/auth/oauth/google — Redirects to real Google Accounts OAuth 2.0
router.get('/oauth/google', (req, res) => {
  loadEnv(true);
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const callbackUrl = `${getAppBaseUrl(req)}/api/auth/oauth/google/callback`;

  if (!clientId || !clientSecret) {
    return res.status(200).send(
      renderOauthPopupResult({
        success: false,
        provider: 'google',
        errorTitle: 'Chưa cấu hình Google OAuth 2.0',
        errorMessage:
          'Để đăng nhập thật bằng tài khoản Google (giống Hailuo AI), vui lòng điền <strong>GOOGLE_CLIENT_ID</strong> và <strong>GOOGLE_CLIENT_SECRET</strong> vào tệp <code>backend/.env</code> rồi khởi động lại server:',
        setupSteps: [
          'Truy cập <strong>console.cloud.google.com</strong> → APIs &amp; Services → Credentials → Create OAuth 2.0 Client ID (Web application).',
          `Thêm Authorized redirect URI: <code>${callbackUrl}</code>`,
          'Dán <code>GOOGLE_CLIENT_ID</code> và <code>GOOGLE_CLIENT_SECRET</code> vào tệp <code>backend/.env</code> rồi khởi động lại <code>npm start</code>.'
        ]
      })
    );
  }

  const state = createOauthState('google');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
    state
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

// 9B. GET /api/auth/oauth/google/callback — Exchanges authorization code with Google
router.get('/oauth/google/callback', async (req, res) => {
  try {
    const { code, state, error } = req.query || {};
    if (error) {
      return res.status(400).send(
        renderOauthPopupResult({
          success: false,
          provider: 'google',
          errorTitle: 'Đăng nhập Google bị hủy',
          errorMessage: `Google trả về lỗi: ${error}`
        })
      );
    }

    if (!code || !consumeOauthState(state, 'google')) {
      return res.status(400).send(
        renderOauthPopupResult({
          success: false,
          provider: 'google',
          errorTitle: 'Phiên xác thực không hợp lệ',
          errorMessage: 'Mã trạng thái OAuth đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.'
        })
      );
    }

    const callbackUrl = `${getAppBaseUrl(req)}/api/auth/oauth/google/callback`;
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: process.env.GOOGLE_CLIENT_ID.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET.trim(),
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code'
      })
    });

    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Không thể lấy Access Token từ Google');
    }

    const profileResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const profile = await profileResp.json();
    if (!profileResp.ok || !profile.sub) {
      throw new Error('Không thể lấy thông tin hồ sơ từ Google');
    }

    const { token, user } = upsertOauthUser({
      provider: 'google',
      socialId: profile.sub,
      email: profile.email,
      fullName: profile.name || profile.given_name || profile.email
    });

    return res.status(200).send(renderOauthPopupResult({ success: true, provider: 'google', token, user }));
  } catch (err) {
    return res.status(500).send(
      renderOauthPopupResult({
        success: false,
        provider: 'google',
        errorTitle: 'Lỗi xác thực Google OAuth',
        errorMessage: err.message
      })
    );
  }
});

// 9C. GET /api/auth/oauth/facebook — Redirects to real Facebook Login OAuth 2.0
router.get('/oauth/facebook', (req, res) => {
  loadEnv(true);
  const appId = (process.env.FACEBOOK_APP_ID || '').trim();
  const appSecret = (process.env.FACEBOOK_APP_SECRET || '').trim();
  const callbackUrl = `${getAppBaseUrl(req)}/api/auth/oauth/facebook/callback`;

  if (!appId || !appSecret) {
    return res.status(200).send(
      renderOauthPopupResult({
        success: false,
        provider: 'facebook',
        errorTitle: 'Chưa cấu hình Facebook OAuth 2.0',
        errorMessage:
          'Để đăng nhập thật bằng tài khoản Facebook, vui lòng điền <strong>FACEBOOK_APP_ID</strong> và <strong>FACEBOOK_APP_SECRET</strong> vào tệp <code>backend/.env</code> rồi khởi động lại server:',
        setupSteps: [
          'Truy cập <strong>developers.facebook.com/apps</strong> → Tạo ứng dụng → Thêm sản phẩm Facebook Login.',
          `Thêm Valid OAuth Redirect URI: <code>${callbackUrl}</code>`,
          'Dán <code>FACEBOOK_APP_ID</code> và <code>FACEBOOK_APP_SECRET</code> vào tệp <code>backend/.env</code> rồi khởi động lại <code>npm start</code>.'
        ]
      })
    );
  }

  const state = createOauthState('facebook');
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: callbackUrl,
    scope: 'email,public_profile',
    response_type: 'code',
    state
  });

  return res.redirect(`https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}`);
});

// 9D. GET /api/auth/oauth/facebook/callback — Exchanges authorization code with Facebook
router.get('/oauth/facebook/callback', async (req, res) => {
  try {
    const { code, state, error, error_description } = req.query || {};
    if (error) {
      return res.status(400).send(
        renderOauthPopupResult({
          success: false,
          provider: 'facebook',
          errorTitle: 'Đăng nhập Facebook bị hủy',
          errorMessage: error_description || String(error)
        })
      );
    }

    if (!code || !consumeOauthState(state, 'facebook')) {
      return res.status(400).send(
        renderOauthPopupResult({
          success: false,
          provider: 'facebook',
          errorTitle: 'Phiên xác thực không hợp lệ',
          errorMessage: 'Mã trạng thái Facebook OAuth đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.'
        })
      );
    }

    const callbackUrl = `${getAppBaseUrl(req)}/api/auth/oauth/facebook/callback`;
    const tokenParams = new URLSearchParams({
      client_id: process.env.FACEBOOK_APP_ID.trim(),
      client_secret: process.env.FACEBOOK_APP_SECRET.trim(),
      redirect_uri: callbackUrl,
      code: String(code)
    });

    const tokenResp = await fetch(`https://graph.facebook.com/v19.0/oauth/access_token?${tokenParams.toString()}`);
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error((tokenData.error && tokenData.error.message) || 'Không thể lấy Access Token từ Facebook');
    }

    const profileResp = await fetch(
      `https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(tokenData.access_token)}`
    );
    const profile = await profileResp.json();
    if (!profileResp.ok || !profile.id) {
      throw new Error('Không thể lấy thông tin hồ sơ từ Facebook');
    }

    const { token, user } = upsertOauthUser({
      provider: 'facebook',
      socialId: profile.id,
      email: profile.email,
      fullName: profile.name
    });

    return res.status(200).send(renderOauthPopupResult({ success: true, provider: 'facebook', token, user }));
  } catch (err) {
    return res.status(500).send(
      renderOauthPopupResult({
        success: false,
        provider: 'facebook',
        errorTitle: 'Lỗi xác thực Facebook OAuth',
        errorMessage: err.message
      })
    );
  }
});

module.exports = router;
