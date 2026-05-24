/**
 * @file public/js/register-page.js
 * @description 注册页脚本。
 * 实现：国内/海外注册模式切换、图形验证码刷新、邮箱/短信验证码发送。
 * DEBUG：若验证码流程异常，优先检查 /api/captcha、/api/send-email-code、/api/send-phone-code 返回体。
 */

(function () {
  function getCountryType() {
    const checked = document.querySelector('input[name="countryType"]:checked');
    return checked ? checked.value : 'domestic';
  }

  const t = window.AI_ROLEPLAY_I18N?.t || ((key) => key);

  function syncCountryCards(countryType) {
    const domesticCard = document.getElementById('domesticCard');
    const internationalCard = document.getElementById('internationalCard');
    if (domesticCard) domesticCard.classList.toggle('active', countryType === 'domestic');
    if (internationalCard)
      internationalCard.classList.toggle('active', countryType === 'international');
  }

  function handleCountryChange() {
    const countryType = getCountryType();
    const phoneBlock = document.getElementById('phoneBlock');
    const emailBlock = document.getElementById('emailBlock');
    const emailToggle = document.getElementById('showEmailToggle');
    const emailToggleWrap = document.getElementById('emailToggleWrap');
    const numberAuthHint = document.getElementById('numberAuthHint');

    syncCountryCards(countryType);

    if (countryType === 'domestic') {
      if (phoneBlock) phoneBlock.style.display = 'block';
      if (emailToggleWrap) emailToggleWrap.style.display = 'block';
      if (emailBlock && emailToggle)
        emailBlock.style.display = emailToggle.checked ? 'block' : 'none';
      if (numberAuthHint) numberAuthHint.style.display = 'block';
    } else {
      if (phoneBlock) phoneBlock.style.display = 'none';
      if (emailBlock) emailBlock.style.display = 'block';
      if (emailToggle) emailToggle.checked = true;
      if (emailToggleWrap) emailToggleWrap.style.display = 'none';
      if (numberAuthHint) numberAuthHint.style.display = 'none';
    }
  }

  function toggleEmailBlock() {
    const countryType = getCountryType();
    const emailBlock = document.getElementById('emailBlock');
    const emailToggle = document.getElementById('showEmailToggle');
    if (countryType === 'domestic' && emailBlock && emailToggle) {
      emailBlock.style.display = emailToggle.checked ? 'block' : 'none';
    }
  }

  function unwrapApiPayload(payload) {
    if (payload?.ok && payload.data) return payload.data;
    if (payload && payload.ok === false && payload.error) return payload.error;
    return payload;
  }

  function showCaptchaHint(message) {
    const hint = document.getElementById('captchaHint');
    if (hint) {
      hint.textContent = message;
    }
  }

  function getCsrfToken() {
    return (
      window.AI_ROLEPLAY_CSRF_TOKEN ||
      document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
      ''
    );
  }

  async function apiFetch(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    const method = String(options.method || 'GET').toUpperCase();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !headers.has('X-CSRF-Token')) {
      const csrfToken = getCsrfToken();
      if (csrfToken) headers.set('X-CSRF-Token', csrfToken);
    }
    return fetch(url, {
      ...options,
      headers,
      credentials: options.credentials || 'same-origin',
    });
  }

  function withImageCacheBuster(imageUrl) {
    if (!imageUrl) return '';
    if (/^data:/i.test(imageUrl)) return imageUrl;
    const separator = imageUrl.includes('?') ? '&' : '?';
    return imageUrl + separator + 't=' + Date.now();
  }

  async function refreshCaptcha(message) {
    const captchaIdInput = document.querySelector('input[name="captchaId"]');
    const captchaTextInput = document.getElementById('captchaText');
    if (!captchaIdInput) return;
    const previousCaptchaId = captchaIdInput.value;
    const res = await apiFetch(
      '/api/captcha?previousCaptchaId=' + encodeURIComponent(previousCaptchaId)
    );
    const data = await res.json();
    captchaIdInput.value = data.captchaId;
    const captchaImage = document.getElementById('captchaImage');
    if (captchaImage) captchaImage.src = withImageCacheBuster(data.imageUrl);
    if (captchaTextInput) {
      captchaTextInput.value = '';
      captchaTextInput.focus();
    }
    showCaptchaHint(message || t('图形验证码已刷新，请输入新的验证码。'));
  }

  function applyCaptchaRefreshFromResponse(data, fallbackMessage) {
    if (!data?.nextCaptchaId || !data.nextCaptchaImageUrl) {
      return;
    }
    const captchaIdInput = document.querySelector('input[name="captchaId"]');
    const captchaImage = document.getElementById('captchaImage');
    const captchaTextInput = document.getElementById('captchaText');
    if (captchaIdInput) captchaIdInput.value = data.nextCaptchaId;
    if (captchaImage) captchaImage.src = withImageCacheBuster(data.nextCaptchaImageUrl);
    if (captchaTextInput) captchaTextInput.value = '';
    showCaptchaHint(
      t(
        data.message ||
          fallbackMessage ||
          '图形验证码已刷新；只有再次发送短信/邮箱验证码时才需要填写新的图形验证码。'
      )
    );
    if (captchaTextInput) captchaTextInput.focus();
  }

  async function sendEmailCode() {
    const email = document.getElementById('email').value.trim();
    const captchaId = document.querySelector('input[name="captchaId"]').value;
    const captchaText = document.getElementById('captchaText').value.trim();
    if (!email) {
      alert(t('先填邮箱'));
      return;
    }
    if (!captchaId || !captchaText) {
      alert(t('先填图形验证码'));
      return;
    }

    const res = await apiFetch('/api/send-email-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, countryType: getCountryType(), captchaId, captchaText }),
    });
    const payload = await res.json();
    const data = unwrapApiPayload(payload);
    applyCaptchaRefreshFromResponse(
      data,
      t('邮箱验证码处理完成；只有再次发送验证码时才需要填写新的图形验证码。')
    );
    alert(t(data.message || '已发送'));
  }

  async function sendPhoneCode() {
    const phone = document.getElementById('phone').value.trim();
    const captchaId = document.querySelector('input[name="captchaId"]').value;
    const captchaText = document.querySelector('input[name="captchaText"]').value.trim();
    if (!phone || !captchaId || !captchaText) {
      alert(t('先填手机号和图形验证码'));
      return;
    }

    const res = await apiFetch('/api/send-phone-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, captchaId, captchaText }),
    });
    const payload = await res.json();
    const data = unwrapApiPayload(payload);
    applyCaptchaRefreshFromResponse(
      data,
      t('短信验证码处理完成；只有再次发送验证码时才需要填写新的图形验证码。')
    );
    alert(t(data.message || '已发送'));
  }

  function init() {
    const emailBlock = document.getElementById('emailBlock');
    if (emailBlock?.dataset.initialDisplay) {
      emailBlock.style.display = emailBlock.dataset.initialDisplay;
    }

    document.querySelectorAll('input[name="countryType"]').forEach((input) => {
      input.addEventListener('change', handleCountryChange);
    });
    document.getElementById('showEmailToggle')?.addEventListener('change', toggleEmailBlock);
    document.querySelector('[data-refresh-captcha]')?.addEventListener('click', () => {
      refreshCaptcha(t('已刷新图形验证码，请输入新的验证码。')).catch((error) =>
        alert(error.message || t('刷新失败'))
      );
    });
    document.querySelector('[data-send-email-code]')?.addEventListener('click', () => {
      sendEmailCode().catch((error) => alert(error.message || t('发送失败')));
    });
    document.querySelector('[data-send-phone-code]')?.addEventListener('click', () => {
      sendPhoneCode().catch((error) => alert(error.message || t('发送失败')));
    });

    handleCountryChange();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
