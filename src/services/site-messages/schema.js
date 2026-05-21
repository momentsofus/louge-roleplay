'use strict';

const { query, getDbType, waitReady } = require('../../lib/db');
const { isDuplicateColumnError, isDuplicateIndexError } = require('./utils');

async function ensureSiteMessageSchema() {
  await waitReady();

  if (getDbType() === 'mysql') {
    await query(`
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
        is_revoked TINYINT(1) NOT NULL DEFAULT 0,
        revoked_at DATETIME NULL,
        revoked_by_admin_user_id BIGINT NULL,
        recipient_count INT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        INDEX idx_site_messages_created (created_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    await query(`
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    // Historical self-healing for partially-created tables.
    await query(
      'ALTER TABLE site_messages ADD COLUMN is_important TINYINT(1) NOT NULL DEFAULT 0'
    ).catch((error) => {
      if (!isDuplicateColumnError(error)) throw error;
    });
    await query(
      'ALTER TABLE site_messages ADD COLUMN is_revoked TINYINT(1) NOT NULL DEFAULT 0'
    ).catch((error) => {
      if (!isDuplicateColumnError(error)) throw error;
    });
    await query('ALTER TABLE site_messages ADD COLUMN revoked_at DATETIME NULL').catch((error) => {
      if (!isDuplicateColumnError(error)) throw error;
    });
    await query('ALTER TABLE site_messages ADD COLUMN revoked_by_admin_user_id BIGINT NULL').catch(
      (error) => {
        if (!isDuplicateColumnError(error)) throw error;
      }
    );
    await query('CREATE INDEX idx_site_messages_created ON site_messages (created_at)').catch(
      (error) => {
        if (!isDuplicateIndexError(error)) throw error;
      }
    );
    return;
  }

  await query(`
    CREATE TABLE IF NOT EXISTS site_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      sender_admin_user_id INTEGER NULL,
      target_mode TEXT NOT NULL DEFAULT 'all',
      filter_role TEXT NOT NULL DEFAULT 'any',
      filter_status TEXT NOT NULL DEFAULT 'any',
      filter_plan_code TEXT NULL,
      is_important INTEGER NOT NULL DEFAULT 0,
      is_revoked INTEGER NOT NULL DEFAULT 0,
      revoked_at TEXT NULL,
      revoked_by_admin_user_id INTEGER NULL,
      recipient_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS site_message_recipients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      read_at TEXT NULL,
      created_at TEXT NOT NULL
    )
  `);
  await query(
    'CREATE UNIQUE INDEX IF NOT EXISTS uniq_site_message_recipient ON site_message_recipients (message_id, user_id)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_site_message_recipients_user_read ON site_message_recipients (user_id, is_read, created_at)'
  );
  await query('CREATE INDEX IF NOT EXISTS idx_site_messages_created ON site_messages (created_at)');
  await query('ALTER TABLE site_messages ADD COLUMN is_important INTEGER NOT NULL DEFAULT 0').catch(
    (error) => {
      if (!isDuplicateColumnError(error)) throw error;
    }
  );
  await query('ALTER TABLE site_messages ADD COLUMN is_revoked INTEGER NOT NULL DEFAULT 0').catch(
    (error) => {
      if (!isDuplicateColumnError(error)) throw error;
    }
  );
  await query('ALTER TABLE site_messages ADD COLUMN revoked_at TEXT NULL').catch((error) => {
    if (!isDuplicateColumnError(error)) throw error;
  });
  await query('ALTER TABLE site_messages ADD COLUMN revoked_by_admin_user_id INTEGER NULL').catch(
    (error) => {
      if (!isDuplicateColumnError(error)) throw error;
    }
  );
}

module.exports = { ensureSiteMessageSchema };
