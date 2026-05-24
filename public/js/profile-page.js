/**
 * @file public/js/profile-page.js
 * @description 个人资料页验证码刷新、邮箱验证码和短信验证码发送交互。
 */

document.addEventListener('DOMContentLoaded', () => {
  const t = window.AI_ROLEPLAY_I18N?.t || ((key) => key);

  function unwrapApiPayload(payload) {
    if (payload?.ok && payload.data) return payload.data;
    if (payload && payload.ok === false && payload.error) return payload.error;
    return payload;
  }

  function showCaptchaHint(message) {
    const hint = document.getElementById('profileCaptchaHint');
    if (hint) {
      hint.textContent = message;
    }
  }

  function getCaptchaPayload() {
    return {
      captchaId: document.querySelector('input[name="captchaId"]')?.value || '',
      captchaText: document.getElementById('profileCaptchaText')?.value.trim() || '',
    };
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

  function applyCaptchaRefreshFromResponse(data, fallbackMessage) {
    if (!data?.nextCaptchaId || !data.nextCaptchaImageUrl) {
      return;
    }
    const captchaIdInput = document.querySelector('input[name="captchaId"]');
    const captchaImage = document.getElementById('profileCaptchaImage');
    const captchaTextInput = document.getElementById('profileCaptchaText');
    if (captchaIdInput) captchaIdInput.value = data.nextCaptchaId;
    if (captchaImage) captchaImage.src = withImageCacheBuster(data.nextCaptchaImageUrl);
    if (captchaTextInput) captchaTextInput.value = '';
    showCaptchaHint(
      t(
        data.message ||
          fallbackMessage ||
          '图形验证码已刷新；再次发送验证码时请输入新的图形验证码。'
      )
    );
  }

  async function refreshCaptcha(message) {
    const captchaIdInput = document.querySelector('input[name="captchaId"]');
    const captchaTextInput = document.getElementById('profileCaptchaText');
    if (!captchaIdInput) return;
    const previousCaptchaId = captchaIdInput.value;
    const res = await apiFetch(
      '/api/captcha?previousCaptchaId=' + encodeURIComponent(previousCaptchaId)
    );
    const data = await res.json();
    captchaIdInput.value = data.captchaId;
    const captchaImage = document.getElementById('profileCaptchaImage');
    if (captchaImage) captchaImage.src = withImageCacheBuster(data.imageUrl);
    if (captchaTextInput) captchaTextInput.value = '';
    showCaptchaHint(message || t('图形验证码已刷新，请输入新的验证码。'));
    if (captchaTextInput) captchaTextInput.focus();
  }

  async function sendEmailCode() {
    const email = document.querySelector('input[name="email"]')?.value.trim() || '';
    const { captchaId, captchaText } = getCaptchaPayload();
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
      body: JSON.stringify({
        email,
        countryType: 'domestic',
        purpose: 'profile-email',
        captchaId,
        captchaText,
      }),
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
    const phone = document.querySelector('input[name="phone"]')?.value.trim() || '';
    const { captchaId, captchaText } = getCaptchaPayload();
    if (!phone || !captchaId || !captchaText) {
      alert(t('先填手机号和图形验证码'));
      return;
    }

    const res = await apiFetch('/api/send-phone-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, purpose: 'profile-phone', captchaId, captchaText }),
    });
    const payload = await res.json();
    const data = unwrapApiPayload(payload);
    applyCaptchaRefreshFromResponse(
      data,
      t('短信验证码处理完成；只有再次发送验证码时才需要填写新的图形验证码。')
    );
    alert(t(data.message || '已发送'));
  }

  document.querySelector('[data-refresh-profile-captcha]')?.addEventListener('click', () => {
    refreshCaptcha(t('已刷新图形验证码，请输入新的验证码。')).catch((error) =>
      alert(error.message || t('刷新失败'))
    );
  });
  document.querySelector('[data-send-profile-email-code]')?.addEventListener('click', () => {
    sendEmailCode().catch((error) => alert(error.message || t('发送失败')));
  });
  document.querySelector('[data-send-profile-phone-code]')?.addEventListener('click', () => {
    sendPhoneCode().catch((error) => alert(error.message || t('发送失败')));
  });
});
