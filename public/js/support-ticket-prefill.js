/**
 * @file public/js/support-ticket-prefill.js
 * @description 帮助与反馈页 BUG 自动工单草稿增强：提交前补充面向客服排查的设备环境摘要，避免暴露内部技术细节。
 */

(function () {
  function getBrowserName() {
    const ua = window.navigator.userAgent || '';
    if (/Edg\//.test(ua)) return 'Microsoft Edge';
    if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return 'Safari';
    if (/Firefox\//.test(ua)) return 'Firefox';
    return '未知浏览器';
  }

  function getPlatformName() {
    const ua = window.navigator.userAgent || '';
    const platform = window.navigator.platform || '';
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua)) return 'iPad';
    if (/Android/.test(ua)) return 'Android';
    if (/Windows/.test(ua) || /Win/.test(platform)) return 'Windows';
    if (/Mac OS X|Macintosh/.test(ua) || /Mac/.test(platform)) return 'macOS';
    if (/Linux/.test(ua)) return 'Linux';
    return platform || '未知系统';
  }

  function buildEnvironmentText(existing) {
    const screenText = window.screen ? window.screen.width + ' × ' + window.screen.height : '未知';
    const lines = [
      String(existing || '').trim(),
      '设备系统：' + getPlatformName(),
      '浏览器：' + getBrowserName(),
      '屏幕尺寸：' + screenText,
      '页面语言：' + (window.navigator.language || '未知'),
      '提交时间：' + new Date().toLocaleString(),
    ].filter(Boolean);
    return lines.join('\n').slice(0, 2000);
  }

  function fillSupportPrefillForm() {
    const form = document.querySelector('[data-support-prefill-form]');
    if (!form) return;
    const bugInput = form.querySelector('input[name="bugId"]');
    if (!bugInput || !bugInput.value) return;
    const env = form.querySelector('textarea[name="environment"]');
    if (!env || env.dataset.prefillEnhanced === '1') return;
    env.value = buildEnvironmentText(env.value);
    env.dataset.prefillEnhanced = '1';
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fillSupportPrefillForm, { once: true });
  } else {
    fillSupportPrefillForm();
  }
}());
