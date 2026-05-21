/**
 * @file src/services/plan/hydration.js
 * @description 套餐模型权益 JSON 的解析、默认模型兜底与列表展示字段补齐。
 */

const {
  normalizePlanModels,
  parsePlanModelsJson,
  buildDefaultPlanModelsFromProvider,
} = require('../model-entitlement-service');

function applyPresetModelDetails(planModels = [], presetModels = []) {
  // 预设模型只同步 provider/model/name 等展示与路由字段；套餐自有的倍率/默认项/排序必须保留。
  const presetById = new Map((presetModels || []).map((preset) => [Number(preset.id), preset]));
  return normalizePlanModels(
    planModels.map((item) => {
      const preset = presetById.get(Number(item.presetModelId || item.preset_model_id || 0));
      if (!preset) return item;
      return {
        ...item,
        modelKey: preset.model_key || item.modelKey,
        label: preset.name || item.label,
        description: preset.description || item.description || '',
        presetModelId: Number(preset.id),
        providerId: Number(preset.provider_id || item.providerId || 0),
        modelId: preset.model_id || item.modelId,
        requestMultiplier: item.requestMultiplier ?? item.request_multiplier ?? 1,
        tokenMultiplier:
          item.tokenMultiplier ??
          item.token_multiplier ??
          item.requestMultiplier ??
          item.request_multiplier ??
          1,
        isDefault: Boolean(item.isDefault ?? item.is_default),
        sortOrder: Number.isSafeInteger(Number(item.sortOrder ?? item.sort_order))
          ? Number(item.sortOrder ?? item.sort_order)
          : 0,
        presetStatus: preset.status,
        providerName: preset.provider_name || item.providerName || '',
      };
    })
  );
}

async function hydratePlanModelsForPlan(plan) {
  if (!plan) return null;
  const { getActiveProvider } = require('../llm-provider-service');
  const { listPresetModels } = require('../preset-model-service');
  let planModels = parsePlanModelsJson(plan.plan_models_json || '[]');
  if (!planModels.length) {
    planModels = buildDefaultPlanModelsFromProvider(await getActiveProvider());
  } else {
    planModels = applyPresetModelDetails(
      planModels,
      await listPresetModels({ includeDisabled: true })
    );
  }
  return {
    ...plan,
    planModels,
    model_count: planModels.length,
  };
}

async function hydratePlanModelsForPlans(plans = []) {
  const { getActiveProvider } = require('../llm-provider-service');
  const { listPresetModels } = require('../preset-model-service');
  const fallbackProvider = plans.some(
    (plan) => !parsePlanModelsJson(plan.plan_models_json || '[]').length
  )
    ? await getActiveProvider()
    : null;
  const presetModels = await listPresetModels({ includeDisabled: true });
  return plans.map((plan) => {
    let planModels = parsePlanModelsJson(plan.plan_models_json || '[]');
    if (!planModels.length) {
      planModels = buildDefaultPlanModelsFromProvider(fallbackProvider);
    } else {
      planModels = applyPresetModelDetails(planModels, presetModels);
    }
    return {
      ...plan,
      planModels,
      model_count: planModels.length,
    };
  });
}

module.exports = {
  applyPresetModelDetails,
  hydratePlanModelsForPlan,
  hydratePlanModelsForPlans,
};
