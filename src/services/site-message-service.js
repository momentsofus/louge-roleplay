/**
 * @file src/services/site-message-service.js
 * @description 站内信服务：管理员批量投递、用户收件箱、未读轮询与已读状态。
 */

'use strict';

const { query, getDbType, withTransaction } = require('../lib/db');
const { redisClient } = require('../lib/redis');
const { markdownToHtml } = require('./markdown-service');
const {
  SiteMessageValidationError,
  isDeadlockOrLockWaitError,
  delay,
  buildMessagePayload,
  invalidateUnreadSiteMessageCountCache,
  invalidateAllUnreadSiteMessageCountCacheBestEffort,
} = require('./site-messages/utils');
const { ensureSiteMessageSchema } = require('./site-messages/schema');



async function resolveRecipients(data) {
  const params = [];
  let sql = `
    SELECT DISTINCT u.id
    FROM users u
    LEFT JOIN user_subscriptions us ON us.user_id = u.id AND us.status = 'active'
    LEFT JOIN plans p ON p.id = us.plan_id
    WHERE 1 = 1
  `;

  if (data.targetMode === 'users') {
    sql += ` AND u.id IN (${data.userIds.map(() => '?').join(',')})`;
    params.push(...data.userIds);
  } else if (data.targetMode === 'filtered') {
    if (data.filterRole !== 'any') {
      sql += ' AND u.role = ?';
      params.push(data.filterRole);
    }
    if (data.filterStatus !== 'any') {
      sql += ' AND u.status = ?';
      params.push(data.filterStatus);
    }
    if (data.filterPlanCode) {
      sql += ' AND p.code = ?';
      params.push(data.filterPlanCode);
    }
  }

  sql += ' ORDER BY u.id ASC';
  const rows = (await query(sql, params)).slice(0, 5000);
  return rows.map((row) => Number(row.id)).filter((id) => id > 0);
}

async function createSiteMessage(payload, senderAdminUserId = null) {
  await ensureSiteMessageSchema();
  const data = buildMessagePayload(payload);
  const recipientIds = await resolveRecipients(data);
  if (!recipientIds.length) {
    throw new SiteMessageValidationError('没有匹配到可投递的用户，请调整筛选条件或改用全体用户。', 'SITE_MESSAGE_NO_RECIPIENTS');
  }

  const result = await withTransaction(async (conn) => {
    const [messageResult] = await conn.execute(
      `INSERT INTO site_messages (
        title, body, sender_admin_user_id, target_mode, filter_role, filter_status,
        filter_plan_code, is_important, recipient_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        data.title,
        data.body,
        senderAdminUserId ? Number(senderAdminUserId) : null,
        data.targetMode,
        data.filterRole,
        data.filterStatus,
        data.filterPlanCode || null,
        data.isImportant,
        recipientIds.length,
      ],
    );
    const messageId = Number(messageResult.insertId);
    for (const userId of recipientIds) {
      await conn.execute(
        'INSERT INTO site_message_recipients (message_id, user_id, is_read, created_at) VALUES (?, ?, 0, NOW())',
        [messageId, userId],
      );
    }
    return { messageId, recipientCount: recipientIds.length };
  });
  await invalidateUnreadSiteMessageCountCache(recipientIds.slice(0, 1000));
  return result;
}

async function listSiteMessagesForAdmin(limit = 50) {
  await ensureSiteMessageSchema();
  return query(
    `SELECT sm.*, COALESCE(rc.actual_recipient_count, sm.recipient_count) AS recipient_count,
            u.username AS sender_username, ru.username AS revoked_by_username
     FROM site_messages sm
     LEFT JOIN (
       SELECT message_id, COUNT(*) AS actual_recipient_count
       FROM site_message_recipients
       GROUP BY message_id
     ) rc ON rc.message_id = sm.id
     LEFT JOIN users u ON u.id = sm.sender_admin_user_id
     LEFT JOIN users ru ON ru.id = sm.revoked_by_admin_user_id
     ORDER BY sm.id DESC`,
    [],
  ).then((rows) => rows
    .slice(0, Math.max(1, Math.min(100, Number(limit || 50))))
    .map((message) => ({ ...message, body_html: markdownToHtml(message.body) })));
}

async function ensureGlobalMessagesForUser(userId) {
  await ensureSiteMessageSchema();
  const normalizedUserId = Number(userId);
  if (!Number.isFinite(normalizedUserId) || normalizedUserId <= 0) return;

  const globalMessages = await query(
    `SELECT id, created_at
     FROM site_messages
     WHERE target_mode = 'all' AND COALESCE(is_revoked, 0) = 0
     ORDER BY id ASC`,
  );
  if (!globalMessages.length) return;

  const dbType = getDbType();
  const values = globalMessages.map((message) => [Number(message.id), normalizedUserId, message.created_at]);
  const mysqlPlaceholders = values.map(() => '(?, ?, 0, ?)').join(', ');
  const mysqlParams = values.flat();

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      if (dbType === 'mysql') {
        await query(
          `INSERT IGNORE INTO site_message_recipients (message_id, user_id, is_read, created_at)
           VALUES ${mysqlPlaceholders}`,
          mysqlParams,
        );
      } else {
        for (const value of values) {
          await query(
            `INSERT OR IGNORE INTO site_message_recipients (message_id, user_id, is_read, created_at)
             VALUES (?, ?, 0, ?)`,
            value,
          );
        }
      }
      return;
    } catch (error) {
      if (dbType !== 'mysql' || !isDeadlockOrLockWaitError(error) || attempt >= 3) {
        throw error;
      }
      await delay(25 * attempt);
    }
  }
}

async function listInboxMessagesForUser(userId, { unreadOnly = false, limit = 50 } = {}) {
  await ensureGlobalMessagesForUser(userId);
  const params = [Number(userId)];
  let sql = `
    SELECT smr.id AS recipient_id, smr.is_read, smr.read_at, smr.created_at AS delivered_at,
           sm.id, sm.title, sm.body, sm.is_important, sm.created_at
    FROM site_message_recipients smr
    JOIN site_messages sm ON sm.id = smr.message_id
    WHERE smr.user_id = ? AND COALESCE(sm.is_revoked, 0) = 0
  `;
  if (unreadOnly) {
    sql += ' AND smr.is_read = 0';
  }
  sql += ' ORDER BY smr.is_read ASC, sm.is_important DESC, sm.id DESC';
  const rows = await query(sql, params);
  return rows
    .slice(0, Math.max(1, Math.min(100, Number(limit || 50))))
    .map((message) => ({ ...message, body_html: markdownToHtml(message.body) }));
}

async function getUnreadSiteMessageCount(userId) {
  await ensureGlobalMessagesForUser(userId);
  const rows = await query(
    `SELECT COUNT(*) AS count
     FROM site_message_recipients smr
     JOIN site_messages sm ON sm.id = smr.message_id
     WHERE smr.user_id = ? AND smr.is_read = 0 AND COALESCE(sm.is_revoked, 0) = 0`,
    [Number(userId)],
  );
  return Number(rows[0]?.count || 0);
}

async function revokeSiteMessage(messageId, adminUserId = null) {
  await ensureSiteMessageSchema();
  const result = await query(
    `UPDATE site_messages
     SET is_revoked = 1, revoked_at = NOW(), revoked_by_admin_user_id = ?, updated_at = NOW()
     WHERE id = ? AND COALESCE(is_revoked, 0) = 0`,
    [adminUserId ? Number(adminUserId) : null, Number(messageId)],
  );
  if (Number(result?.affectedRows || 0) > 0) {
    await invalidateAllUnreadSiteMessageCountCacheBestEffort();
    return true;
  }
  return false;
}

async function markSiteMessageRead(userId, messageId) {
  await ensureSiteMessageSchema();
  await query(
    'UPDATE site_message_recipients SET is_read = 1, read_at = NOW() WHERE user_id = ? AND message_id = ?',
    [Number(userId), Number(messageId)],
  );
  await invalidateUnreadSiteMessageCountCache(userId);
}

async function markAllSiteMessagesRead(userId) {
  await ensureSiteMessageSchema();
  await query(
    'UPDATE site_message_recipients SET is_read = 1, read_at = NOW() WHERE user_id = ? AND is_read = 0',
    [Number(userId)],
  );
  await invalidateUnreadSiteMessageCountCache(userId);
}

async function getSiteMessageRealtimeSnapshot(userId) {
  const [count, latest] = await Promise.all([
    getUnreadSiteMessageCount(userId),
    listInboxMessagesForUser(userId, { unreadOnly: true, limit: 5 }),
  ]);
  return { unreadCount: count, latest };
}

module.exports = {
  SiteMessageValidationError,
  ensureSiteMessageSchema,
  createSiteMessage,
  listSiteMessagesForAdmin,
  ensureGlobalMessagesForUser,
  listInboxMessagesForUser,
  getUnreadSiteMessageCount,
  revokeSiteMessage,
  markSiteMessageRead,
  markAllSiteMessagesRead,
  getSiteMessageRealtimeSnapshot,
};
