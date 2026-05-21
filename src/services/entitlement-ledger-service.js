/**
 * @file src/services/entitlement-ledger-service.js
 * @description Long-term entitlement ledger: plan instances, quota accounts, grants, effective snapshots, and usage consumption.
 */

'use strict';

const { query, withTransaction } = require('../lib/db');
const { nowSql, safeJson } = require('./entitlements/utils');
const { insertLedger, createAccount, createPlanInstance } = require('./entitlements/accounts');
const { createGrantService } = require('./entitlements/grants');
const { createConsumptionService } = require('./entitlements/consumption');
const {
  createEffectiveEntitlementService,
  getSubscriptionModelConfig,
  buildPlanModelOptions,
} = require('./entitlements/effective-snapshot');

async function listActivePlanInstances(userId) {
  const rows = await query(
    `SELECT
       upi.id, upi.user_id, upi.plan_id, upi.instance_type, upi.status,
       upi.starts_at, upi.ends_at, upi.auto_renew, upi.renewal_anchor_at,
       upi.source_type, upi.source_id, upi.title, upi.note, upi.metadata_json,
       upi.created_by_admin_id, upi.created_at, upi.updated_at,
       p.code AS plan_code, p.name AS plan_name, p.description AS plan_description,
       p.billing_mode, p.quota_period, p.request_quota, p.token_quota,
       p.priority_weight, p.concurrency_limit, p.max_output_tokens,
       p.plan_models_json, p.status AS plan_status
     FROM user_plan_instances upi
     LEFT JOIN plans p ON p.id = upi.plan_id
     WHERE upi.user_id = ?
       AND upi.status = 'active'
       AND (upi.starts_at IS NULL OR upi.starts_at <= ${nowSql()})
       AND (upi.ends_at IS NULL OR upi.ends_at > ${nowSql()})
       AND (p.id IS NULL OR p.status = 'active')
     ORDER BY CASE upi.instance_type WHEN 'base' THEN 0 ELSE 1 END, upi.ends_at IS NULL ASC, upi.ends_at ASC, upi.id ASC`,
    [userId]
  );
  return rows.map((row) => ({ ...row, metadata: safeJson(row.metadata_json, {}) }));
}

async function listActiveAccounts(userId, accountType = null) {
  const params = [userId];
  const accountTypeClause = accountType ? 'AND account_type = ?' : '';
  if (accountType) params.push(accountType);
  const rows = await query(
    `SELECT *
     FROM entitlement_accounts
     WHERE user_id = ?
       ${accountTypeClause}
       AND status = 'active'
       AND remaining_amount > 0
       AND (starts_at IS NULL OR starts_at <= ${nowSql()})
       AND (ends_at IS NULL OR ends_at > ${nowSql()})
     ORDER BY ends_at IS NULL ASC, ends_at ASC, priority DESC, id ASC`,
    params
  );
  return rows.map((row) => ({ ...row, metadata: safeJson(row.metadata_json, {}) }));
}

const { consumeEntitlementsForUsage } = createConsumptionService({
  listActiveAccounts,
  insertLedger,
});
const { grantPlanToUser, grantCustomEntitlementToUser } = createGrantService({
  createAccount,
  createPlanInstance,
});

async function ensureEntitlementsForUser(userId) {
  const existing = await query('SELECT id FROM user_plan_instances WHERE user_id = ? LIMIT 1', [
    userId,
  ]);
  if (existing.length) return;
  const rows = await query(
    `SELECT us.*, p.request_quota, p.token_quota, p.quota_period, p.name AS plan_name
     FROM user_subscriptions us
     JOIN plans p ON p.id = us.plan_id
     WHERE us.user_id = ? AND us.status = 'active'
     ORDER BY us.id DESC`,
    [userId]
  );
  for (const row of rows) {
    await grantPlanToUser(userId, row.plan_id, {
      instanceType: 'base',
      startsAt: row.started_at,
      endsAt: row.ended_at,
      sourceType: 'migration',
      title: row.plan_name,
      replaceActiveBase: false,
      createLegacySubscription: false,
    });
  }
}

const {
  getEffectiveEntitlementsForUser,
  getEffectiveSubscriptionForUser,
  getEntitlementQuotaSnapshot,
  assertEntitlementQuotaAvailable,
} = createEffectiveEntitlementService({
  ensureEntitlementsForUser,
  listActivePlanInstances,
  listActiveAccounts,
});

async function listUserEntitlementDetails(userId) {
  await ensureEntitlementsForUser(userId);
  const [instances, accounts, ledger] = await Promise.all([
    query(
      `SELECT upi.*, p.code AS plan_code, p.name AS plan_name
       FROM user_plan_instances upi
       LEFT JOIN plans p ON p.id = upi.plan_id
       WHERE upi.user_id = ?
       ORDER BY upi.status = 'active' DESC, upi.id DESC`,
      [userId]
    ),
    query(
      "SELECT * FROM entitlement_accounts WHERE user_id = ? ORDER BY status = 'active' DESC, ends_at IS NULL ASC, ends_at ASC, id DESC",
      [userId]
    ),
    query('SELECT * FROM entitlement_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 100', [
      userId,
    ]),
  ]);
  return { instances, accounts, ledger };
}

async function cancelPlanInstance(userId, instanceId, operatorAdminId = null) {
  await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE user_plan_instances SET status = 'cancelled', ends_at = COALESCE(ends_at, ${nowSql()}), updated_at = ${nowSql()} WHERE user_id = ? AND id = ?`,
      [userId, instanceId]
    );
    const [accounts] = await conn.execute(
      "SELECT * FROM entitlement_accounts WHERE user_id = ? AND plan_instance_id = ? AND status = 'active'",
      [userId, instanceId]
    );
    for (const account of accounts) {
      await conn.execute(
        `UPDATE entitlement_accounts SET status = 'cancelled', remaining_amount = 0, updated_at = ${nowSql()} WHERE id = ?`,
        [account.id]
      );
      await insertLedger(conn, {
        userId,
        accountId: account.id,
        planInstanceId: instanceId,
        eventType: 'revoke',
        deltaAmount: -Number(account.remaining_amount || 0),
        balanceAfter: 0,
        sourceType: 'admin',
        operatorAdminId,
      });
    }
  });
}

module.exports = {
  getEffectiveEntitlementsForUser,
  getEffectiveSubscriptionForUser,
  getEntitlementQuotaSnapshot,
  assertEntitlementQuotaAvailable,
  consumeEntitlementsForUsage,
  grantPlanToUser,
  grantCustomEntitlementToUser,
  ensureEntitlementsForUser,
  getSubscriptionModelConfig,
  buildPlanModelOptions,
  listUserEntitlementDetails,
  cancelPlanInstance,
};
