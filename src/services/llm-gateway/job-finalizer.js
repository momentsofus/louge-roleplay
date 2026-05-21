'use strict';

function createLlmJobFinalizers({
  logger,
  updateLlmJob,
  createUsageLog,
  consumeEntitlementsForUsage,
  getBillableRequestUnits,
  getBillableTokenUnits,
  buildPlanModelOptions,
}) {
  async function finalizeLlmJobSuccess({
    jobId,
    startedAt,
    provider,
    subscription,
    requestId,
    userId,
    conversationId,
    promptKind,
    result,
    modelMode,
    modelConfig,
    modelOptions,
    promptBuild,
  }) {
    const totalCost =
      (Number(result.inputTokens || 0) / 1000) * Number(provider.input_token_price || 0) +
      (Number(result.outputTokens || 0) / 1000) * Number(provider.output_token_price || 0);

    await updateLlmJob(jobId, {
      providerId: provider.id,
      status: 'success',
      startedAt,
      finishedAt: new Date(),
    });

    const billingMode = String(subscription.billing_mode || 'per_request');
    const billableRequestUnits =
      billingMode === 'per_request' || billingMode === 'hybrid'
        ? getBillableRequestUnits(modelConfig)
        : 0;
    const billableTokens =
      billingMode === 'per_token' || billingMode === 'hybrid'
        ? getBillableTokenUnits(result.totalTokens || 0, modelConfig)
        : 0;
    const usageLogId = await createUsageLog({
      requestId,
      userId,
      conversationId,
      providerId: provider.id,
      planId: subscription.plan_id,
      promptKind,
      status: 'success',
      modelKey: modelConfig?.modelKey || modelMode,
      modelId: provider.selected_model_id || result.modelId || '',
      requestMultiplier: modelConfig?.requestMultiplier ?? 1,
      tokenMultiplier: modelConfig?.tokenMultiplier ?? 1,
      billableRequestUnits,
      billableTokens,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      totalTokens: result.totalTokens,
      totalCost,
      latencyMs: result.latencyMs,
    });

    try {
      await consumeEntitlementsForUsage({
        userId,
        requestId,
        conversationId,
        usageLogId,
        planInstanceId: subscription.id || null,
        requestUnits: billableRequestUnits,
        tokenUnits: billableTokens,
      });
    } catch (error) {
      logger.error('LLM entitlement post-charge failed', {
        requestId,
        userId,
        providerId: provider.id,
        usageLogId,
        billableRequestUnits,
        billableTokens,
        error: error.message,
      });
    }

    return {
      content: result.content,
      usage: {
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        totalTokens: result.totalTokens,
        totalCost,
        latencyMs: result.latencyMs,
      },
      provider,
      plan: subscription,
      modelMode: modelConfig?.modelKey || modelMode,
      selectedModel: modelConfig || null,
      modelOptions: modelOptions || buildPlanModelOptions(subscription),
      contextMeta: {
        maxContextTokens: promptBuild.maxContextTokens,
        trimContextTokens: promptBuild.trimContextTokens,
        summaryInserted: promptBuild.summaryInserted,
      },
    };
  }

  async function finalizeLlmJobFailure({
    jobId,
    startedAt,
    provider,
    subscription,
    requestId,
    userId,
    conversationId,
    promptKind,
    error,
  }) {
    logger.error('LLM gateway request failed', {
      requestId,
      userId,
      providerId: provider.id,
      error: error.message,
    });

    await updateLlmJob(jobId, {
      providerId: provider.id,
      status: 'failed',
      startedAt,
      finishedAt: new Date(),
      errorMessage: error.message,
    });

    await createUsageLog({
      requestId,
      userId,
      conversationId,
      providerId: provider.id,
      planId: subscription.plan_id,
      promptKind,
      status: 'failed',
      errorMessage: error.message,
    });
  }

  return { finalizeLlmJobSuccess, finalizeLlmJobFailure };
}

module.exports = { createLlmJobFinalizers };
