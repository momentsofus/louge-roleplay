/**
 * @file src/lib/sqlite-schema/support-tickets.js
 * @description 帮助与反馈工单表结构。
 */

'use strict';

function ensureSqliteSupportTicketSchema(db) {
  db.exec(`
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
  db.exec(`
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
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS uniq_support_tickets_code ON support_tickets (ticket_code)'
  );
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_support_tickets_user_status ON support_tickets (user_id, status, updated_at)'
  );
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_support_tickets_admin_queue ON support_tickets (status, priority, last_message_at)'
  );
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_support_tickets_assignee ON support_tickets (assigned_admin_user_id, status)'
  );
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket ON support_ticket_messages (ticket_id, created_at)'
  );
}

module.exports = { ensureSqliteSupportTicketSchema };
