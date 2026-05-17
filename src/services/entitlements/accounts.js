'use strict';

const { nowSql, jsonStringify } = require('./utils');

async function insertLedger(conn, payload = {}) {
  const [result] = await conn.execute(
    `INSERT INTO entitlement_ledger (
       user_id, account_id, plan_instance_id, event_type, delta_amount, balance_after,
       request_id, conversation_id, usage_log_id, source_type, source_id,
       operator_admin_id, note, metadata_json, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${nowSql()})`,
    [
      payload.userId,
      payload.accountId || null,
      payload.planInstanceId || null,
      payload.eventType || 'grant',
      payload.deltaAmount || 0,
      payload.balanceAfter || 0,
      payload.requestId || null,
      payload.conversationId || null,
      payload.usageLogId || null,
      payload.sourceType || null,
      payload.sourceId || null,
      payload.operatorAdminId || null,
      payload.note || null,
      jsonStringify(payload.metadata || {}),
    ],
  );
  return result.insertId;
}

async function createAccount(conn, payload = {}) {
  const amount = Math.max(0, Number(payload.totalAmount || 0));
  const [result] = await conn.execute(
    `INSERT INTO entitlement_accounts (
       user_id, plan_instance_id, account_type, scope_key, quota_period,
       total_amount, used_amount, remaining_amount, reset_policy,
       starts_at, ends_at, status, priority, metadata_json, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'active', ?, ?, ${nowSql()}, ${nowSql()})`,
    [
      payload.userId,
      payload.planInstanceId || null,
      payload.accountType,
      payload.scopeKey || 'global',
      payload.quotaPeriod || 'lifetime',
      amount,
      amount,
      payload.resetPolicy || 'none',
      payload.startsAt || null,
      payload.endsAt || null,
      payload.priority || 0,
      jsonStringify(payload.metadata || {}),
    ],
  );
  const accountId = result.insertId;
  await insertLedger(conn, {
    userId: payload.userId,
    accountId,
    planInstanceId: payload.planInstanceId || null,
    eventType: 'grant',
    deltaAmount: amount,
    balanceAfter: amount,
    sourceType: payload.sourceType || 'system',
    sourceId: payload.sourceId || null,
    operatorAdminId: payload.operatorAdminId || null,
    note: payload.note || null,
    metadata: payload.metadata || {},
  });
  return accountId;
}

async function createPlanInstance(conn, payload = {}) {
  const [result] = await conn.execute(
    `INSERT INTO user_plan_instances (
       user_id, plan_id, instance_type, status, starts_at, ends_at, auto_renew,
       renewal_anchor_at, source_type, source_id, title, note, metadata_json,
       created_by_admin_id, created_at, updated_at
     ) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${nowSql()}, ${nowSql()})`,
    [
      payload.userId,
      payload.planId || null,
      payload.instanceType || 'addon',
      payload.startsAt || null,
      payload.endsAt || null,
      payload.autoRenew ? 1 : 0,
      payload.renewalAnchorAt || null,
      payload.sourceType || 'admin',
      payload.sourceId || null,
      payload.title || null,
      payload.note || null,
      jsonStringify(payload.metadata || {}),
      payload.createdByAdminId || null,
    ],
  );
  return result.insertId;
}


module.exports = { insertLedger, createAccount, createPlanInstance };
