#!/usr/bin/env node
/**
 * @file scripts/cron-entitlement-maintenance.js
 * @description 权益账本定期维护：到期标记、周期重置、自动续费、默认套餐回落。
 * 设计为通过 cron 调用，每日执行一次即可。
 */

'use strict';

const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const { query, withTransaction, getDbType } = require('../src/lib/db');

function formatDate(d) {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function nowSql() {
  return getDbType() === 'sqlite' ? "datetime('now')" : 'NOW()';
}

async function markExpiredInstances() {
  const sql = `UPDATE user_plan_instances
    SET status = 'expired', updated_at = ${nowSql()}
    WHERE status = 'active' AND ends_at IS NOT NULL AND ends_at <= ${nowSql()}`;
  const result = await query(sql);
  const count = result.affectedRows ?? result.changes ?? 0;
  if (count) console.log(`[cron-entitlements] 标记到期实例: ${count}`);
  return count;
}

async function markExpiredAccounts() {
  const sql = `UPDATE entitlement_accounts
    SET status = 'expired', updated_at = ${nowSql()}
    WHERE status = 'active' AND ends_at IS NOT NULL AND ends_at <= ${nowSql()}`;
  const result = await query(sql);
  const count = result.affectedRows ?? result.changes ?? 0;
  if (count) console.log(`[cron-entitlements] 标记到期账户: ${count}`);
  return count;
}

async function resetPeriodicAccounts() {
  // Reset daily accounts: reset when last reset + 1 day < now
  // For simplicity, reset all daily accounts that have remaining < total (they've been used)
  const _sqlite = getDbType() === 'sqlite';
  const dailyAccounts = await query(
    `SELECT id, user_id, plan_instance_id, total_amount, used_amount FROM entitlement_accounts
     WHERE account_type IN ('request', 'token')
       AND reset_policy = 'daily'
       AND status = 'active'`
  );
  let count = 0;
  for (const acc of dailyAccounts) {
    if (Number(acc.used_amount || 0) <= 0) continue;
    const remaining = Number(acc.total_amount || 0);
    await withTransaction(async (conn) => {
      // Log the reset
      await conn.query(
        `INSERT INTO entitlement_ledger (user_id, account_id, plan_instance_id, event_type, delta_amount, balance_after, source_type, note, created_at)
        VALUES (?, ?, ?, 'reset', ?, ?, 'system', '每日自动重置', ${nowSql()})`,
        [acc.user_id, acc.id, acc.plan_instance_id, remaining, remaining]
      );
      // Reset the account
      await conn.query(
        `UPDATE entitlement_accounts SET used_amount = 0, remaining_amount = ?, updated_at = ${nowSql()} WHERE id = ?`,
        [remaining, acc.id]
      );
    });
    count++;
  }
  if (count) console.log(`[cron-entitlements] 每日重置账户: ${count}`);

  // Monthly reset
  const monthlyAccounts = await query(
    `SELECT id, user_id, plan_instance_id, total_amount, used_amount FROM entitlement_accounts
     WHERE account_type IN ('request', 'token')
       AND reset_policy = 'monthly'
       AND status = 'active'`
  );
  let monthlyCount = 0;
  for (const acc of monthlyAccounts) {
    if (Number(acc.used_amount || 0) <= 0) continue;
    const remaining = Number(acc.total_amount || 0);
    await withTransaction(async (conn) => {
      await conn.query(
        `INSERT INTO entitlement_ledger (user_id, account_id, plan_instance_id, event_type, delta_amount, balance_after, source_type, note, created_at)
        VALUES (?, ?, ?, 'reset', ?, ?, 'system', '每月自动重置', ${nowSql()})`,
        [acc.user_id, acc.id, acc.plan_instance_id, remaining, remaining]
      );
      await conn.query(
        `UPDATE entitlement_accounts SET used_amount = 0, remaining_amount = ?, updated_at = ${nowSql()} WHERE id = ?`,
        [remaining, acc.id]
      );
    });
    monthlyCount++;
  }
  if (monthlyCount) console.log(`[cron-entitlements] 每月重置账户: ${monthlyCount}`);
  return count + monthlyCount;
}

async function autoRenewInstances() {
  const expired = await query(
    `SELECT upi.*, p.request_quota, p.token_quota, p.quota_period, p.name AS plan_name, p.duration_days
     FROM user_plan_instances upi
     JOIN plans p ON p.id = upi.plan_id
     WHERE upi.status = 'expired' AND upi.auto_renew = 1 AND upi.source_type = 'admin'`
  );
  let count = 0;
  for (const old of expired) {
    const now = new Date();
    const endsAt = old.duration_days
      ? new Date(now.getTime() + old.duration_days * 86400000)
      : null;
    await withTransaction(async (conn) => {
      const [result] = await conn.execute(
        `INSERT INTO user_plan_instances (user_id, plan_id, instance_type, status, starts_at, ends_at, auto_renew, source_type, source_id, title, note, metadata_json, created_at, updated_at)
         VALUES (?, ?, ?, 'active', ?, ?, ?, 'renewal', ?, ?, ?, ?, ${nowSql()}, ${nowSql()})`,
        [
          old.user_id,
          old.plan_id,
          old.instance_type,
          formatDate(now),
          endsAt ? formatDate(endsAt) : null,
          old.auto_renew,
          String(old.id),
          old.title || old.plan_name,
          old.note,
          JSON.stringify({ renewedFrom: old.id }),
        ]
      );
      const newInstanceId = result.insertId;
      // Create renewed accounts
      const createAccount = async (type, quota, period) => {
        if (!quota || Number(quota) <= 0) return;
        await conn.execute(
          `INSERT INTO entitlement_accounts (user_id, plan_instance_id, account_type, scope_key, quota_period, total_amount, used_amount, remaining_amount, reset_policy, starts_at, ends_at, status, priority, created_at, updated_at)
           VALUES (?, ?, ?, 'global', ?, ?, 0, ?, ?, ?, ?, 'active', 0, ${nowSql()}, ${nowSql()})`,
          [
            old.user_id,
            newInstanceId,
            type,
            period,
            quota,
            quota,
            period === 'lifetime' ? 'none' : period,
            formatDate(now),
            endsAt ? formatDate(endsAt) : null,
          ]
        );
      };
      await createAccount('request', old.request_quota, old.quota_period || 'monthly');
      await createAccount('token', old.token_quota, old.quota_period || 'monthly');
    });
    count++;
  }
  if (count) console.log(`[cron-entitlements] 自动续期: ${count}`);
  return count;
}

async function assignDefaultPlanToExpiredUsers() {
  // Find users with no active instances, assign default plan
  const usersWithoutPlan = await query(
    `SELECT u.id FROM users u
     WHERE u.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM user_plan_instances upi WHERE upi.user_id = u.id AND upi.status = 'active')`
  );
  if (!usersWithoutPlan.length) return 0;
  const [defaultPlan] = await query(
    `SELECT id, name, request_quota, token_quota, quota_period FROM plans
     WHERE code = 'free' AND status = 'active' LIMIT 1`
  );
  if (!defaultPlan.length && !defaultPlan.id) {
    console.log('[cron-entitlements] 无默认 free 套餐可分配');
    return 0;
  }
  const plan = Array.isArray(defaultPlan) ? defaultPlan[0] : defaultPlan;
  let count = 0;
  for (const user of usersWithoutPlan) {
    await withTransaction(async (conn) => {
      const [ir] = await conn.execute(
        `INSERT INTO user_plan_instances (user_id, plan_id, instance_type, status, source_type, title, created_at, updated_at)
         VALUES (?, ?, 'base', 'active', 'auto_fallback', ?, ${nowSql()}, ${nowSql()})`,
        [user.id, plan.id, plan.name]
      );
      const instanceId = ir.insertId;
      await conn.execute(
        `INSERT INTO entitlement_accounts (user_id, plan_instance_id, account_type, scope_key, quota_period, total_amount, used_amount, remaining_amount, reset_policy, status, priority, created_at, updated_at)
         VALUES (?, ?, 'request', 'global', ?, ?, 0, ?, ?, 'active', 0, ${nowSql()}, ${nowSql()})`,
        [
          user.id,
          instanceId,
          plan.quota_period || 'monthly',
          plan.request_quota || 0,
          plan.request_quota || 0,
          plan.quota_period === 'lifetime' ? 'none' : plan.quota_period || 'monthly',
        ]
      );
      await conn.execute(
        `INSERT INTO entitlement_accounts (user_id, plan_instance_id, account_type, scope_key, quota_period, total_amount, used_amount, remaining_amount, reset_policy, status, priority, created_at, updated_at)
         VALUES (?, ?, 'token', 'global', ?, ?, 0, ?, ?, 'active', 0, ${nowSql()}, ${nowSql()})`,
        [
          user.id,
          instanceId,
          plan.quota_period || 'monthly',
          plan.token_quota || 0,
          plan.token_quota || 0,
          plan.quota_period === 'lifetime' ? 'none' : plan.quota_period || 'monthly',
        ]
      );
    });
    count++;
  }
  if (count) console.log(`[cron-entitlements] 默认套餐回落: ${count}`);
  return count;
}

async function logExpiredInstancesToLedger() {
  // For instances that were marked expired but haven't been logged yet,
  // create 'expire' ledger entries for each of their active accounts
  const newlyExpired = await query(
    `SELECT upi.id AS instance_id, upi.user_id
     FROM user_plan_instances upi
     WHERE upi.status = 'expired'
       AND NOT EXISTS (SELECT 1 FROM entitlement_ledger el WHERE el.plan_instance_id = upi.id AND el.event_type = 'expire')`
  );
  let count = 0;
  for (const instance of newlyExpired) {
    const accounts = await query(
      `SELECT id, remaining_amount FROM entitlement_accounts WHERE plan_instance_id = ? AND status = 'active'`,
      [instance.instance_id]
    );
    for (const acc of accounts) {
      const remaining = Number(acc.remaining_amount || 0);
      if (remaining <= 0) continue;
      await query(
        `INSERT INTO entitlement_ledger (user_id, account_id, plan_instance_id, event_type, delta_amount, balance_after, source_type, note, created_at)
         VALUES (?, ?, ?, 'expire', ?, 0, 'system', '权益包到期，剩余额度清零', ${nowSql()})`,
        [instance.user_id, acc.id, instance.instance_id, -remaining]
      );
    }
    count++;
  }
  if (count) console.log(`[cron-entitlements] 到期流水记录: ${count}`);
  return count;
}

async function main() {
  console.log('[cron-entitlements] 开始权益账本定期维护…');
  const start = Date.now();

  const expiredInstances = await markExpiredInstances();
  const expiredAccounts = await markExpiredAccounts();
  await logExpiredInstancesToLedger();
  const resetCount = await resetPeriodicAccounts();
  const renewed = await autoRenewInstances();
  const fallbacks = await assignDefaultPlanToExpiredUsers();

  const elapsed = Date.now() - start;
  console.log(
    `[cron-entitlements] 维护完成 (${elapsed}ms): 到期实例${expiredInstances} 到期账户${expiredAccounts} 重置${resetCount} 续期${renewed} 回落${fallbacks}`
  );
}

main().catch((err) => {
  console.error('[cron-entitlements] 维护失败:', err);
  process.exitCode = 1;
});
