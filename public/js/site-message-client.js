/**
 * @file public/js/site-message-client.js
 * @description 站内信与工单未读状态实时轮询与轻量提醒。
 */

(function () {
  const t =
    window.AI_ROLEPLAY_I18N && typeof window.AI_ROLEPLAY_I18N.t === 'function'
      ? window.AI_ROLEPLAY_I18N.t.bind(window.AI_ROLEPLAY_I18N)
      : (key, vars) => String(key || '').replace(/\{(\w+)\}/g, (_, name) => vars?.[name] ?? '');
  const bootstrap = window.AI_ROLEPLAY_SITE_MESSAGES || { unreadCount: 0 };
  const supportBootstrap = window.AI_ROLEPLAY_SUPPORT_TICKETS || { unreadCount: 0 };
  const currentUser = window.AI_ROLEPLAY_CURRENT_USER || null;
  if (!currentUser) return;

  let unreadCount = Number(bootstrap.unreadCount || 0);
  let unreadSupportTicketCount = Number(supportBootstrap.unreadCount || 0);
  let lastShownMessageId = 0;
  let lastShownTicketId = 0;

  function formatCount(count) {
    const normalized = Number(count || 0);
    return normalized > 99 ? '99+' : String(normalized);
  }

  function ensureBadge(selector, linkHref, extraClass) {
    let badge = document.querySelector(selector);
    if (badge) return badge;
    const link = document.querySelector('a[href="' + linkHref + '"]');
    if (!link) return null;
    badge = document.createElement('span');
    badge.className = 'site-message-badge' + (extraClass ? ' ' + extraClass : '');
    badge.setAttribute(selector.slice(1, -1), '');
    link.appendChild(badge);
    return badge;
  }

  function updateBadge(count) {
    unreadCount = Number(count || 0);
    const badge = ensureBadge('[data-site-message-badge]', '/messages', '');
    if (!badge) return;
    badge.textContent = formatCount(unreadCount);
    badge.hidden = unreadCount <= 0;
  }

  function updateSupportTicketBadge(count) {
    unreadSupportTicketCount = Number(count || 0);
    const badge = ensureBadge(
      '[data-support-ticket-badge]',
      '/support',
      'support-ticket-nav-badge'
    );
    if (!badge) return;
    badge.textContent = formatCount(unreadSupportTicketCount);
    badge.hidden = unreadSupportTicketCount <= 0;
  }

  function showToast(payload) {
    if (
      !payload ||
      !window.LougeNotifications ||
      typeof window.LougeNotifications.show !== 'function'
    )
      return;
    window.LougeNotifications.show(payload);
  }

  function showInboxToast(message) {
    if (!message || Number(message.id || 0) <= lastShownMessageId) return;
    lastShownMessageId = Number(message.id || 0);
    if (window.location.pathname === '/messages') return;
    showToast({
      id: 'site-message-' + message.id,
      title: t('新的站内信'),
      body: String(message.title || '').trim() || t('你收到了一封新的站内信。'),
      notificationType: 'general',
      displayPosition: 'toast',
      displayDurationMs: 6000,
      showOnce: true,
      forceDisplay: false,
      actionLabel: t('查看站内信'),
      actionUrl: '/messages',
    });
  }

  function showSupportTicketToast(ticket) {
    if (!ticket || Number(ticket.id || 0) <= lastShownTicketId) return;
    lastShownTicketId = Number(ticket.id || 0);
    if (window.location.pathname.indexOf('/support') === 0) return;
    showToast({
      id: 'support-ticket-' + ticket.id + '-' + Number(ticket.unread_for_user || 0),
      title: t('工单有新消息'),
      body:
        String(ticket.title || ticket.ticket_code || '').trim() ||
        t('你的帮助与反馈工单有新的回复。'),
      notificationType: 'general',
      displayPosition: 'toast',
      displayDurationMs: 6000,
      showOnce: true,
      forceDisplay: false,
      actionLabel: t('查看工单'),
      actionUrl: '/support/' + ticket.id,
    });
  }

  async function refreshStatus() {
    try {
      const response = await fetch('/api/site-messages/status', {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) return;
      const payload = await response.json();
      const data = payload?.ok && payload.data ? payload.data : payload;
      const nextCount = Number(data.unreadCount || 0);
      if (nextCount > unreadCount && Array.isArray(data.latest) && data.latest.length) {
        showInboxToast(data.latest[0]);
      }
      updateBadge(nextCount);

      const supportTickets = data.supportTickets || {};
      const nextSupportCount = Number(supportTickets.unreadCount || 0);
      if (
        nextSupportCount > unreadSupportTicketCount &&
        Array.isArray(supportTickets.latest) &&
        supportTickets.latest.length
      ) {
        showSupportTicketToast(supportTickets.latest[0]);
      }
      updateSupportTicketBadge(nextSupportCount);
    } catch (_) {
      // Ignore transient network errors; next poll will retry.
    }
  }

  updateBadge(unreadCount);
  updateSupportTicketBadge(unreadSupportTicketCount);
  window.setInterval(refreshStatus, 15000);
  window.addEventListener('focus', refreshStatus);
})();
