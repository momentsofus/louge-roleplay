'use strict';

const { withTransaction } = require('../../lib/db');
const { nowSql } = require('./utils');

function selectAccountsForConsumption(accounts = [], amount = 0) {
  let remaining = Math.max(0, Math.ceil(Number(amount || 0)));
  const result = [];
  if (!remaining) return result;
  accounts.forEach((account) => {
    if (!remaining) return;
    const available = Math.max(0, Math.floor(Number(account.remaining_amount || 0)));
    if (!available) return;
    const consume = Math.min(available, remaining);
    result.push({ account, amount: consume });
    remaining -= consume;
  });
  if (remaining > 0) {
    const error = new Error('ENTITLEMENT_BALANCE_INSUFFICIENT');
    error.remaining = remaining;
    throw error;
  }
  return result;
}

function createConsumptionService({ listActiveAccounts, insertLedger }) {
  async function consumeEntitlementsForUsage({
    userId,
    requestId,
    conversationId = null,
    usageLogId = null,
    planInstanceId = null,
    requestUnits = 0,
    tokenUnits = 0,
    sourceType = 'llm_usage',
  }) {
    const requestAmount = Math.max(0, Math.ceil(Number(requestUnits || 0)));
    const tokenAmount = Math.max(0, Math.ceil(Number(tokenUnits || 0)));
    if (!requestAmount && !tokenAmount) return [];
    return withTransaction(async (conn) => {
      const accounts = await listActiveAccounts(userId);
      const consumptions = [];
      const consumeGroup = async (accountType, amount) => {
        if (!amount) return;
        const selected = selectAccountsForConsumption(
          accounts.filter((account) => account.account_type === accountType),
          amount
        );
        for (const entry of selected) {
          const nextRemaining = Math.max(
            0,
            Number(entry.account.remaining_amount || 0) - entry.amount
          );
          const nextUsed = Number(entry.account.used_amount || 0) + entry.amount;
          await conn.execute(
            `UPDATE entitlement_accounts
           SET used_amount = ?, remaining_amount = ?, status = CASE WHEN ? <= 0 THEN 'depleted' ELSE status END, updated_at = ${nowSql()}
           WHERE id = ?`,
            [nextUsed, nextRemaining, nextRemaining, entry.account.id]
          );
          const ledgerId = await insertLedger(conn, {
            userId,
            accountId: entry.account.id,
            planInstanceId: entry.account.plan_instance_id || planInstanceId || null,
            eventType: 'consume',
            deltaAmount: -entry.amount,
            balanceAfter: nextRemaining,
            requestId,
            conversationId,
            usageLogId,
            sourceType,
          });
          if (usageLogId) {
            await conn.execute(
              `INSERT INTO llm_usage_entitlement_consumptions (usage_log_id, account_id, ledger_id, consume_type, amount, created_at)
             VALUES (?, ?, ?, ?, ?, ${nowSql()})`,
              [usageLogId, entry.account.id, ledgerId, accountType, entry.amount]
            );
          }
          consumptions.push({
            accountId: entry.account.id,
            ledgerId,
            consumeType: accountType,
            amount: entry.amount,
          });
        }
      };
      await consumeGroup('request', requestAmount);
      await consumeGroup('token', tokenAmount);
      return consumptions;
    });
  }

  return { consumeEntitlementsForUsage };
}

module.exports = { selectAccountsForConsumption, createConsumptionService };
