'use strict';

const { query, getDbType, waitReady } = require('../../lib/db');

const VALID_REPLY_LENGTH_PREFERENCES = new Set(['low', 'medium', 'high']);
const DEFAULT_CHAT_VISIBLE_MESSAGE_COUNT = 8;
const MIN_CHAT_VISIBLE_MESSAGE_COUNT = 4;
const MAX_CHAT_VISIBLE_MESSAGE_COUNT = 80;

function normalizeChatVisibleMessageCount(value) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_CHAT_VISIBLE_MESSAGE_COUNT;
  }
  return Math.max(MIN_CHAT_VISIBLE_MESSAGE_COUNT, Math.min(MAX_CHAT_VISIBLE_MESSAGE_COUNT, parsed));
}

function normalizeReplyLengthPreference(value) {
  const normalized = String(value || '').trim();
  return VALID_REPLY_LENGTH_PREFERENCES.has(normalized) ? normalized : 'medium';
}

let userPreferenceSchemaPromise = null;

async function ensureUserPreferenceColumns() {
  if (userPreferenceSchemaPromise) {
    return userPreferenceSchemaPromise;
  }

  userPreferenceSchemaPromise = (async () => {
    await waitReady();
    if (getDbType() === 'mysql') {
      const rows = await query(
        `SELECT COLUMN_NAME AS columnName
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND COLUMN_NAME IN ('reply_length_preference', 'chat_visible_message_count', 'chat_font_id')`
      );
      const existingColumns = new Set(
        rows.map((row) => String(row.columnName || row.COLUMN_NAME || ''))
      );
      if (!existingColumns.has('reply_length_preference')) {
        await query(
          "ALTER TABLE `users` ADD COLUMN `reply_length_preference` ENUM('low','medium','high') NOT NULL DEFAULT 'medium'"
        );
      }
      if (!existingColumns.has('chat_visible_message_count')) {
        await query(
          'ALTER TABLE `users` ADD COLUMN `chat_visible_message_count` INT NOT NULL DEFAULT 8'
        );
      }
      if (!existingColumns.has('chat_font_id')) {
        await query('ALTER TABLE `users` ADD COLUMN `chat_font_id` BIGINT NULL');
      }
      return;
    }

    await query(
      "ALTER TABLE users ADD COLUMN reply_length_preference TEXT NOT NULL DEFAULT 'medium'"
    ).catch((error) => {
      if (!/duplicate column|already exists/i.test(String(error?.message || ''))) throw error;
    });
    await query(
      'ALTER TABLE users ADD COLUMN chat_visible_message_count INTEGER NOT NULL DEFAULT 8'
    ).catch((error) => {
      if (!/duplicate column|already exists/i.test(String(error?.message || ''))) throw error;
    });
    await query('ALTER TABLE users ADD COLUMN chat_font_id INTEGER NULL').catch((error) => {
      if (!/duplicate column|already exists/i.test(String(error?.message || ''))) throw error;
    });
  })().catch((error) => {
    userPreferenceSchemaPromise = null;
    throw error;
  });

  return userPreferenceSchemaPromise;
}

module.exports = {
  ensureUserPreferenceColumns,
  normalizeReplyLengthPreference,
  normalizeChatVisibleMessageCount,
  DEFAULT_CHAT_VISIBLE_MESSAGE_COUNT,
  MIN_CHAT_VISIBLE_MESSAGE_COUNT,
  MAX_CHAT_VISIBLE_MESSAGE_COUNT,
};
