'use strict';

const { query, getDbType, waitReady } = require('../../lib/db');
const { DEFAULT_SUPPORT_QR_URL, isDuplicateColumnError } = require('./utils');

async function ensureNotificationSchema() {
  await waitReady();
  if (getDbType() === 'mysql') {
    await query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        title VARCHAR(120) NOT NULL,
        body TEXT NOT NULL,
        notification_type ENUM('general','new_user','support','error','bug_support','maintenance') NOT NULL DEFAULT 'general',
        audience ENUM('all','guest','user','admin') NOT NULL DEFAULT 'all',
        display_scopes VARCHAR(160) NOT NULL DEFAULT 'global',
        display_position ENUM('modal','toast','banner') NOT NULL DEFAULT 'modal',
        display_duration_ms INT NOT NULL DEFAULT 0,
        force_display TINYINT(1) NOT NULL DEFAULT 0,
        show_once TINYINT(1) NOT NULL DEFAULT 0,
        new_user_only TINYINT(1) NOT NULL DEFAULT 0,
        support_qr_url VARCHAR(500) NULL,
        action_label VARCHAR(80) NULL,
        action_url VARCHAR(500) NULL,
        starts_at DATETIME NULL,
        ends_at DATETIME NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        priority INT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        INDEX idx_notifications_active_window (is_active, starts_at, ends_at),
        INDEX idx_notifications_scope_window (is_active, notification_type, audience, starts_at, ends_at, priority, id),
        INDEX idx_notifications_audience (audience, notification_type)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    await query(
      "ALTER TABLE notifications MODIFY COLUMN notification_type ENUM('general','new_user','support','error','bug_support','maintenance') NOT NULL DEFAULT 'general'"
    ).catch((error) => {
      if (!/Data truncated|check constraint|syntax/i.test(String(error?.message || '')))
        throw error;
    });
    await query(
      "ALTER TABLE notifications ADD COLUMN display_scopes VARCHAR(160) NOT NULL DEFAULT 'global' AFTER audience"
    ).catch((error) => {
      if (!isDuplicateColumnError(error)) throw error;
    });
    await query(
      "UPDATE notifications SET display_scopes = 'global' WHERE display_scopes IS NULL OR display_scopes = ''"
    );
    await query(
      'CREATE INDEX idx_notifications_display_scopes ON notifications (display_scopes)'
    ).catch((error) => {
      if (!/duplicate key|already exists/i.test(String(error?.message || ''))) throw error;
    });
    await query(
      'CREATE INDEX idx_notifications_scope_window ON notifications (is_active, notification_type, audience, starts_at, ends_at, priority, id)'
    ).catch((error) => {
      if (!/duplicate key|already exists/i.test(String(error?.message || ''))) throw error;
    });
    return;
  }

  await query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      notification_type TEXT NOT NULL DEFAULT 'general',
      audience TEXT NOT NULL DEFAULT 'all',
      display_scopes TEXT NOT NULL DEFAULT 'global',
      display_position TEXT NOT NULL DEFAULT 'modal',
      display_duration_ms INTEGER NOT NULL DEFAULT 0,
      force_display INTEGER NOT NULL DEFAULT 0,
      show_once INTEGER NOT NULL DEFAULT 0,
      new_user_only INTEGER NOT NULL DEFAULT 0,
      support_qr_url TEXT NULL,
      action_label TEXT NULL,
      action_url TEXT NULL,
      starts_at TEXT NULL,
      ends_at TEXT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  await query(
    'CREATE INDEX IF NOT EXISTS idx_notifications_active_window ON notifications (is_active, starts_at, ends_at)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_notifications_audience ON notifications (audience, notification_type)'
  );
  await query(
    "ALTER TABLE notifications ADD COLUMN display_scopes TEXT NOT NULL DEFAULT 'global'"
  ).catch((error) => {
    if (!isDuplicateColumnError(error)) throw error;
  });
  await query(
    "UPDATE notifications SET display_scopes = 'global' WHERE display_scopes IS NULL OR display_scopes = ''"
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_notifications_display_scopes ON notifications (display_scopes)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_notifications_scope_window ON notifications (is_active, notification_type, audience, starts_at, ends_at, priority, id)'
  );
}

async function seedSupportNotificationIfEmpty() {
  await ensureNotificationSchema();
  const rows = await query('SELECT COUNT(*) AS count FROM notifications');
  if (Number(rows?.[0]?.count || 0) > 0) return;

  await query(
    `INSERT INTO notifications (
      title, body, notification_type, audience, display_scopes, display_position, display_duration_ms,
      force_display, show_once, new_user_only, support_qr_url, action_label, action_url,
      starts_at, ends_at, is_active, priority, created_at, updated_at
    ) VALUES (?, ?, 'support', 'all', 'global', 'modal', 0, 0, 0, 0, ?, ?, ?, NULL, NULL, 1, 10, NOW(), NOW())`,
    [
      '需要客服协助？',
      '如果遇到报错、额度异常或页面状态不对，可以打开客服入口，使用微信扫码联系工作人员。',
      DEFAULT_SUPPORT_QR_URL,
      '联系客服',
      DEFAULT_SUPPORT_QR_URL,
    ]
  );
}

module.exports = { ensureNotificationSchema, seedSupportNotificationIfEmpty };
