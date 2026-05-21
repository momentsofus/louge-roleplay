'use strict';

const { query } = require('../../lib/db');
const { markdownToHtml } = require('../markdown-service');
const { seedSupportNotificationIfEmpty } = require('./schema');
const {
  normalizeBoolean,
  decodeDisplayScopes,
  decodeNotification,
  normalizeNotificationPageScope,
} = require('./utils');

function normalizePageScope(value) {
  return normalizeNotificationPageScope(value);
}

function isNotificationVisibleOnPage(notification, pageScope) {
  const scopes = decodeDisplayScopes(
    notification?.display_scopes || notification?.displayScopes || 'global'
  );
  return scopes.includes('global') || scopes.includes(normalizePageScope(pageScope));
}

function isNotificationVisibleToUser(notification, user) {
  if (!notification || Number(notification.is_active || 0) !== 1) return false;
  const audience = String(notification.audience || 'all');
  if (audience === 'guest' && user) return false;
  if (audience === 'user' && !user) return false;
  if (audience === 'admin' && user?.role !== 'admin') return false;
  if (Number(notification.new_user_only || 0) === 1 && user) {
    const createdAt = new Date(notification.user_created_at || user.created_at || 0).getTime();
    if (Number.isFinite(createdAt) && Date.now() - createdAt > 7 * 24 * 60 * 60 * 1000) {
      return false;
    }
  }
  return true;
}

async function listActiveNotificationsForUser(user = null, options = {}) {
  await seedSupportNotificationIfEmpty();
  const supportOnly = normalizeBoolean(options.supportOnly || false) === 1;
  const pageScope = normalizePageScope(options.pageScope || options.displayScope || 'global');
  const params = [];
  let sql = `
    SELECT * FROM notifications
    WHERE is_active = 1
      AND (starts_at IS NULL OR starts_at <= NOW())
      AND (ends_at IS NULL OR ends_at >= NOW())
  `;
  if (supportOnly) {
    sql += " AND notification_type = 'support'";
  } else {
    // 客服入口是被动支持资源，只在报错页、聊天失败或用户主动求助时调用；
    // 不参与页面初始化通知，否则会在每次刷新时弹出。
    sql += " AND notification_type <> 'support'";
  }
  sql += ' ORDER BY force_display DESC, priority DESC, id DESC LIMIT 20';

  const rows = await query(sql, params);
  return rows
    .map(decodeNotification)
    .filter((notification) => isNotificationVisibleToUser(notification, user))
    .filter((notification) => supportOnly || isNotificationVisibleOnPage(notification, pageScope))
    .map((notification) => ({
      id: notification.id,
      title: notification.title,
      body: notification.body,
      bodyHtml: markdownToHtml(notification.body),
      notificationType: notification.notification_type,
      audience: notification.audience,
      displayScopes: notification.displayScopes,
      displayPosition: notification.display_position,
      displayDurationMs: notification.display_duration_ms,
      forceDisplay: notification.force_display === 1,
      showOnce: notification.show_once === 1,
      newUserOnly: notification.new_user_only === 1,
      supportQrUrl: notification.support_qr_url || '',
      actionLabel: notification.action_label || '',
      actionUrl: notification.action_url || '',
      priority: notification.priority,
    }));
}

module.exports = { listActiveNotificationsForUser };
