'use strict';

const { withTransaction } = require('../../lib/db');
const { findPlanById } = require('../plan/crud');
const { normalizePlanModels } = require('../model-entitlement-service');
const { nowSql, normalizeDateInput } = require('./utils');

function createGrantService({ createAccount, createPlanInstance }) {
  async function grantPlanToUser(userId, planId, options = {}) {
    const plan = await findPlanById(planId);
    if (!plan) throw new Error('PLAN_NOT_FOUND');
    const startsAt = normalizeDateInput(options.startsAt) || null;
    const endsAt = normalizeDateInput(options.endsAt) || null;
    const instanceType = options.instanceType || 'addon';
    return withTransaction(async (conn) => {
      if (instanceType === 'base' && options.replaceActiveBase !== false) {
        await conn.execute(
          `UPDATE user_plan_instances SET status = 'expired', ends_at = COALESCE(ends_at, ${nowSql()}), updated_at = ${nowSql()}
         WHERE user_id = ? AND instance_type = 'base' AND status = 'active'`,
          [userId]
        );
        await conn.execute(
          `UPDATE user_subscriptions SET status = 'expired', ended_at = COALESCE(ended_at, ${nowSql()}), updated_at = ${nowSql()}
         WHERE user_id = ? AND status = 'active'`,
          [userId]
        );
      }
      const instanceId = await createPlanInstance(conn, {
        userId,
        planId,
        instanceType,
        startsAt,
        endsAt,
        autoRenew: Boolean(options.autoRenew),
        renewalAnchorAt: normalizeDateInput(options.renewalAnchorAt),
        sourceType: options.sourceType || 'admin',
        sourceId: options.sourceId || null,
        title: options.title || plan.name,
        note: options.note || null,
        metadata: options.metadata || {},
        createdByAdminId: options.createdByAdminId || null,
      });
      const quotaPeriod = String(plan.quota_period || 'monthly');
      const resetPolicy = quotaPeriod === 'lifetime' ? 'none' : quotaPeriod;
      if (Number(plan.request_quota || 0) > 0) {
        await createAccount(conn, {
          userId,
          planInstanceId: instanceId,
          accountType: 'request',
          quotaPeriod,
          totalAmount: Number(plan.request_quota || 0),
          resetPolicy,
          startsAt,
          endsAt,
          priority: instanceType === 'base' ? 0 : 100,
          sourceType: options.sourceType || 'admin',
          sourceId: options.sourceId || null,
          operatorAdminId: options.createdByAdminId || null,
          note: options.note || null,
        });
      }
      if (Number(plan.token_quota || 0) > 0) {
        await createAccount(conn, {
          userId,
          planInstanceId: instanceId,
          accountType: 'token',
          quotaPeriod,
          totalAmount: Number(plan.token_quota || 0),
          resetPolicy,
          startsAt,
          endsAt,
          priority: instanceType === 'base' ? 0 : 100,
          sourceType: options.sourceType || 'admin',
          sourceId: options.sourceId || null,
          operatorAdminId: options.createdByAdminId || null,
          note: options.note || null,
        });
      }
      if (instanceType === 'base' && options.createLegacySubscription !== false) {
        await conn.execute(
          `INSERT INTO user_subscriptions (user_id, plan_id, status, started_at, ended_at, created_at, updated_at)
         VALUES (?, ?, 'active', COALESCE(?, ${nowSql()}), ?, ${nowSql()}, ${nowSql()})`,
          [userId, planId, startsAt, endsAt]
        );
      }
      return instanceId;
    });
  }

  async function grantCustomEntitlementToUser(userId, payload = {}) {
    const startsAt = normalizeDateInput(payload.startsAt) || null;
    const endsAt = normalizeDateInput(payload.endsAt) || null;
    const requestQuota = Math.max(0, Number(payload.requestQuota || 0));
    const tokenQuota = Math.max(0, Number(payload.tokenQuota || 0));
    return withTransaction(async (conn) => {
      const instanceId = await createPlanInstance(conn, {
        userId,
        planId: null,
        instanceType: 'custom',
        startsAt,
        endsAt,
        sourceType: payload.sourceType || 'admin',
        title: payload.title || '自定义权益包',
        note: payload.note || null,
        metadata: {
          planModels: normalizePlanModels(payload.planModels || []),
        },
        createdByAdminId: payload.createdByAdminId || null,
      });
      if (requestQuota > 0) {
        await createAccount(conn, {
          userId,
          planInstanceId: instanceId,
          accountType: 'request',
          quotaPeriod: payload.quotaPeriod || 'lifetime',
          totalAmount: requestQuota,
          resetPolicy:
            payload.quotaPeriod === 'daily' || payload.quotaPeriod === 'monthly'
              ? payload.quotaPeriod
              : 'none',
          startsAt,
          endsAt,
          priority: 100,
          sourceType: payload.sourceType || 'admin',
          operatorAdminId: payload.createdByAdminId || null,
          note: payload.note || null,
        });
      }
      if (tokenQuota > 0) {
        await createAccount(conn, {
          userId,
          planInstanceId: instanceId,
          accountType: 'token',
          quotaPeriod: payload.quotaPeriod || 'lifetime',
          totalAmount: tokenQuota,
          resetPolicy:
            payload.quotaPeriod === 'daily' || payload.quotaPeriod === 'monthly'
              ? payload.quotaPeriod
              : 'none',
          startsAt,
          endsAt,
          priority: 100,
          sourceType: payload.sourceType || 'admin',
          operatorAdminId: payload.createdByAdminId || null,
          note: payload.note || null,
        });
      }
      return instanceId;
    });
  }

  return { grantPlanToUser, grantCustomEntitlementToUser };
}

module.exports = { createGrantService };
