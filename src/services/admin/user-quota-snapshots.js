'use strict';

const { getEntitlementQuotaSnapshot } = require('../entitlement-ledger-service');

function calculateQuotaPercent(used, total) {
  const safeUsed = Math.max(0, Number(used || 0));
  const safeTotal = Math.max(0, Number(total || 0));
  if (!safeTotal) return 0;
  return Math.min(100, Math.round((safeUsed / safeTotal) * 100));
}

function getQuotaState(percent) {
  const value = Number(percent || 0);
  if (value >= 90) return 'danger';
  if (value >= 70) return 'warn';
  return 'healthy';
}

async function attachUserQuotaSnapshots(users = []) {
  return Promise.all(
    users.map(async (user) => {
      let snapshot = null;
      try {
        snapshot = await getEntitlementQuotaSnapshot(user.id);
      } catch (_) {
        snapshot = null;
      }
      if (!snapshot) {
        return {
          ...user,
          plan_details: null,
          quota_snapshot: null,
          active_entitlement_count: 0,
        };
      }

      const subscription = snapshot.subscription || user;
      const requestQuota = Number(snapshot.requestQuota || subscription.request_quota || 0);
      const tokenQuota = Number(snapshot.tokenQuota || subscription.token_quota || 0);
      const usedRequests = Number(snapshot.usedRequests || snapshot.usage?.usedRequests || 0);
      const usedTokens = Number(snapshot.usedTokens || snapshot.usage?.usedTokens || 0);
      const remainingRequests = Number(snapshot.remainingRequests || 0);
      const remainingTokens = Number(snapshot.remainingTokens || 0);
      const requestUsagePercent = Number(
        snapshot.requestUsagePercent || calculateQuotaPercent(usedRequests, requestQuota)
      );
      const tokenUsagePercent = Number(
        snapshot.tokenUsagePercent || calculateQuotaPercent(usedTokens, tokenQuota)
      );

      return {
        ...user,
        plan_id: subscription.plan_id || user.plan_id,
        plan_code: subscription.plan_code || user.plan_code,
        plan_name: subscription.plan_name || user.plan_name,
        plan_description: subscription.plan_description || user.plan_description,
        billing_mode: subscription.billing_mode || user.billing_mode,
        quota_period: subscription.quota_period || user.quota_period,
        request_quota: requestQuota,
        token_quota: tokenQuota,
        priority_weight: subscription.priority_weight || user.priority_weight,
        concurrency_limit: subscription.concurrency_limit || user.concurrency_limit,
        max_output_tokens: subscription.max_output_tokens || user.max_output_tokens,
        model_count: subscription.model_count || user.model_count || 0,
        subscription_started_at: subscription.started_at || user.subscription_started_at,
        subscription_ended_at: subscription.ended_at || user.subscription_ended_at,
        active_entitlement_count: Array.isArray(snapshot.activeInstances)
          ? snapshot.activeInstances.length
          : 0,
        active_entitlements: snapshot.activeInstances || [],
        used_requests: usedRequests,
        used_tokens: usedTokens,
        remaining_requests: remainingRequests,
        remaining_tokens: remainingTokens,
        request_usage_percent: requestUsagePercent,
        token_usage_percent: tokenUsagePercent,
        quota_state:
          snapshot.quota_state || getQuotaState(Math.max(requestUsagePercent, tokenUsagePercent)),
        plan_details: {
          id: subscription.plan_id || user.plan_id,
          code: subscription.plan_code || user.plan_code,
          name: subscription.plan_name || user.plan_name,
          description: subscription.plan_description || user.plan_description,
          billingMode: subscription.billing_mode || user.billing_mode,
          quotaPeriod: subscription.quota_period || user.quota_period,
          requestQuota,
          tokenQuota,
          priorityWeight: Number(subscription.priority_weight || user.priority_weight || 0),
          concurrencyLimit: Number(subscription.concurrency_limit || user.concurrency_limit || 0),
          maxOutputTokens: Number(subscription.max_output_tokens || user.max_output_tokens || 0),
          status: subscription.plan_status || user.plan_status,
          modelCount: Number(subscription.model_count || user.model_count || 0),
          subscriptionStartedAt: subscription.started_at || user.subscription_started_at,
          subscriptionEndedAt: subscription.ended_at || user.subscription_ended_at,
        },
        quota_snapshot: {
          usage: { usedRequests, usedTokens },
          remainingRequests,
          remainingTokens,
          requestUsagePercent,
          tokenUsagePercent,
        },
      };
    })
  );
}

module.exports = { attachUserQuotaSnapshots, calculateQuotaPercent, getQuotaState };
