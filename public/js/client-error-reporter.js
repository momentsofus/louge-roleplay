/**
 * @file public/js/client-error-reporter.js
 * @description 客户端异常诊断上报。只记录技术排查必要摘要，不采集用户输入正文或聊天内容。
 */

(function () {
  const MAX_STRING = 900;
  const MAX_STACK = 3000;
  const MAX_REPORTS_PER_PAGE = 5;
  let reportCount = 0;

  function text(value, maxLength) {
    return String(value == null ? '' : value).slice(0, maxLength || MAX_STRING);
  }

  function buildClientBugId() {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const random = Math.random().toString(16).slice(2, 10).toUpperCase().padEnd(8, '0');
    return 'BUG-' + date + '-C' + random.slice(0, 7);
  }

  function getCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    return window.AI_ROLEPLAY_CSRF_TOKEN || (meta ? meta.getAttribute('content') : '');
  }

  function getEnvironment() {
    return {
      url: window.location ? window.location.href : '',
      path: window.location ? window.location.pathname + window.location.search : '',
      userAgent: navigator.userAgent || '',
      language: navigator.language || '',
      platform: navigator.platform || '',
      screen: window.screen ? `${window.screen.width}x${window.screen.height}` : '',
      viewport: `${window.innerWidth || 0}x${window.innerHeight || 0}`,
      online: typeof navigator.onLine === 'boolean' ? navigator.onLine : null,
      timezone: Intl.DateTimeFormat ? Intl.DateTimeFormat().resolvedOptions().timeZone : '',
      occurredAt: new Date().toISOString(),
    };
  }

  function normalizeError(errorLike) {
    if (!errorLike) return {};
    const error = errorLike.reason || errorLike.error || errorLike;
    return {
      name: text(error && error.name ? error.name : errorLike.type || 'Error', 120),
      message: text(error && error.message ? error.message : String(error || ''), MAX_STRING),
      stack: text(error && error.stack ? error.stack : '', MAX_STACK),
      filename: text(errorLike.filename || '', 300),
      lineno: Number(errorLike.lineno || 0) || 0,
      colno: Number(errorLike.colno || 0) || 0,
    };
  }

  function submitReport(payload) {
    const body = JSON.stringify(payload);
    const csrfToken = getCsrfToken();
    if (navigator.sendBeacon && typeof Blob !== 'undefined') {
      try {
        const blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon('/api/client-error-reports', blob)) return;
      } catch (_) {}
    }
    if (typeof fetch !== 'function') return;
    const headers = { 'Content-Type': 'application/json' };
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    fetch('/api/client-error-reports', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      keepalive: true,
      body,
    }).catch(() => {});
  }

  function reportClientError(input) {
    if (reportCount >= MAX_REPORTS_PER_PAGE) return '';
    reportCount += 1;
    const payload = {
      bugId: text(input && input.bugId, 48) || buildClientBugId(),
      requestId: text(input && input.requestId, 120),
      errorCode: text(input && (input.errorCode || input.reason), 120) || 'CLIENT_ERROR',
      source: text(input && input.source, 120) || 'client',
      endpoint: text(input && input.endpoint, 300),
      status: Number(input && input.status) || 0,
      statusText: text(input && input.statusText, 160),
      responseSnippet: text(input && input.responseSnippet, 1200),
      error: normalizeError(input && (input.error || input.event || input.reason || input)),
      environment: getEnvironment(),
    };
    submitReport(payload);
    return payload.bugId;
  }

  window.LougeClientErrorReporter = {
    report: reportClientError,
    buildClientBugId,
  };

  window.addEventListener('error', (event) => {
    reportClientError({ source: 'window.error', errorCode: 'WINDOW_ERROR', event });
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportClientError({ source: 'window.unhandledrejection', errorCode: 'UNHANDLED_REJECTION', event });
  });
}());
