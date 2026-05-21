'use strict';

async function ensureEntitlementLedgerSchema(connection, helpers = {}) {
  const { ensureIndex } = helpers;
  console.log('[init-db] 初始化权益账本表...');
  await connection.query(`
    CREATE TABLE IF NOT EXISTS user_plan_instances (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      user_id BIGINT NOT NULL,
      plan_id BIGINT NULL,
      instance_type ENUM('base','addon','trial','grant','custom') NOT NULL DEFAULT 'addon',
      status ENUM('active','expired','cancelled','suspended') NOT NULL DEFAULT 'active',
      starts_at DATETIME NULL,
      ends_at DATETIME NULL,
      auto_renew TINYINT(1) NOT NULL DEFAULT 0,
      renewal_anchor_at DATETIME NULL,
      source_type VARCHAR(40) NULL,
      source_id VARCHAR(120) NULL,
      title VARCHAR(120) NULL,
      note VARCHAR(1000) NULL,
      metadata_json LONGTEXT NULL,
      created_by_admin_id BIGINT NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      CONSTRAINT fk_user_plan_instances_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_user_plan_instances_plan FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE SET NULL,
      INDEX idx_user_plan_instances_user_status (user_id, status, starts_at, ends_at),
      INDEX idx_user_plan_instances_plan (plan_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS entitlement_accounts (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      user_id BIGINT NOT NULL,
      plan_instance_id BIGINT NULL,
      account_type ENUM('request','token','model_access','concurrency','priority') NOT NULL,
      scope_key VARCHAR(120) NOT NULL DEFAULT 'global',
      quota_period ENUM('lifetime','daily','monthly','window') NOT NULL DEFAULT 'lifetime',
      total_amount DECIMAL(18,2) NOT NULL DEFAULT 0,
      used_amount DECIMAL(18,2) NOT NULL DEFAULT 0,
      remaining_amount DECIMAL(18,2) NOT NULL DEFAULT 0,
      reset_policy ENUM('none','daily','monthly','instance_window') NOT NULL DEFAULT 'none',
      starts_at DATETIME NULL,
      ends_at DATETIME NULL,
      status ENUM('active','expired','depleted','cancelled') NOT NULL DEFAULT 'active',
      priority INT NOT NULL DEFAULT 0,
      metadata_json LONGTEXT NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      CONSTRAINT fk_entitlement_accounts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_entitlement_accounts_instance FOREIGN KEY (plan_instance_id) REFERENCES user_plan_instances(id) ON DELETE CASCADE,
      INDEX idx_entitlement_accounts_user_type (user_id, account_type, status, starts_at, ends_at),
      INDEX idx_entitlement_accounts_instance (plan_instance_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS entitlement_ledger (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      user_id BIGINT NOT NULL,
      account_id BIGINT NULL,
      plan_instance_id BIGINT NULL,
      event_type ENUM('grant','consume','refund','expire','adjust','reset','revoke') NOT NULL,
      delta_amount DECIMAL(18,2) NOT NULL DEFAULT 0,
      balance_after DECIMAL(18,2) NOT NULL DEFAULT 0,
      request_id VARCHAR(64) NULL,
      conversation_id BIGINT NULL,
      usage_log_id BIGINT NULL,
      source_type VARCHAR(40) NULL,
      source_id VARCHAR(120) NULL,
      operator_admin_id BIGINT NULL,
      note VARCHAR(1000) NULL,
      metadata_json LONGTEXT NULL,
      created_at DATETIME NOT NULL,
      CONSTRAINT fk_entitlement_ledger_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_entitlement_ledger_account FOREIGN KEY (account_id) REFERENCES entitlement_accounts(id) ON DELETE SET NULL,
      CONSTRAINT fk_entitlement_ledger_instance FOREIGN KEY (plan_instance_id) REFERENCES user_plan_instances(id) ON DELETE SET NULL,
      INDEX idx_entitlement_ledger_user_created (user_id, created_at),
      INDEX idx_entitlement_ledger_request (request_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await connection.query(`
    CREATE TABLE IF NOT EXISTS llm_usage_entitlement_consumptions (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      usage_log_id BIGINT NOT NULL,
      account_id BIGINT NOT NULL,
      ledger_id BIGINT NOT NULL,
      consume_type ENUM('request','token') NOT NULL,
      amount DECIMAL(18,2) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL,
      CONSTRAINT fk_usage_entitlement_usage FOREIGN KEY (usage_log_id) REFERENCES llm_usage_logs(id) ON DELETE CASCADE,
      CONSTRAINT fk_usage_entitlement_account FOREIGN KEY (account_id) REFERENCES entitlement_accounts(id) ON DELETE CASCADE,
      CONSTRAINT fk_usage_entitlement_ledger FOREIGN KEY (ledger_id) REFERENCES entitlement_ledger(id) ON DELETE CASCADE,
      INDEX idx_usage_entitlement_usage (usage_log_id),
      INDEX idx_usage_entitlement_account (account_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  if (ensureIndex) {
    await ensureIndex(
      'user_plan_instances',
      'idx_user_plan_instances_user_status',
      '(user_id, status, starts_at, ends_at)'
    );
    await ensureIndex(
      'entitlement_accounts',
      'idx_entitlement_accounts_user_type',
      '(user_id, account_type, status, starts_at, ends_at)'
    );
  }
  await migrateLegacySubscriptionsToEntitlements(connection);
}

async function migrateLegacySubscriptionsToEntitlements(connection) {
  const [subscriptions] = await connection.query(`
    SELECT us.*, p.name AS plan_name, p.request_quota, p.token_quota, p.quota_period
    FROM user_subscriptions us
    JOIN plans p ON p.id = us.plan_id
    WHERE NOT EXISTS (SELECT 1 FROM user_plan_instances upi WHERE upi.user_id = us.user_id AND upi.source_type = 'legacy_subscription' COLLATE utf8mb4_unicode_ci AND upi.source_id = CAST(us.id AS CHAR) COLLATE utf8mb4_unicode_ci)
  `);
  for (const sub of subscriptions) {
    const [instanceResult] = await connection.execute(
      `INSERT INTO user_plan_instances (
         user_id, plan_id, instance_type, status, starts_at, ends_at, source_type, source_id, title, metadata_json, created_at, updated_at
       ) VALUES (?, ?, 'base', ?, ?, ?, 'legacy_subscription', ?, ?, ?, NOW(), NOW())`,
      [
        sub.user_id,
        sub.plan_id,
        sub.status,
        sub.started_at,
        sub.ended_at,
        String(sub.id),
        sub.plan_name,
        JSON.stringify({ legacySubscriptionId: sub.id }),
      ]
    );
    const instanceId = instanceResult.insertId;
    const createAccount = async (type, amount) => {
      if (Number(amount || 0) <= 0) return;
      const [accountResult] = await connection.execute(
        `INSERT INTO entitlement_accounts (
           user_id, plan_instance_id, account_type, scope_key, quota_period, total_amount, used_amount, remaining_amount,
           reset_policy, starts_at, ends_at, status, priority, metadata_json, created_at, updated_at
         ) VALUES (?, ?, ?, 'global', ?, ?, 0, ?, ?, ?, ?, ?, 0, ?, NOW(), NOW())`,
        [
          sub.user_id,
          instanceId,
          type,
          sub.quota_period || 'monthly',
          amount,
          amount,
          sub.quota_period === 'lifetime' ? 'none' : sub.quota_period || 'monthly',
          sub.started_at,
          sub.ended_at,
          sub.status === 'active' ? 'active' : 'expired',
          JSON.stringify({ legacySubscriptionId: sub.id }),
        ]
      );
      await connection.execute(
        `INSERT INTO entitlement_ledger (user_id, account_id, plan_instance_id, event_type, delta_amount, balance_after, source_type, source_id, metadata_json, created_at)
         VALUES (?, ?, ?, 'grant', ?, ?, 'legacy_subscription', ?, ?, NOW())`,
        [
          sub.user_id,
          accountResult.insertId,
          instanceId,
          amount,
          amount,
          String(sub.id),
          JSON.stringify({ legacySubscriptionId: sub.id }),
        ]
      );
    };
    await createAccount('request', sub.request_quota);
    await createAccount('token', sub.token_quota);
  }
}

module.exports = { ensureEntitlementLedgerSchema, migrateLegacySubscriptionsToEntitlements };
