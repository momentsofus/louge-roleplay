'use strict';

const { ensureProviderSchema } = require('./provider-schema');

async function ensureMessagingAndProviderSchema(connection, helpers) {
  const { ensureColumn, ensureIndex } = helpers;
  console.log('[init-db] 初始化 site_messages / recipients 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS site_messages (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      title VARCHAR(120) NOT NULL,
      body TEXT NOT NULL,
      sender_admin_user_id BIGINT NULL,
      target_mode ENUM('all','filtered','users') NOT NULL DEFAULT 'all',
      filter_role ENUM('any','user','admin') NOT NULL DEFAULT 'any',
      filter_status ENUM('any','active','blocked') NOT NULL DEFAULT 'any',
      filter_plan_code VARCHAR(50) NULL,
      is_important TINYINT(1) NOT NULL DEFAULT 0,
      recipient_count INT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      INDEX idx_site_messages_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS site_message_recipients (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      message_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      read_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      UNIQUE INDEX uniq_site_message_recipient (message_id, user_id),
      INDEX idx_site_message_recipients_user_read (user_id, is_read, created_at),
      CONSTRAINT fk_site_message_recipients_message FOREIGN KEY (message_id) REFERENCES site_messages(id) ON DELETE CASCADE,
      CONSTRAINT fk_site_message_recipients_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await ensureProviderSchema(connection, helpers);
  console.log('[init-db] 初始化 system_prompt_blocks 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS system_prompt_blocks (
      id          BIGINT PRIMARY KEY AUTO_INCREMENT,
      block_key   VARCHAR(120) NOT NULL,
      block_value LONGTEXT NULL,
      sort_order  INT NOT NULL DEFAULT 0,
      is_enabled  TINYINT(1) NOT NULL DEFAULT 1,
      created_at  DATETIME NOT NULL,
      updated_at  DATETIME NOT NULL,
      INDEX idx_system_prompt_blocks_sort (sort_order, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log('[init-db] 初始化 notifications 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      title VARCHAR(120) NOT NULL,
      body TEXT NOT NULL,
      notification_type ENUM('general','new_user','support','error','maintenance') NOT NULL DEFAULT 'general',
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
  await ensureColumn(
    'notifications',
    'display_scopes',
    "display_scopes VARCHAR(160) NOT NULL DEFAULT 'global' AFTER audience"
  );
  await connection.query(
    "UPDATE notifications SET display_scopes = 'global' WHERE display_scopes IS NULL OR display_scopes = ''"
  );
  await ensureIndex('notifications', 'idx_notifications_display_scopes', '(display_scopes)');
  await ensureIndex(
    'notifications',
    'idx_notifications_scope_window',
    '(is_active, notification_type, audience, starts_at, ends_at, priority, id)'
  );
}

module.exports = { ensureMessagingAndProviderSchema };
