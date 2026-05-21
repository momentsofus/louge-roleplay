/**
 * @file scripts/init-db/core-schema.js
 * @description MySQL 用户、套餐、Provider、通知、站内信等核心表结构初始化。新增核心业务字段时优先同步本文件。
 */

'use strict';

const { ensureEntitlementLedgerSchema } = require('./entitlement-schema');
const { ensureMessagingAndProviderSchema } = require('./messaging-provider-schema');

async function ensureUsersAndPlans(connection, helpers, backfillUserPublicIds) {
  const { ensureColumn, ensureIndex, ensureUniqueIndex } = helpers;
  console.log('[init-db] 初始化 users 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            BIGINT PRIMARY KEY AUTO_INCREMENT,
      public_id     VARCHAR(32) NULL,
      username      VARCHAR(50) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      nickname      VARCHAR(80) NULL,
      email         VARCHAR(120) NULL,
      phone         VARCHAR(30) NULL,
      country_type  ENUM('domestic','international') NOT NULL DEFAULT 'domestic',
      email_verified TINYINT(1) NOT NULL DEFAULT 0,
      phone_verified TINYINT(1) NOT NULL DEFAULT 0,
      role          ENUM('user','admin') NOT NULL DEFAULT 'user',
      status        ENUM('active','blocked') NOT NULL DEFAULT 'active',
      show_nsfw     TINYINT(1) NOT NULL DEFAULT 0,
      reply_length_preference ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
      chat_visible_message_count INT NOT NULL DEFAULT 8,
      chat_font_id  BIGINT NULL,
      created_at    DATETIME NOT NULL,
      updated_at    DATETIME NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn('users', 'public_id', 'public_id VARCHAR(32) NULL AFTER id');
  await ensureColumn('users', 'email', 'email VARCHAR(120) NULL');
  await ensureColumn('users', 'phone', 'phone VARCHAR(30) NULL');
  await ensureColumn(
    'users',
    'country_type',
    "country_type ENUM('domestic','international') NOT NULL DEFAULT 'domestic'"
  );
  await ensureColumn('users', 'email_verified', 'email_verified TINYINT(1) NOT NULL DEFAULT 0');
  await ensureColumn('users', 'phone_verified', 'phone_verified TINYINT(1) NOT NULL DEFAULT 0');
  await ensureColumn('users', 'role', "role ENUM('user','admin') NOT NULL DEFAULT 'user'");
  await ensureColumn(
    'users',
    'status',
    "status ENUM('active','blocked') NOT NULL DEFAULT 'active'"
  );
  await ensureColumn('users', 'show_nsfw', 'show_nsfw TINYINT(1) NOT NULL DEFAULT 0');
  await ensureColumn(
    'users',
    'reply_length_preference',
    "reply_length_preference ENUM('low','medium','high') NOT NULL DEFAULT 'medium'"
  );
  await ensureColumn(
    'users',
    'chat_visible_message_count',
    'chat_visible_message_count INT NOT NULL DEFAULT 8'
  );
  await ensureColumn('users', 'chat_font_id', 'chat_font_id BIGINT NULL');
  await ensureIndex('users', 'idx_users_chat_font', '(chat_font_id)');
  await ensureUniqueIndex('users', 'uniq_users_email', 'email');
  await ensureUniqueIndex('users', 'uniq_users_phone', 'phone');
  await backfillUserPublicIds(connection);
  await ensureUniqueIndex('users', 'uniq_users_public_id', 'public_id');

  console.log('[init-db] 初始化 plans 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS plans (
      id               BIGINT PRIMARY KEY AUTO_INCREMENT,
      code             VARCHAR(50) NOT NULL UNIQUE,
      name             VARCHAR(100) NOT NULL,
      description      VARCHAR(255) NULL,
      billing_mode     ENUM('per_request','per_token','hybrid') NOT NULL DEFAULT 'per_request',
      request_quota    INT NOT NULL DEFAULT 0,
      token_quota      BIGINT NOT NULL DEFAULT 0,
      priority_weight  INT NOT NULL DEFAULT 0,
      concurrency_limit INT NOT NULL DEFAULT 1,
      max_output_tokens INT NOT NULL DEFAULT 2048,
      plan_models_json LONGTEXT NULL,
      status           ENUM('active','archived') NOT NULL DEFAULT 'active',
      is_default       TINYINT(1) NOT NULL DEFAULT 0,
      sort_order       INT NOT NULL DEFAULT 0,
      created_at       DATETIME NOT NULL,
      updated_at       DATETIME NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn(
    'plans',
    'quota_period',
    "quota_period ENUM('daily','monthly','lifetime') NOT NULL DEFAULT 'monthly'"
  );
  await ensureColumn(
    'plans',
    'plan_type',
    "plan_type ENUM('base','addon','trial','grant','system') NOT NULL DEFAULT 'base'"
  );
  await ensureColumn(
    'plans',
    'stacking_policy',
    "stacking_policy ENUM('replace','additive','override','isolated') NOT NULL DEFAULT 'replace'"
  );
  await ensureColumn('plans', 'duration_days', 'duration_days INT NULL');
  await ensureColumn('plans', 'is_stackable', 'is_stackable TINYINT(1) NOT NULL DEFAULT 0');
  await ensureColumn('plans', 'is_purchaseable', 'is_purchaseable TINYINT(1) NOT NULL DEFAULT 0');
  await ensureColumn('plans', 'is_customizable', 'is_customizable TINYINT(1) NOT NULL DEFAULT 0');
  await ensureColumn('plans', 'plan_models_json', 'plan_models_json LONGTEXT NULL');
  await connection.query(`
    ALTER TABLE \`plans\`
    MODIFY COLUMN \`billing_mode\` ENUM('per_request','per_token','hybrid') NOT NULL DEFAULT 'per_request'
  `);

  console.log('[init-db] 初始化 preset_models 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS preset_models (
      id            BIGINT PRIMARY KEY AUTO_INCREMENT,
      provider_id   BIGINT NOT NULL,
      model_key     VARCHAR(80) NOT NULL,
      model_id      VARCHAR(200) NOT NULL,
      name          VARCHAR(120) NOT NULL,
      description   VARCHAR(1000) NULL,
      status        ENUM('active','disabled') NOT NULL DEFAULT 'active',
      sort_order    INT NOT NULL DEFAULT 0,
      metadata_json LONGTEXT NULL,
      created_at    DATETIME NOT NULL,
      updated_at    DATETIME NOT NULL,
      UNIQUE INDEX uniq_preset_models_provider_model (provider_id, model_id),
      INDEX idx_preset_models_status (status, sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn('preset_models', 'model_key', "model_key VARCHAR(80) NOT NULL DEFAULT ''");
  await ensureColumn('preset_models', 'description', 'description VARCHAR(1000) NULL');
  await ensureColumn(
    'preset_models',
    'status',
    "status ENUM('active','disabled') NOT NULL DEFAULT 'active'"
  );
  await ensureColumn('preset_models', 'sort_order', 'sort_order INT NOT NULL DEFAULT 0');
  await ensureColumn('preset_models', 'metadata_json', 'metadata_json LONGTEXT NULL');
  await ensureUniqueIndex(
    'preset_models',
    'uniq_preset_models_provider_model',
    'provider_id, model_id'
  );
  await ensureIndex('preset_models', 'idx_preset_models_status', '(status, sort_order)');

  console.log('[init-db] 初始化 fonts 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS fonts (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      code VARCHAR(80) NOT NULL,
      name VARCHAR(80) NOT NULL,
      css_stack VARCHAR(500) NOT NULL,
      stylesheet_url VARCHAR(1000) NULL,
      preview_text VARCHAR(200) NULL,
      status ENUM('active','disabled') NOT NULL DEFAULT 'active',
      sort_order INT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY uniq_fonts_code (code),
      INDEX idx_fonts_status_sort (status, sort_order, name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  console.log('[init-db] 初始化 user_subscriptions 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS user_subscriptions (
      id         BIGINT PRIMARY KEY AUTO_INCREMENT,
      user_id    BIGINT NOT NULL,
      plan_id    BIGINT NOT NULL,
      status     ENUM('active','expired','cancelled') NOT NULL DEFAULT 'active',
      started_at DATETIME NOT NULL,
      ended_at   DATETIME NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      CONSTRAINT fk_user_subscriptions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_user_subscriptions_plan FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE RESTRICT,
      INDEX idx_user_subscriptions_user_status (user_id, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn('user_subscriptions', 'ended_at', 'ended_at DATETIME NULL');
  await ensureEntitlementLedgerSchema(connection, helpers);
}

module.exports = {
  ensureUsersAndPlans,
  ensureMessagingAndProviderSchema,
};
