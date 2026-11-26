/**
 * FastCar Mucardi - Customer Reviews Component (FR08)
 * Scorecard, Star Distribution, Verified Buyer Badge, Media Gallery & Submission Modal
 */

(function () {
  'use strict';

  let currentSelectedRating = 5;

  function escapeHtml(text) {
    if (window.api && window.api.escapeHtml) return window.api.escapeHtml(text);
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeMediaUrl(url, allowDataImage = false) {
    if (window.api && window.api.sanitizeUrl) return window.api.sanitizeUrl(url, '', allowDataImage);
    const trimmed = String(url || '').trim();
    if (!trimmed) return '';
    if (/^(https?:\/\/|\/(?!\/)|assets\/)/i.test(trimmed)) return trimmed;
    if (allowDataImage && /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(trimmed)) return trimmed;
    return '';
  }

  /**
   * Helper: Generate gold / gray star rating HTML
   */
  function generateStarHtml(rating, maxStars = 5) {
    const rounded = Math.round(rating * 10) / 10;
    let stars = '';
    for (let i = 1; i <= maxStars; i++) {
      if (i <= Math.floor(rounded)) {
        stars += '<span style="color: #F59E0B;">★</span>';
      } else if (i - 0.5 <= rounded) {
        stars += '<span style="color: #F59E0B;">★</span>';
      } else {
        stars += '<span style="color: #D1D5DB;">☆</span>';
      }
    }
    return stars;
  }

  /**
   * Format date to Vietnamese format DD/MM/YYYY
   */
  function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch (e) {
      return dateStr;
    }
  }

  /**
   * 1. Load reviews for car
   */
  window.loadCarReviews = async function (carId, carName) {
    const container = document.getElementById('carReviewsContainer');
    if (!container) return;

    container.innerHTML = `
      <div style="text-align: center; padding: 20px; color: var(--color-text-muted);">
        <p>Đang tải đánh giá từ khách hàng...</p>
      </div>
    `;

    try {
      const res = await window.api.get(`/api/cars/${carId}/reviews`);
      if (res && res.success) {
        window.renderCarReviewsSection(res, container, carId, carName);
      } else {
        container.innerHTML = `
          <div style="text-align: center; padding: 15px; color: var(--color-text-muted);">
            <p>Chưa có dữ liệu đánh giá cho mẫu xe này.</p>
          </div>
        `;
      }
    } catch (err) {
      container.innerHTML = `
        <div style="text-align: center; padding: 15px; color: var(--color-crimson);">
          <p>Không thể tải đánh giá: ${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  };

  /**
   * 2. Render review scorecard and review cards
   */
  window.renderCarReviewsSection = function (data, container, carId, carName) {
    const totalReviews = data.total_reviews || (data.reviews ? data.reviews.length : 0);
    const avgRating = data.avg_rating || data.rating_avg || 5.0;
    const distribution = data.distribution || data.rating_distribution || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const reviews = data.reviews || [];

    // Calculate percentage for distribution bars
    const getPercent = (count) => totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;

    let reviewsListHtml = '';
    if (reviews.length === 0) {
      reviewsListHtml = `
        <div class="empty-reviews-box" style="text-align: center; padding: 30px; background: #F9FAFB; border-radius: 8px; margin-top: 16px;">
          <div style="font-size: 2rem; margin-bottom: 8px;">🌟</div>
          <p style="font-weight: 600; color: var(--color-navy); margin-bottom: 4px;">Chưa có đánh giá nào cho mẫu xe này</p>
          <p style="color: var(--color-text-muted); font-size: 0.9rem;">Hãy là khách hàng đầu tiên chia sẻ trải nghiệm thực tế với cộng đồng FastCar!</p>
        </div>
      `;
    } else {
      reviewsListHtml = `
        <div class="reviews-list-grid" style="display: flex; flex-direction: column; gap: 16px; margin-top: 20px;">
          ${reviews.map(r => {
            const safeAvatar = sanitizeMediaUrl(r.user_avatar, true) || '/uploads/avatars/default.png';
            const safeUserName = escapeHtml(r.user_name || 'Khách hàng FastCar');
            const safeMediaItems = Array.isArray(r.media_urls)
              ? r.media_urls
                  .map(u => ({ href: sanitizeMediaUrl(u, false), src: sanitizeMediaUrl(u, true) }))
                  .filter(m => m.src)
              : [];
            const hasMedia = safeMediaItems.length > 0;
            return `
              <div class="review-card">
                <div class="review-card-header">
                  <div style="display: flex; align-items: center; gap: 12px;">
                    <img src="${escapeHtml(safeAvatar)}" 
                         alt="${escapeHtml(r.user_name || 'Khách hàng')}" 
                         class="review-avatar" 
                         data-fallback-name="${escapeHtml(r.user_name || 'Khach Hang')}"
                         onerror="this.onerror=null;this.src='https://ui-avatars.com/api/?name='+encodeURIComponent(this.dataset.fallbackName||'Khach Hang')+'&background=1B365D&color=fff'">
                    <div>
                      <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                        <span style="font-weight: 700; color: var(--color-navy);">${safeUserName}</span>
                        ${r.is_verified_buyer ? `
                          <span class="badge-verified-buyer" title="Khách hàng đã hoàn tất mua mẫu xe này tại FastCar Mucardi">
                            ✓ Đã xác thực mua hàng
                          </span>
                        ` : ''}
                      </div>
                      <div style="display: flex; align-items: center; gap: 8px; margin-top: 2px;">
                        <div class="review-stars">${generateStarHtml(r.rating)}</div>
                        <span style="font-size: 0.8rem; color: var(--color-text-muted);">${escapeHtml(formatDate(r.created_at))}</span>
                      </div>
                    </div>
                  </div>
                </div>

                ${r.title ? `<div class="review-title">${escapeHtml(r.title)}</div>` : ''}
                <div class="review-body">${escapeHtml(r.comment)}</div>

                ${hasMedia ? `
                  <div class="review-media-gallery">
                    ${safeMediaItems.map(m => m.href ? `
                      <a href="${escapeHtml(m.href)}" target="_blank" rel="noopener noreferrer">
                        <img src="${escapeHtml(m.src)}" alt="Ảnh trải nghiệm" class="review-media-thumb" onerror="this.style.display='none'">
                      </a>
                    ` : `
                      <img src="${escapeHtml(m.src)}" alt="Ảnh trải nghiệm" class="review-media-thumb" onerror="this.style.display='none'">
                    `).join('')}
                  </div>
                ` : ''}

                ${r.admin_reply ? `
                  <div class="admin-reply-box">
                    <div class="admin-reply-title">💬 Phản hồi từ Ban Quản Trị FastCar:</div>
                    <div class="admin-reply-content">${escapeHtml(r.admin_reply)}</div>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    container.innerHTML = `
      <div class="reviews-section-wrapper">
        <h4 style="font-weight: 800; color: var(--color-navy); font-size: 1.25rem; margin-bottom: 20px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
          <span>⭐ Đánh Giá & Nhận Xét Từ Khách Hàng</span>
          <button class="btn btn--primary btn--sm" data-car-name="${escapeHtml(carName || '')}" onclick="window.openReviewModal(${Number(carId) || 0}, this.dataset.carName)">
            ✍️ Viết đánh giá
          </button>
        </h4>

        <!-- Scorecard Component -->
        <div class="review-scorecard">
          <!-- Left: Avg score -->
          <div class="scorecard-summary">
            <div class="scorecard-number">${avgRating.toFixed(1)}</div>
            <div class="scorecard-stars" style="font-size: 1.3rem;">${generateStarHtml(avgRating)}</div>
            <div class="scorecard-count">Dựa trên <strong>${totalReviews}</strong> lượt đánh giá</div>
          </div>

          <!-- Center: Star Distribution Bars -->
          <div class="rating-bars-container">
            ${[5, 4, 3, 2, 1].map(stars => {
              const count = distribution[stars] || 0;
              const pct = getPercent(count);
              return `
                <div class="rating-bar-row">
                  <div class="rating-bar-label">${stars} ★</div>
                  <div class="rating-bar-track">
                    <div class="rating-bar-fill" style="width: ${pct}%;"></div>
                  </div>
                  <div class="rating-bar-count">${count} (${pct}%)</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Reviews List -->
        ${reviewsListHtml}
      </div>
    `;
  };

  /**
   * 3. Interactive Star Picker Handler
   */
  window.setupStarRatingPicker = function (initialRating = 5) {
    currentSelectedRating = initialRating;
    const picker = document.getElementById('reviewStarPicker');
    if (!picker) return;

    const stars = picker.querySelectorAll('.star-picker-item');
    const label = document.getElementById('reviewStarLabel');

    const ratingDescriptions = {
      1: '1 sao - Rất không hài lòng',
      2: '2 sao - Chưa hài lòng',
      3: '3 sao - Bình thường',
      4: '4 sao - Hài lòng',
      5: '5 sao - Tuyệt vời, vượt xa kỳ vọng!'
    };

    function updateDisplay(val) {
      stars.forEach(s => {
        const starVal = parseInt(s.getAttribute('data-value'), 10);
        if (starVal <= val) {
          s.style.color = '#F59E0B';
          s.textContent = '★';
        } else {
          s.style.color = '#D1D5DB';
          s.textContent = '☆';
        }
      });
      if (label) {
        label.textContent = ratingDescriptions[val] || `${val} sao`;
      }
    }

    stars.forEach(star => {
      star.onclick = function () {
        currentSelectedRating = parseInt(this.getAttribute('data-value'), 10);
        updateDisplay(currentSelectedRating);
      };
      star.onmouseenter = function () {
        const hoverVal = parseInt(this.getAttribute('data-value'), 10);
        updateDisplay(hoverVal);
      };
    });

    picker.onmouseleave = function () {
      updateDisplay(currentSelectedRating);
    };

    updateDisplay(currentSelectedRating);
  };

  /**
   * 4. Open Review Submission Modal
   */
  window.openReviewModal = function (carId, carName) {
    const token = window.api ? window.api.getToken() : localStorage.getItem('fastcar_token');
    if (!token) {
      alert('Vui lòng đăng nhập tài khoản khách hàng để gửi đánh giá xe.');
      if (window.openAuthModal) {
        window.openAuthModal('login');
      }
      return;
    }

    const modal = document.getElementById('carReviewModal');
    if (!modal) return;

    document.getElementById('reviewModalCarId').value = carId;
    document.getElementById('reviewModalCarName').textContent = carName || 'Xe ô tô';
    document.getElementById('reviewComment').value = '';
    const titleInput = document.getElementById('reviewTitle');
    if (titleInput) titleInput.value = '';
    const mediaInput = document.getElementById('reviewMediaUrl');
    if (mediaInput) mediaInput.value = '';

    modal.style.display = 'flex';
    window.setupStarRatingPicker(5);
  };

  /**
   * 5. Close Review Submission Modal
   */
  window.closeReviewModal = function () {
    const modal = document.getElementById('carReviewModal');
    if (modal) modal.style.display = 'none';
  };

  /**
   * 6. Handle Review Form Submission
   */
  window.handleReviewSubmit = async function (e) {
    if (e && e.preventDefault) e.preventDefault();

    const carId = document.getElementById('reviewModalCarId').value;
    const comment = document.getElementById('reviewComment').value.trim();
    const titleInput = document.getElementById('reviewTitle');
    const title = titleInput ? titleInput.value.trim() : '';
    const mediaInput = document.getElementById('reviewMediaUrl');
    const mediaUrl = mediaInput ? mediaInput.value.trim() : '';

    if (!comment) {
      alert('Vui lòng nhập nội dung đánh giá và trải nghiệm thực tế của bạn.');
      return;
    }

    const payload = {
      rating: currentSelectedRating,
      title: title || undefined,
      comment: comment,
      media_urls: mediaUrl ? [mediaUrl] : []
    };

    const submitBtn = document.getElementById('submitReviewBtn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang gửi đánh giá...';
    }

    try {
      const res = await window.api.post(`/api/cars/${carId}/reviews`, payload);
      if (res && res.success) {
        alert('Cảm ơn bạn! Đánh giá đã được gửi thành công và đang chờ ban quản trị kiểm duyệt.');
        window.closeReviewModal();
        const carName = document.getElementById('reviewModalCarName').textContent;
        window.loadCarReviews(carId, carName);
      } else {
        alert(res.error || 'Có lỗi xảy ra khi gửi đánh giá.');
      }
    } catch (err) {
      alert(`Lỗi: ${err.message}`);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Gửi đánh giá';
      }
    }
  };
})();
