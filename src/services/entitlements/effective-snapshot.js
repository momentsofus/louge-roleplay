'use strict';

const {
  parsePlanModelsJson,
  findPlanModel,
  getBillableRequestUnits,
  getBillableTokenUnits,
} = require('../model-entitlement-service');
const { calculateQuotaPercent, quotaState, effectiveAccountTotal, toNumber } = require('./utils');
const { buildPlanSnapshotFromInstances } = require('./snapshot');

function createEffectiveEntitlementService({
  ensureEntitlementsForUser,
  listActivePlanInstances,
  listActiveAccounts,
}) {
  async function getEffectiveEntitlementsForUser(userId) {
    // 先补齐用户权益账户，再并行读取实例与账户；任一读取失败交由上层错误处理器记录 requestId/bugId。
    await ensureEntitlementsForUser(userId);
    const [instances, accounts] = await Promise.all([
      listActivePlanInstances(userId),
      listActiveAccounts(userId),
    ]);
    if (!instances.length) return null;

    const subscription = buildPlanSnapshotFromInstances(instances);
    const requestAccounts = accounts.filter((account) => account.account_type === 'request');
    const tokenAccounts = accounts.filter((account) => account.account_type === 'token');
    const requestQuota = requestAccounts.reduce(
      (sum, account) => sum + effectiveAccountTotal(account),
      0
    );
    const tokenQuota = tokenAccounts.reduce(
      (sum, account) => sum + effectiveAccountTotal(account),
      0
    );
    const remainingRequests = requestAccounts.reduce(
      (sum, account) => sum + toNumber(account.remaining_amount, 0),
      0
    );
    const remainingTokens = tokenAccounts.reduce(
      (sum, account) => sum + toNumber(account.remaining_amount, 0),
      0
    );
    const usedRequests = Math.max(0, requestQuota - remainingRequests);
    const usedTokens = Math.max(0, tokenQuota - remainingTokens);
    const requestUsagePercent = calculateQuotaPercent(usedRequests, requestQuota);
    const tokenUsagePercent = calculateQuotaPercent(usedTokens, tokenQuota);

    subscription.request_quota = requestQuota;
    subscription.token_quota = tokenQuota;
    subscription.entitlementAccounts = accounts;
    subscription.entitlementInstances = instances;

    return {
      subscription,
      activeInstances: instances,
      accounts,
      usage: { usedRequests, usedTokens },
      usedRequests,
      usedTokens,
      requestQuota,
      tokenQuota,
      remainingRequests,
      remainingTokens,
      requestUsagePercent,
      tokenUsagePercent,
      quota_state: quotaState(requestUsagePercent, tokenUsagePercent),
      billingMode: subscription.billing_mode,
      models: subscription.planModels,
      defaultModelKey:
        (subscription.planModels.find((model) => model.isDefault) || subscription.planModels[0])
          ?.modelKey || '',
      priorityWeight: subscription.priority_weight,
      concurrencyLimit: subscription.concurrency_limit,
      maxOutputTokens: subscription.max_output_tokens,
    };
  }

  async function getEffectiveSubscriptionForUser(userId) {
    const snapshot = await getEffectiveEntitlementsForUser(userId);
    return snapshot?.subscription || null;
  }

  async function getEntitlementQuotaSnapshot(userId) {
    return getEffectiveEntitlementsForUser(userId);
  }

  async function assertEntitlementQuotaAvailable(userId, estimatedTokens = 0, modelConfig = null) {
    const snapshot = await getEffectiveEntitlementsForUser(userId);
    if (!snapshot) throw new Error('User plan is not configured');
    const billableRequestUnits = getBillableRequestUnits(modelConfig);
    const billableEstimatedTokens = getBillableTokenUnits(estimatedTokens, modelConfig);
    const billingMode = String(snapshot.subscription.billing_mode || 'per_request');

    if (
      (billingMode === 'per_request' || billingMode === 'hybrid') &&
      snapshot.remainingRequests < billableRequestUnits
    ) {
      throw new Error('REQUEST_QUOTA_EXCEEDED');
    }
    if (
      (billingMode === 'per_token' || billingMode === 'hybrid') &&
      snapshot.remainingTokens < billableEstimatedTokens
    ) {
      throw new Error('TOKEN_QUOTA_EXCEEDED');
    }
    return {
      ...snapshot,
      selectedModel: modelConfig || null,
      billableRequestUnits,
      billableEstimatedTokens,
    };
  }

  return {
    getEffectiveEntitlementsForUser,
    getEffectiveSubscriptionForUser,
    getEntitlementQuotaSnapshot,
    assertEntitlementQuotaAvailable,
  };
}

function getSubscriptionModelConfig(subscription, selectedModelKey = '') {
  const modelConfig = findPlanModel(
    subscription?.planModels || parsePlanModelsJson(subscription?.plan_models_json || '[]'),
    selectedModelKey
  );
  if (!modelConfig) throw new Error('MODEL_NOT_AVAILABLE_FOR_PLAN');
  return modelConfig;
}

function buildPlanModelOptions(subscription) {
  return (
    subscription?.planModels || parsePlanModelsJson(subscription?.plan_models_json || '[]')
  ).map((item) => ({
    mode: item.modelKey,
    label: item.label,
    description: item.description || '',
    enabled: true,
    requestMultiplier: item.requestMultiplier,
    tokenMultiplier: item.tokenMultiplier,
    providerId: item.providerId,
    displayName: item.label,
    hiddenModelId: item.modelId,
    isDefault: item.isDefault,
  }));
}

module.exports = {
  createEffectiveEntitlementService,
  getSubscriptionModelConfig,
  buildPlanModelOptions,
};
