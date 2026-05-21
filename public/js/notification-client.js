/**
 * @file public/js/notification-client.js
 * @description 前台站内通知与客服入口展示。调用说明：layout 注入 bootstrap 后自动显示，聊天错误可触发 support 模式。
 */

(function () {
  const bootstrap = window.AI_ROLEPLAY_NOTIFICATIONS || { items: [] };
  const t =
    window.AI_ROLEPLAY_I18N && typeof window.AI_ROLEPLAY_I18N.t === 'function'
      ? window.AI_ROLEPLAY_I18N.t.bind(window.AI_ROLEPLAY_I18N)
      : (key) => key;
  const notifications = Array.isArray(bootstrap.items) ? bootstrap.items : [];
  const storagePrefix = 'louge.notification.seen.';
  let activeOverlay = null;

  function text(value) {
    return String(value || '').trim();
  }

  const renderMarkdownInto =
    window.LougeNotificationMarkdown &&
    typeof window.LougeNotificationMarkdown.renderMarkdownInto === 'function'
      ? window.LougeNotificationMarkdown.renderMarkdownInto
      : (element, notification) => {
          if (!element) return;
          element.textContent = text(notification.bodyHtml || notification.body);
        };

  function storageKey(notification) {
    return storagePrefix + String(notification.id || notification.title || 'unknown');
  }

  function hasSeen(notification) {
    if (!notification || notification.forceDisplay) return false;
    if (!notification.showOnce) return false;
    try {
      return window.localStorage.getItem(storageKey(notification)) === '1';
    } catch (_) {
      return false;
    }
  }

  function markSeen(notification) {
    if (!notification?.showOnce) return;
    try {
      window.localStorage.setItem(storageKey(notification), '1');
    } catch (_) {
      // localStorage may be unavailable in private mode; ignore.
    }
  }

  function qrImageUrl(rawValue) {
    const value = text(rawValue);
    if (!value) return '';
    return (
      'https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=' +
      encodeURIComponent(value)
    );
  }

  function closeActiveOverlay(notification) {
    if (!activeOverlay) return;
    activeOverlay.classList.remove('is-visible');
    const overlay = activeOverlay;
    activeOverlay = null;
    window.setTimeout(() => overlay.remove(), 180);
    markSeen(notification);
  }

  function buildSupportQr(notification) {
    const value = text(notification.supportQrUrl || notification.actionUrl);
    if (!value) return null;
    const wrap = document.createElement('div');
    wrap.className = 'site-notification-qr';

    const img = document.createElement('img');
    img.alt = t('微信扫码联系客服');
    img.loading = 'lazy';
    img.src = qrImageUrl(value);

    const hint = document.createElement('div');
    hint.className = 'site-notification-qr__hint';
    hint.textContent = t('微信扫码联系客服');

    wrap.appendChild(img);
    wrap.appendChild(hint);
    return wrap;
  }

  function renderToast(notification) {
    const toast = document.createElement('div');
    toast.className = 'site-notification-toast';
    toast.innerHTML =
      '<strong></strong><span></span><a hidden></a><button type="button">×</button>';
    toast.querySelector('button').setAttribute('aria-label', t('关闭通知'));
    const action = toast.querySelector('a');
    if (text(notification.actionUrl)) {
      action.hidden = false;
      action.href = text(notification.actionUrl);
      action.textContent = text(notification.actionLabel) || t('打开链接');
    }
    toast.querySelector('strong').textContent = text(notification.title) || t('通知');
    renderMarkdownInto(toast.querySelector('span'), notification);
    toast.querySelector('button').addEventListener('click', () => {
      toast.remove();
      markSeen(notification);
    });
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    const duration = Number(notification.displayDurationMs || 0);
    if (duration > 0) {
      window.setTimeout(() => {
        toast.classList.remove('is-visible');
        window.setTimeout(() => toast.remove(), 180);
        markSeen(notification);
      }, duration);
    }
  }

  function renderBanner(notification) {
    const banner = document.createElement('div');
    banner.className = 'site-notification-banner';
    const copy = document.createElement('div');
    copy.innerHTML = '<strong></strong><span></span>';
    copy.querySelector('strong').textContent = text(notification.title) || t('通知');
    renderMarkdownInto(copy.querySelector('span'), notification);
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = t('知道了');
    close.addEventListener('click', () => {
      banner.remove();
      markSeen(notification);
    });
    banner.appendChild(copy);
    if (text(notification.actionUrl)) {
      const action = document.createElement('a');
      action.className = 'site-notification-action';
      action.href = text(notification.actionUrl);
      action.textContent = text(notification.actionLabel) || t('打开链接');
      banner.appendChild(action);
    }
    banner.appendChild(close);
    document.body.prepend(banner);
    const duration = Number(notification.displayDurationMs || 0);
    if (duration > 0) {
      window.setTimeout(() => {
        banner.remove();
        markSeen(notification);
      }, duration);
    }
  }

  function renderModal(notification, options) {
    if (activeOverlay) {
      activeOverlay.remove();
      activeOverlay = null;
    }
    const overlay = document.createElement('div');
    overlay.className = 'site-notification-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    const card = document.createElement('div');
    card.className = 'site-notification-card';

    const kicker = document.createElement('div');
    kicker.className = 'site-notification-kicker';
    kicker.textContent = options?.supportMode ? t('联系客服') : t('通知');

    const title = document.createElement('h2');
    title.textContent = text(notification.title) || t('通知');

    const body = document.createElement('div');
    body.className = 'site-notification-body';
    renderMarkdownInto(body, notification);

    const qr = buildSupportQr(notification);

    const actions = document.createElement('div');
    actions.className = 'site-notification-actions';

    const isSupportModal =
      Boolean(options?.supportMode) || text(notification.notificationType) === 'support';

    if (!isSupportModal && text(notification.actionUrl)) {
      const action = document.createElement('a');
      action.className = 'site-notification-action';
      action.href = text(notification.actionUrl);
      action.target = '_blank';
      action.rel = 'noopener noreferrer';
      action.textContent = text(notification.actionLabel) || t('打开链接');
      actions.appendChild(action);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = notification.forceDisplay ? t('暂时关闭') : t('知道了');
    close.addEventListener('click', () => closeActiveOverlay(notification));
    actions.appendChild(close);

    const scrollArea = document.createElement('div');
    scrollArea.className = 'site-notification-scroll';
    scrollArea.appendChild(body);
    if (qr) scrollArea.appendChild(qr);

    card.appendChild(kicker);
    card.appendChild(title);
    card.appendChild(scrollArea);
    card.appendChild(actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    activeOverlay = overlay;
    requestAnimationFrame(() => overlay.classList.add('is-visible'));

    overlay.addEventListener('click', (event) => {
      if (event.target === overlay && !notification.forceDisplay) {
        closeActiveOverlay(notification);
      }
    });

    const duration = Number(notification.displayDurationMs || 0);
    if (duration > 0 && !notification.forceDisplay) {
      window.setTimeout(() => closeActiveOverlay(notification), duration);
    }
  }

  function showNotification(notification, options) {
    if (!notification || hasSeen(notification)) return false;
    const position = text(notification.displayPosition) || 'modal';
    if (position === 'toast') {
      renderToast(notification);
      return true;
    }
    if (position === 'banner') {
      renderBanner(notification);
      return true;
    }
    renderModal(notification, options || {});
    return true;
  }

  function showInitialNotifications() {
    notifications
      .filter((item) => !hasSeen(item))
      .sort(
        (a, b) =>
          Number(b.forceDisplay || 0) - Number(a.forceDisplay || 0) ||
          Number(b.priority || 0) - Number(a.priority || 0)
      )
      .slice(0, 3)
      .forEach((notification, index) => {
        window.setTimeout(() => showNotification(notification), index * 450);
      });
  }

  function buildClientBugId() {
    if (
      window.LougeClientErrorReporter &&
      typeof window.LougeClientErrorReporter.buildClientBugId === 'function'
    ) {
      return window.LougeClientErrorReporter.buildClientBugId();
    }
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const random = Math.random().toString(16).slice(2, 10).toUpperCase().padEnd(8, '0');
    return 'BUG-' + date + '-C' + random.slice(0, 7);
  }

  function buildSupportTarget(options) {
    const params = new URLSearchParams();
    const bugId = text(options?.bugId) || buildClientBugId();
    if (
      window.LougeClientErrorReporter &&
      typeof window.LougeClientErrorReporter.report === 'function' &&
      options?.reason &&
      options.reason !== 'manual'
    ) {
      window.LougeClientErrorReporter.report({
        ...(options || {}),
        bugId,
        errorCode: text(options?.errorCode) || text(options?.reason) || 'CLIENT_ERROR',
        source: text(options?.source) || 'support-redirect',
      });
    }
    params.set('bugId', bugId);
    params.set('requestId', text(options?.requestId) || bugId);
    params.set('errorCode', text(options?.errorCode) || text(options?.reason) || 'CLIENT_ERROR');
    params.set('from', text(options?.from) || (window.location ? window.location.href : ''));
    params.set('occurredAt', new Date().toISOString());
    return '/support?' + params.toString() + '#new-ticket';
  }

  function openSupportTicketDraft(options) {
    window.location.href = buildSupportTarget(options);
    return true;
  }

  async function showSupport(options) {
    if (options?.reason && options.reason !== 'manual') {
      return openSupportTicketDraft(options);
    }
    const target = buildSupportTarget({ ...(options || {}), reason: 'manual' });
    return showNotification(
      {
        id: 'support-ticket-entry',
        title: t('需要客服协助？'),
        body: t(
          '遇到报错或页面状态不对时，请提交帮助与反馈工单。系统会自动带上 BUG ID、页面和设备信息。'
        ),
        notificationType: 'support',
        displayPosition: 'modal',
        actionUrl: target,
        actionLabel: t('打开帮助与反馈'),
        showOnce: false,
        forceDisplay: false,
      },
      { supportMode: false, ...(options || {}) }
    );
  }

  window.LougeNotifications = {
    show: showNotification,
    showSupport,
    items: notifications,
  };

  document.addEventListener('click', (event) => {
    const trigger = event.target?.closest ? event.target.closest('[data-open-support]') : null;
    if (!trigger) return;
    event.preventDefault();
    showSupport({ reason: trigger.getAttribute('data-support-reason') || 'manual' });
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showInitialNotifications, { once: true });
  } else {
    showInitialNotifications();
  }
})();
