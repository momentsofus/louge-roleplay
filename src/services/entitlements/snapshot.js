'use strict';

const { parsePlanModelsJson, normalizePlanModels } = require('../model-entitlement-service');
const { isActiveWindow, toNumber, mergeBillingMode } = require('./utils');

function buildPlanSnapshotFromInstances(instances = []) {
  const active = instances.filter((instance) => isActiveWindow(instance));
  const primary = active.find((instance) => instance.instance_type === 'base') || active[0] || null;
  const allModels = [];
  const seen = new Map();

  active.forEach((instance) => {
    const models = parsePlanModelsJson(
      instance.plan_models_json || JSON.stringify(instance.metadata?.planModels || [])
    );
    models.forEach((model) => {
      const existing = seen.get(model.modelKey);
      if (!existing) {
        seen.set(model.modelKey, { ...model, sourceInstanceId: instance.id });
        return;
      }
      const requestMultiplier = Math.min(
        toNumber(existing.requestMultiplier, 1),
        toNumber(model.requestMultiplier, 1)
      );
      const tokenMultiplier = Math.min(
        toNumber(existing.tokenMultiplier, 1),
        toNumber(model.tokenMultiplier, requestMultiplier)
      );
      seen.set(model.modelKey, {
        ...existing,
        requestMultiplier,
        tokenMultiplier,
        isDefault: existing.isDefault || model.isDefault,
      });
    });
  });
  allModels.push(...seen.values());
  const planModels = normalizePlanModels(allModels);

  return {
    id: primary?.id || null,
    user_id: primary?.user_id || null,
    plan_id: primary?.plan_id || null,
    status: primary?.status || 'active',
    started_at: primary?.starts_at || primary?.started_at || null,
    ended_at: primary?.ends_at || primary?.ended_at || null,
    plan_code: primary?.plan_code || 'entitlements',
    plan_name: primary?.title || primary?.plan_name || '组合权益',
    plan_description: primary?.plan_description || '',
    billing_mode: mergeBillingMode(active.map((item) => item.billing_mode)),
    quota_period: primary?.quota_period || 'lifetime',
    request_quota: 0,
    token_quota: 0,
    priority_weight: Math.max(...active.map((item) => toNumber(item.priority_weight, 0)), 0),
    concurrency_limit: Math.max(...active.map((item) => toNumber(item.concurrency_limit, 1)), 1),
    max_output_tokens: Math.max(
      ...active.map((item) => toNumber(item.max_output_tokens, 1024)),
      1024
    ),
    plan_models_json: JSON.stringify(planModels),
    plan_status: 'active',
    planModels,
    model_count: planModels.length,
    activeInstances: active,
  };
}

module.exports = { buildPlanSnapshotFromInstances };
