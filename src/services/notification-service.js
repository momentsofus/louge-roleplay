/**
 * @file src/services/notification-service.js
 * @description 站内通知与客服入口配置服务。调用说明：管理后台维护通知规则与客服入口外部资源，布局与聊天页通过公开接口读取当前用户可见通知。
 */

'use strict';

const { query } = require('../lib/db');
const { redisClient } = require('../lib/redis');
const logger = require('../lib/logger');
const {
  DEFAULT_SUPPORT_QR_URL,
  normalizeBoolean,
  normalizeString,
  normalizeChoice,
  encodeDisplayScopes,
  decodeNotification,
  formatDateForInput,
  normalizeOptionalDate,
  toNumber,
  VALID_NOTIFICATION_TYPES,
  VALID_DISPLAY_POSITIONS,
  VALID_AUDIENCES,
} = require('./notifications/utils');
const {
  ensureNotificationSchema,
  seedSupportNotificationIfEmpty,
} = require('./notifications/schema');
const { listActiveNotificationsForUser } = require('./notifications/visibility');

async function invalidateNotificationBootstrapCache() {
  try {
    await redisClient.incr('notification-bootstrap:version:v1');
    await redisClient
      .expire('notification-bootstrap:version:v1', 30 * 24 * 60 * 60)
      .catch(() => {});
  } catch (error) {
    logger.warn('[notification-service] 通知前台缓存失效失败', { error: error.message });
  }
}

async function getNotificationBootstrapVersion() {
  try {
    return (await redisClient.get('notification-bootstrap:version:v1')) || '1';
  } catch (_) {
    return '1';
  }
}

async function listNotificationsForAdmin() {
  await seedSupportNotificationIfEmpty();
  const rows = await query(
    'SELECT * FROM notifications ORDER BY is_active DESC, priority DESC, id DESC'
  );
  return rows.map((row) => ({
    ...decodeNotification(row),
    starts_at_input: formatDateForInput(row.starts_at),
    ends_at_input: formatDateForInput(row.ends_at),
  }));
}

function buildNotificationPayload(payload = {}) {
  const title = normalizeString(payload.title, 120);
  const body = normalizeString(payload.body, 4000);
  if (!title) throw new Error('通知标题不能为空。');
  if (!body) throw new Error('通知内容不能为空。');

  const notificationType = normalizeChoice(
    payload.notificationType || payload.notification_type,
    VALID_NOTIFICATION_TYPES,
    'general'
  );
  const showOnce = normalizeBoolean(payload.showOnce || payload.show_once);
  const explicitNewUserOnly =
    payload.newUserOnly !== undefined || payload.new_user_only !== undefined;
  const newUserOnly = explicitNewUserOnly
    ? normalizeBoolean(payload.newUserOnly || payload.new_user_only)
    : notificationType === 'new_user'
      ? 1
      : 0;

  return {
    title,
    body,
    notificationType,
    audience: normalizeChoice(payload.audience, VALID_AUDIENCES, 'all'),
    displayScopes: encodeDisplayScopes(
      payload.displayScopes ||
        payload.display_scopes ||
        payload.displayScope ||
        payload.display_scope
    ),
    displayPosition: normalizeChoice(
      payload.displayPosition || payload.display_position,
      VALID_DISPLAY_POSITIONS,
      'modal'
    ),
    displayDurationMs: Math.max(
      0,
      toNumber(payload.displayDurationMs || payload.display_duration_ms, 0)
    ),
    forceDisplay: normalizeBoolean(payload.forceDisplay || payload.force_display),
    showOnce,
    newUserOnly,
    supportQrUrl: normalizeString(payload.supportQrUrl || payload.support_qr_url, 500) || null,
    actionLabel: normalizeString(payload.actionLabel || payload.action_label, 80) || null,
    actionUrl: normalizeString(payload.actionUrl || payload.action_url, 500) || null,
    startsAt: normalizeOptionalDate(payload.startsAt || payload.starts_at),
    endsAt: normalizeOptionalDate(payload.endsAt || payload.ends_at),
    isActive: normalizeBoolean(payload.isActive || payload.is_active),
    priority: toNumber(payload.priority, 0) || 0,
  };
}

async function createNotification(payload) {
  await ensureNotificationSchema();
  const data = buildNotificationPayload(payload);
  const result = await query(
    `INSERT INTO notifications (
      title, body, notification_type, audience, display_scopes, display_position, display_duration_ms,
      force_display, show_once, new_user_only, support_qr_url, action_label, action_url,
      starts_at, ends_at, is_active, priority, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [
      data.title,
      data.body,
      data.notificationType,
      data.audience,
      data.displayScopes,
      data.displayPosition,
      data.displayDurationMs,
      data.forceDisplay,
      data.showOnce,
      data.newUserOnly,
      data.supportQrUrl,
      data.actionLabel,
      data.actionUrl,
      data.startsAt,
      data.endsAt,
      data.isActive,
      data.priority,
    ]
  );
  await invalidateNotificationBootstrapCache();
  return result.insertId;
}

async function updateNotification(id, payload) {
  await ensureNotificationSchema();
  const notificationId = Number(id);
  if (!Number.isFinite(notificationId) || notificationId <= 0) {
    throw new Error('通知 ID 不正确。');
  }
  const data = buildNotificationPayload(payload);
  await query(
    `UPDATE notifications
     SET title = ?, body = ?, notification_type = ?, audience = ?, display_scopes = ?, display_position = ?, display_duration_ms = ?,
         force_display = ?, show_once = ?, new_user_only = ?, support_qr_url = ?, action_label = ?, action_url = ?,
         starts_at = ?, ends_at = ?, is_active = ?, priority = ?, updated_at = NOW()
     WHERE id = ?`,
    [
      data.title,
      data.body,
      data.notificationType,
      data.audience,
      data.displayScopes,
      data.displayPosition,
      data.displayDurationMs,
      data.forceDisplay,
      data.showOnce,
      data.newUserOnly,
      data.supportQrUrl,
      data.actionLabel,
      data.actionUrl,
      data.startsAt,
      data.endsAt,
      data.isActive,
      data.priority,
      notificationId,
    ]
  );
  await invalidateNotificationBootstrapCache();
}

async function deleteNotification(id) {
  await ensureNotificationSchema();
  await query('DELETE FROM notifications WHERE id = ?', [Number(id)]);
  await invalidateNotificationBootstrapCache();
}

async function getClientNotificationBootstrap(user = null, options = {}) {
  try {
    return await listActiveNotificationsForUser(user, options);
  } catch (error) {
    logger.warn('[notification-service] 通知加载失败，前端降级为空', { error: error.message });
    return [];
  }
}

module.exports = {
  DEFAULT_SUPPORT_QR_URL,
  ensureNotificationSchema,
  listNotificationsForAdmin,
  listActiveNotificationsForUser,
  getNotificationBootstrapVersion,
  getClientNotificationBootstrap,
  createNotification,
  updateNotification,
  deleteNotification,
};
