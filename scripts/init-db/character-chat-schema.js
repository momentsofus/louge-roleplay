/**
 * @file scripts/init-db/character-chat-schema.js
 * @description MySQL 角色、标签、Tavern 导入、会话与消息相关表结构初始化。函数均为幂等补表/补列/补索引工具，由 scripts/init-db.js 调用。
 */

'use strict';

const { ensureChatSchema } = require('./chat-schema');

async function ensureCharacterSchema(connection, helpers) {
  const { ensureColumn, ensureIndex } = helpers;
  console.log('[init-db] 初始化 characters 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS characters (
      id                  BIGINT PRIMARY KEY AUTO_INCREMENT,
      user_id             BIGINT NOT NULL,
      name                VARCHAR(5000) NOT NULL,
      summary             VARCHAR(5000) NOT NULL,
      personality         TEXT NULL,
      first_message       TEXT NULL,
      prompt_profile_json JSON NULL,
      visibility          ENUM('public','private','unlisted') DEFAULT 'public',
      status              ENUM('draft','published','blocked') DEFAULT 'published',
      created_at          DATETIME NOT NULL,
      updated_at          DATETIME NOT NULL,
      avatar_image_path   VARCHAR(500) NULL,
      background_image_path VARCHAR(500) NULL,
      is_nsfw             TINYINT(1) NOT NULL DEFAULT 0,
      source_type         VARCHAR(40) NULL,
      source_format       VARCHAR(80) NULL,
      source_file_name    VARCHAR(255) NULL,
      source_file_hash    VARCHAR(64) NULL,
      source_card_json    JSON NULL,
      imported_world_book_json JSON NULL,
      flattened_world_book_text LONGTEXT NULL,
      import_batch_id     BIGINT NULL,
      like_count          INT NOT NULL DEFAULT 0,
      comment_count       INT NOT NULL DEFAULT 0,
      usage_count         INT NOT NULL DEFAULT 0,
      CONSTRAINT fk_characters_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn('characters', 'prompt_profile_json', 'prompt_profile_json JSON NULL');
  await connection.query('ALTER TABLE `characters` MODIFY COLUMN `name` VARCHAR(5000) NOT NULL');
  await connection.query('ALTER TABLE `characters` MODIFY COLUMN `summary` VARCHAR(5000) NOT NULL');
  await connection.query('ALTER TABLE `characters` MODIFY COLUMN `personality` TEXT NULL');
  await connection.query('ALTER TABLE `characters` MODIFY COLUMN `first_message` TEXT NULL');
  await ensureColumn('characters', 'avatar_image_path', 'avatar_image_path VARCHAR(500) NULL');
  await ensureColumn(
    'characters',
    'background_image_path',
    'background_image_path VARCHAR(500) NULL'
  );
  await ensureColumn(
    'characters',
    'visibility',
    "visibility ENUM('public','private','unlisted') DEFAULT 'public'"
  );
  await ensureColumn(
    'characters',
    'status',
    "status ENUM('draft','published','blocked') NOT NULL DEFAULT 'published'"
  );
  await ensureColumn('characters', 'is_nsfw', 'is_nsfw TINYINT(1) NOT NULL DEFAULT 0');
  await ensureColumn('characters', 'source_type', 'source_type VARCHAR(40) NULL');
  await ensureColumn('characters', 'source_format', 'source_format VARCHAR(80) NULL');
  await ensureColumn('characters', 'source_file_name', 'source_file_name VARCHAR(255) NULL');
  await ensureColumn('characters', 'source_file_hash', 'source_file_hash VARCHAR(64) NULL');
  await ensureColumn('characters', 'source_card_json', 'source_card_json JSON NULL');
  await ensureColumn(
    'characters',
    'imported_world_book_json',
    'imported_world_book_json JSON NULL'
  );
  await ensureColumn(
    'characters',
    'flattened_world_book_text',
    'flattened_world_book_text LONGTEXT NULL'
  );
  await ensureColumn('characters', 'import_batch_id', 'import_batch_id BIGINT NULL');
  await ensureColumn('characters', 'like_count', 'like_count INT NOT NULL DEFAULT 0');
  await ensureColumn('characters', 'comment_count', 'comment_count INT NOT NULL DEFAULT 0');
  await ensureColumn('characters', 'usage_count', 'usage_count INT NOT NULL DEFAULT 0');
  await ensureIndex(
    'characters',
    'idx_characters_public_nsfw',
    '(visibility, status, is_nsfw, id)'
  );
  await ensureIndex(
    'characters',
    'idx_characters_public_heat',
    '(visibility, status, is_nsfw, like_count, comment_count, usage_count, id)'
  );
  await ensureIndex('characters', 'idx_characters_user_status', '(user_id, status, id)');
  await ensureIndex('characters', 'idx_characters_source_file_hash', '(source_file_hash)');

  await connection.query(`
    ALTER TABLE \`characters\`
    MODIFY COLUMN \`visibility\`
      ENUM('public','private','unlisted')
      NOT NULL DEFAULT 'public'
  `);
  await connection.query(`
    ALTER TABLE \`characters\`
    MODIFY COLUMN \`status\`
      ENUM('draft','published','blocked')
      NOT NULL DEFAULT 'published'
  `);
  console.log('[init-db]   ~ characters.visibility/status ENUM 已确认完整');

  await connection.query(`
    CREATE TABLE IF NOT EXISTS tags (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      name VARCHAR(32) NOT NULL,
      slug VARCHAR(80) NOT NULL,
      description VARCHAR(255) NULL,
      color VARCHAR(32) NULL,
      icon VARCHAR(32) NULL,
      is_nsfw TINYINT(1) NOT NULL DEFAULT 0,
      is_enabled TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      usage_count INT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY uniq_tags_slug (slug),
      INDEX idx_tags_enabled_sort (is_enabled, sort_order, name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS character_tags (
      character_id BIGINT NOT NULL,
      tag_id BIGINT NOT NULL,
      created_at DATETIME NOT NULL,
      PRIMARY KEY (character_id, tag_id),
      INDEX idx_character_tags_tag (tag_id, character_id),
      CONSTRAINT fk_character_tags_character FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
      CONSTRAINT fk_character_tags_tag FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS import_batches (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      admin_user_id BIGINT NULL,
      total_count INT NOT NULL DEFAULT 0,
      success_count INT NOT NULL DEFAULT 0,
      failed_count INT NOT NULL DEFAULT 0,
      skipped_count INT NOT NULL DEFAULT 0,
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      options_json JSON NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      INDEX idx_import_batches_created (created_at),
      CONSTRAINT fk_import_batches_admin FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS import_items (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      batch_id BIGINT NOT NULL,
      file_name VARCHAR(255) NOT NULL,
      file_hash VARCHAR(64) NULL,
      status VARCHAR(30) NOT NULL,
      error_message TEXT NULL,
      parsed_role_name VARCHAR(100) NULL,
      created_role_id BIGINT NULL,
      raw_json JSON NULL,
      created_at DATETIME NOT NULL,
      INDEX idx_import_items_batch (batch_id, id),
      CONSTRAINT fk_import_items_batch FOREIGN KEY (batch_id) REFERENCES import_batches(id) ON DELETE CASCADE,
      CONSTRAINT fk_import_items_character FOREIGN KEY (created_role_id) REFERENCES characters(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log('[init-db] 初始化 character_likes / comments / usage 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS character_likes (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      character_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uniq_character_like_user (character_id, user_id),
      INDEX idx_character_likes_character (character_id),
      CONSTRAINT fk_character_likes_character FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
      CONSTRAINT fk_character_likes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS character_comments (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      character_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      body VARCHAR(500) NOT NULL,
      status ENUM('visible','hidden','deleted') NOT NULL DEFAULT 'visible',
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      INDEX idx_character_comments_character (character_id, status, id),
      CONSTRAINT fk_character_comments_character FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
      CONSTRAINT fk_character_comments_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS character_usage_events (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      character_id BIGINT NOT NULL,
      user_id BIGINT NOT NULL,
      created_at DATETIME NOT NULL,
      INDEX idx_character_usage_character (character_id),
      INDEX idx_character_usage_user (user_id, created_at),
      CONSTRAINT fk_character_usage_character FOREIGN KEY (character_id) REFERENCES characters(id) ON DELETE CASCADE,
      CONSTRAINT fk_character_usage_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}

module.exports = {
  ensureCharacterSchema,
  ensureChatSchema,
};
