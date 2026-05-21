/**
 * @file src/lib/sqlite-schema/entitlements.js
 * @description SQLite schema for long-term entitlement ledger tables.
 */

'use strict';

function ensureSqliteEntitlementSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_plan_instances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan_id INTEGER NULL,
      instance_type TEXT NOT NULL DEFAULT 'addon',
      status TEXT NOT NULL DEFAULT 'active',
      starts_at TEXT NULL,
      ends_at TEXT NULL,
      auto_renew INTEGER NOT NULL DEFAULT 0,
      renewal_anchor_at TEXT NULL,
      source_type TEXT NULL,
      source_id TEXT NULL,
      title TEXT NULL,
      note TEXT NULL,
      metadata_json TEXT NULL,
      created_by_admin_id INTEGER NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_user_plan_instances_user_status ON user_plan_instances (user_id, status, starts_at, ends_at)'
  );
  db.exec(`
    CREATE TABLE IF NOT EXISTS entitlement_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan_instance_id INTEGER NULL,
      account_type TEXT NOT NULL,
      scope_key TEXT NOT NULL DEFAULT 'global',
      quota_period TEXT NOT NULL DEFAULT 'lifetime',
      total_amount REAL NOT NULL DEFAULT 0,
      used_amount REAL NOT NULL DEFAULT 0,
      remaining_amount REAL NOT NULL DEFAULT 0,
      reset_policy TEXT NOT NULL DEFAULT 'none',
      starts_at TEXT NULL,
      ends_at TEXT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      priority INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_entitlement_accounts_user_type ON entitlement_accounts (user_id, account_type, status, starts_at, ends_at)'
  );
  db.exec(`
    CREATE TABLE IF NOT EXISTS entitlement_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      account_id INTEGER NULL,
      plan_instance_id INTEGER NULL,
      event_type TEXT NOT NULL,
      delta_amount REAL NOT NULL DEFAULT 0,
      balance_after REAL NOT NULL DEFAULT 0,
      request_id TEXT NULL,
      conversation_id INTEGER NULL,
      usage_log_id INTEGER NULL,
      source_type TEXT NULL,
      source_id TEXT NULL,
      operator_admin_id INTEGER NULL,
      note TEXT NULL,
      metadata_json TEXT NULL,
      created_at TEXT NOT NULL
    )
  `);
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_entitlement_ledger_user_created ON entitlement_ledger (user_id, created_at)'
  );
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_entitlement_ledger_request ON entitlement_ledger (request_id)'
  );
  db.exec(`
    CREATE TABLE IF NOT EXISTS llm_usage_entitlement_consumptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      usage_log_id INTEGER NOT NULL,
      account_id INTEGER NOT NULL,
      ledger_id INTEGER NOT NULL,
      consume_type TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_usage_entitlement_usage ON llm_usage_entitlement_consumptions (usage_log_id)'
  );
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_usage_entitlement_account ON llm_usage_entitlement_consumptions (account_id)'
  );
}

module.exports = { ensureSqliteEntitlementSchema };
