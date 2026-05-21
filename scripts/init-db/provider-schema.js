'use strict';

async function ensureProviderSchema(connection, helpers) {
  const { ensureColumn } = helpers;
  console.log('[init-db] 初始化 llm_providers 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS llm_providers (
      id                    BIGINT PRIMARY KEY AUTO_INCREMENT,
      name                  VARCHAR(100) NOT NULL,
      provider_type         ENUM('openai_compatible') NOT NULL DEFAULT 'openai_compatible',
      base_url              VARCHAR(255) NOT NULL,
      api_key               VARCHAR(255) NOT NULL,
      api_key_masked        VARCHAR(64) NOT NULL,
      model                 VARCHAR(100) NOT NULL,
      standard_model        VARCHAR(160) NOT NULL DEFAULT '',
      jailbreak_model       VARCHAR(160) NOT NULL DEFAULT '',
      force_jailbreak_model VARCHAR(160) NOT NULL DEFAULT '',
      compression_model     VARCHAR(160) NOT NULL DEFAULT '',
      max_context_tokens    INT NOT NULL DEFAULT 81920,
      trim_context_tokens   INT NOT NULL DEFAULT 61440,
      is_active             TINYINT(1) NOT NULL DEFAULT 0,
      status                ENUM('active','disabled') NOT NULL DEFAULT 'active',
      max_concurrency       INT NOT NULL DEFAULT 5,
      timeout_ms            INT NOT NULL DEFAULT 60000,
      created_at            DATETIME NOT NULL,
      updated_at            DATETIME NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await ensureColumn(
    'llm_providers',
    'available_models_json',
    'available_models_json LONGTEXT NULL'
  );
  await ensureColumn(
    'llm_providers',
    'standard_model',
    "standard_model VARCHAR(160) NOT NULL DEFAULT ''"
  );
  await ensureColumn(
    'llm_providers',
    'jailbreak_model',
    "jailbreak_model VARCHAR(160) NOT NULL DEFAULT ''"
  );
  await ensureColumn(
    'llm_providers',
    'force_jailbreak_model',
    "force_jailbreak_model VARCHAR(160) NOT NULL DEFAULT ''"
  );
  await ensureColumn(
    'llm_providers',
    'compression_model',
    "compression_model VARCHAR(160) NOT NULL DEFAULT ''"
  );
  await ensureColumn(
    'llm_providers',
    'max_context_tokens',
    'max_context_tokens INT NOT NULL DEFAULT 81920'
  );
  await ensureColumn(
    'llm_providers',
    'trim_context_tokens',
    'trim_context_tokens INT NOT NULL DEFAULT 61440'
  );
  await ensureColumn(
    'llm_providers',
    'input_token_price',
    'input_token_price DECIMAL(12,6) NOT NULL DEFAULT 0'
  );
  await ensureColumn(
    'llm_providers',
    'output_token_price',
    'output_token_price DECIMAL(12,6) NOT NULL DEFAULT 0'
  );

  await connection.query(`
    UPDATE llm_providers
    SET
      standard_model        = COALESCE(NULLIF(standard_model, ''),        model),
      jailbreak_model       = COALESCE(NULLIF(jailbreak_model, ''),       COALESCE(NULLIF(standard_model, ''), model)),
      force_jailbreak_model = COALESCE(NULLIF(force_jailbreak_model, ''), COALESCE(NULLIF(jailbreak_model, ''), COALESCE(NULLIF(standard_model, ''), model))),
      compression_model     = COALESCE(NULLIF(compression_model, ''),     COALESCE(NULLIF(standard_model, ''), model)),
      max_context_tokens    = IFNULL(NULLIF(max_context_tokens, 0), 81920),
      trim_context_tokens   = IFNULL(NULLIF(trim_context_tokens, 0), 61440)
  `);

  console.log('[init-db] 初始化 llm_jobs 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS llm_jobs (
      id              BIGINT PRIMARY KEY AUTO_INCREMENT,
      request_id      VARCHAR(64) NOT NULL,
      user_id         BIGINT NOT NULL,
      conversation_id BIGINT NULL,
      provider_id     BIGINT NULL,
      priority        INT NOT NULL DEFAULT 0,
      status          ENUM('queued','running','success','failed') NOT NULL DEFAULT 'queued',
      prompt_kind     VARCHAR(32) NOT NULL DEFAULT 'chat',
      error_message   VARCHAR(255) NULL,
      started_at      DATETIME NULL,
      finished_at     DATETIME NULL,
      created_at      DATETIME NOT NULL,
      updated_at      DATETIME NOT NULL,
      CONSTRAINT fk_llm_jobs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_llm_jobs_status_priority (status, priority, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  console.log('[init-db] 初始化 llm_usage_logs 表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS llm_usage_logs (
      id              BIGINT PRIMARY KEY AUTO_INCREMENT,
      request_id      VARCHAR(64) NOT NULL,
      user_id         BIGINT NOT NULL,
      conversation_id BIGINT NULL,
      provider_id     BIGINT NULL,
      plan_id         BIGINT NULL,
      prompt_kind     VARCHAR(32) NOT NULL DEFAULT 'chat',
      status          ENUM('success','failed') NOT NULL DEFAULT 'success',
      model_key       VARCHAR(64) NULL,
      model_id        VARCHAR(160) NULL,
      request_multiplier DECIMAL(8,2) NOT NULL DEFAULT 1,
      token_multiplier DECIMAL(8,2) NOT NULL DEFAULT 1,
      billable_request_units INT NOT NULL DEFAULT 1,
      billable_tokens BIGINT NOT NULL DEFAULT 0,
      input_tokens    INT NOT NULL DEFAULT 0,
      output_tokens   INT NOT NULL DEFAULT 0,
      total_tokens    INT NOT NULL DEFAULT 0,
      total_cost      DECIMAL(12,6) NOT NULL DEFAULT 0,
      latency_ms      INT NOT NULL DEFAULT 0,
      error_message   VARCHAR(255) NULL,
      created_at      DATETIME NOT NULL,
      CONSTRAINT fk_llm_usage_logs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_llm_usage_logs_user_created (user_id, created_at),
      INDEX idx_llm_usage_logs_request_id (request_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await ensureColumn('llm_usage_logs', 'model_key', 'model_key VARCHAR(64) NULL');
  await ensureColumn('llm_usage_logs', 'model_id', 'model_id VARCHAR(160) NULL');
  await ensureColumn(
    'llm_usage_logs',
    'request_multiplier',
    'request_multiplier DECIMAL(8,2) NOT NULL DEFAULT 1'
  );
  await ensureColumn(
    'llm_usage_logs',
    'token_multiplier',
    'token_multiplier DECIMAL(8,2) NOT NULL DEFAULT 1'
  );
  await ensureColumn(
    'llm_usage_logs',
    'billable_request_units',
    'billable_request_units INT NOT NULL DEFAULT 1'
  );
  await ensureColumn(
    'llm_usage_logs',
    'billable_tokens',
    'billable_tokens BIGINT NOT NULL DEFAULT 0'
  );
  await connection.query(
    "UPDATE llm_usage_logs SET billable_request_units = 1 WHERE billable_request_units <= 0 AND status = 'success'"
  );
  await connection.query(
    "UPDATE llm_usage_logs SET billable_tokens = total_tokens WHERE billable_tokens = 0 AND total_tokens > 0 AND status = 'success'"
  );
}

module.exports = { ensureProviderSchema };
