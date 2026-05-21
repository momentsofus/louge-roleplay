'use strict';

const { query, getDbType, waitReady } = require('../../lib/db');
const { isDuplicateColumnError, isDuplicateIndexError } = require('./utils');

async function ensureSupportTicketSchema() {
  await waitReady();

  if (getDbType() === 'mysql') {
    await query(`
      CREATE TABLE IF NOT EXISTS support_tickets (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        ticket_code VARCHAR(32) NOT NULL,
        user_id BIGINT NOT NULL,
        title VARCHAR(160) NOT NULL,
        category ENUM('bug','account','billing','model','content','suggestion','other') NOT NULL DEFAULT 'other',
        priority ENUM('low','normal','high','urgent') NOT NULL DEFAULT 'normal',
        status ENUM('open','pending_admin','pending_user','resolved','closed') NOT NULL DEFAULT 'open',
        contact_method VARCHAR(160) NULL,
        related_url VARCHAR(600) NULL,
        request_id VARCHAR(120) NULL,
        bug_id VARCHAR(48) NULL,
        bug_occurred_at DATETIME NULL,
        environment TEXT NULL,
        assigned_admin_user_id BIGINT NULL,
        last_message_at DATETIME NOT NULL,
        last_user_message_at DATETIME NULL,
        last_admin_message_at DATETIME NULL,
        unread_for_user INT NOT NULL DEFAULT 0,
        unread_for_admin INT NOT NULL DEFAULT 0,
        reply_count INT NOT NULL DEFAULT 0,
        satisfaction_rating TINYINT NULL,
        satisfaction_comment VARCHAR(500) NULL,
        resolved_at DATETIME NULL,
        closed_at DATETIME NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        UNIQUE INDEX uniq_support_tickets_code (ticket_code),
        INDEX idx_support_tickets_user_status (user_id, status, updated_at),
        INDEX idx_support_tickets_admin_queue (status, priority, last_message_at),
        INDEX idx_support_tickets_assignee (assigned_admin_user_id, status),
        INDEX idx_support_tickets_bug_id (bug_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    await query(`
      CREATE TABLE IF NOT EXISTS support_ticket_messages (
        id BIGINT PRIMARY KEY AUTO_INCREMENT,
        ticket_id BIGINT NOT NULL,
        sender_user_id BIGINT NULL,
        message_type ENUM('user_message','admin_reply','internal_note','system_event') NOT NULL DEFAULT 'user_message',
        body TEXT NOT NULL,
        metadata_json JSON NULL,
        created_at DATETIME NOT NULL,
        INDEX idx_support_ticket_messages_ticket (ticket_id, created_at),
        CONSTRAINT fk_support_ticket_messages_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    await query(
      'CREATE INDEX idx_support_tickets_user_status ON support_tickets (user_id, status, updated_at)'
    ).catch((error) => {
      if (!isDuplicateIndexError(error)) throw error;
    });
    await query(
      'CREATE INDEX idx_support_tickets_admin_queue ON support_tickets (status, priority, last_message_at)'
    ).catch((error) => {
      if (!isDuplicateIndexError(error)) throw error;
    });
    await query(
      'ALTER TABLE support_tickets ADD COLUMN bug_id VARCHAR(48) NULL AFTER request_id'
    ).catch((error) => {
      if (!isDuplicateColumnError(error)) throw error;
    });
    await query(
      'ALTER TABLE support_tickets ADD COLUMN bug_occurred_at DATETIME NULL AFTER bug_id'
    ).catch((error) => {
      if (!isDuplicateColumnError(error)) throw error;
    });
    await query('CREATE INDEX idx_support_tickets_bug_id ON support_tickets (bug_id)').catch(
      (error) => {
        if (!isDuplicateIndexError(error)) throw error;
      }
    );
    return;
  }

  await query(`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other',
      priority TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'open',
      contact_method TEXT NULL,
      related_url TEXT NULL,
      request_id TEXT NULL,
      bug_id TEXT NULL,
      bug_occurred_at TEXT NULL,
      environment TEXT NULL,
      assigned_admin_user_id INTEGER NULL,
      last_message_at TEXT NOT NULL,
      last_user_message_at TEXT NULL,
      last_admin_message_at TEXT NULL,
      unread_for_user INTEGER NOT NULL DEFAULT 0,
      unread_for_admin INTEGER NOT NULL DEFAULT 0,
      reply_count INTEGER NOT NULL DEFAULT 0,
      satisfaction_rating INTEGER NULL,
      satisfaction_comment TEXT NULL,
      resolved_at TEXT NULL,
      closed_at TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS support_ticket_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL,
      sender_user_id INTEGER NULL,
      message_type TEXT NOT NULL DEFAULT 'user_message',
      body TEXT NOT NULL,
      metadata_json TEXT NULL,
      created_at TEXT NOT NULL
    )
  `);
  const ticketColumns = [
    ['contact_method', 'contact_method TEXT NULL'],
    ['related_url', 'related_url TEXT NULL'],
    ['request_id', 'request_id TEXT NULL'],
    ['bug_id', 'bug_id TEXT NULL'],
    ['bug_occurred_at', 'bug_occurred_at TEXT NULL'],
    ['environment', 'environment TEXT NULL'],
    ['assigned_admin_user_id', 'assigned_admin_user_id INTEGER NULL'],
    ['last_message_at', 'last_message_at TEXT NULL'],
    ['last_user_message_at', 'last_user_message_at TEXT NULL'],
    ['last_admin_message_at', 'last_admin_message_at TEXT NULL'],
    ['unread_for_user', 'unread_for_user INTEGER NOT NULL DEFAULT 0'],
    ['unread_for_admin', 'unread_for_admin INTEGER NOT NULL DEFAULT 0'],
    ['reply_count', 'reply_count INTEGER NOT NULL DEFAULT 0'],
    ['satisfaction_rating', 'satisfaction_rating INTEGER NULL'],
    ['satisfaction_comment', 'satisfaction_comment TEXT NULL'],
    ['resolved_at', 'resolved_at TEXT NULL'],
    ['closed_at', 'closed_at TEXT NULL'],
  ];
  for (const [, definition] of ticketColumns) {
    await query(`ALTER TABLE support_tickets ADD COLUMN ${definition}`).catch((error) => {
      if (!isDuplicateColumnError(error)) throw error;
    });
  }
  await query(
    'CREATE UNIQUE INDEX IF NOT EXISTS uniq_support_tickets_code ON support_tickets (ticket_code)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_support_tickets_user_status ON support_tickets (user_id, status, updated_at)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_support_tickets_admin_queue ON support_tickets (status, priority, last_message_at)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_support_tickets_assignee ON support_tickets (assigned_admin_user_id, status)'
  );
  await query('CREATE INDEX IF NOT EXISTS idx_support_tickets_bug_id ON support_tickets (bug_id)');
  await query(
    'CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket ON support_ticket_messages (ticket_id, created_at)'
  );
}

module.exports = { ensureSupportTicketSchema };
