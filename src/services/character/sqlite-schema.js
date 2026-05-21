'use strict';

const { query } = require('../../lib/db');

async function ensureSqliteCharacterSchema() {
  const sqliteColumns = [
    ['avatar_image_path', 'TEXT NULL'],
    ['background_image_path', 'TEXT NULL'],
    ['is_nsfw', 'INTEGER NOT NULL DEFAULT 0'],
    ['source_type', 'TEXT NULL'],
    ['source_format', 'TEXT NULL'],
    ['source_file_name', 'TEXT NULL'],
    ['source_file_hash', 'TEXT NULL'],
    ['source_card_json', 'TEXT NULL'],
    ['imported_world_book_json', 'TEXT NULL'],
    ['flattened_world_book_text', 'TEXT NULL'],
    ['import_batch_id', 'INTEGER NULL'],
    ['like_count', 'INTEGER NOT NULL DEFAULT 0'],
    ['comment_count', 'INTEGER NOT NULL DEFAULT 0'],
    ['usage_count', 'INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [column, definition] of sqliteColumns) {
    // eslint-disable-next-line no-await-in-loop
    await query(`ALTER TABLE characters ADD COLUMN ${column} ${definition}`).catch((error) => {
      if (!/duplicate column|already exists/i.test(String(error?.message || ''))) throw error;
    });
  }
  await query('ALTER TABLE users ADD COLUMN show_nsfw INTEGER NOT NULL DEFAULT 0').catch(
    (error) => {
      if (!/duplicate column|already exists/i.test(String(error?.message || ''))) throw error;
    }
  );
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
  await query(`CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    description TEXT NULL,
    color TEXT NULL,
    icon TEXT NULL,
    is_nsfw INTEGER NOT NULL DEFAULT 0,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    usage_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await query(
    'CREATE INDEX IF NOT EXISTS idx_characters_public_nsfw ON characters (visibility, status, is_nsfw, id)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_characters_public_heat ON characters (visibility, status, is_nsfw, like_count, comment_count, usage_count, id)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_characters_user_status ON characters (user_id, status, id)'
  );
  await query(
    'CREATE INDEX IF NOT EXISTS idx_characters_source_file_hash ON characters (source_file_hash)'
  );
  await query('CREATE UNIQUE INDEX IF NOT EXISTS uniq_tags_slug ON tags (slug)');
  await query(`CREATE TABLE IF NOT EXISTS character_tags (
    character_id INTEGER NOT NULL,
    tag_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (character_id, tag_id)
  )`);
  await query(
    'CREATE INDEX IF NOT EXISTS idx_character_tags_tag ON character_tags (tag_id, character_id)'
  );
  await query(`CREATE TABLE IF NOT EXISTS import_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_user_id INTEGER NULL,
    total_count INTEGER NOT NULL DEFAULT 0,
    success_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    options_json TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await query(`CREATE TABLE IF NOT EXISTS import_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id INTEGER NOT NULL,
    file_name TEXT NOT NULL,
    file_hash TEXT NULL,
    status TEXT NOT NULL,
    error_message TEXT NULL,
    parsed_role_name TEXT NULL,
    created_role_id INTEGER NULL,
    raw_json TEXT NULL,
    created_at TEXT NOT NULL
  )`);
}

module.exports = { ensureSqliteCharacterSchema };
