/**
 * @file src/services/llm-gateway-service.js
 * @description 统一 LLM 调用入口：套餐、优先级、并发控制、provider 配置、用量记录。
 */

const logger = require('../lib/logger');
const {
  getActiveSubscriptionForUser,
  assertUserQuotaAvailable,
  getSubscriptionModelConfig,
  buildPlanModelOptions,
} = require('./plan-service');
const { getBillableRequestUnits, getBillableTokenUnits } = require('./model-entitlement-service');
const { consumeEntitlementsForUsage } = require('./entitlement-ledger-service');
const { getActiveProvider } = require('./llm-provider-service');
const { createLlmJob, updateLlmJob, createUsageLog } = require('./llm-usage-service');
const {
  DEFAULT_MAX_CONTEXT_TOKENS,
  DEFAULT_TRIM_CONTEXT_TOKENS,
  estimateTokens,
  estimatePromptTokens,
} = require('./llm-gateway/content-utils');
const {
  DEFAULT_MAX_GLOBAL_CONCURRENCY: MAX_GLOBAL_CONCURRENCY,
  createPriorityQueue,
} = require('./llm-gateway/priority-queue');
const { callProvider, callProviderStream } = require('./llm-gateway/provider-client');
const {
  buildRuntimeContext,
  resolveProviderForPlanModel,
  attachSelectedModel,
  buildPromptMessages,
} = require('./llm-gateway/prompt-builder');
const { createLlmJobFinalizers } = require('./llm-gateway/job-finalizer');
const { createInputOptimizer } = require('./llm-gateway/optimize-input');

const llmQueue = createPriorityQueue({ maxConcurrency: MAX_GLOBAL_CONCURRENCY, log: logger });

async function executeLlmRequest({
  requestId,
  userId,
  conversationId = null,
  character,
  messages,
  userMessage,
  systemHint = '',
  promptKind = 'chat',
  modelMode = 'standard',
  user = null,
}) {
  const subscription = await getActiveSubscriptionForUser(userId);
  if (!subscription) {
    throw new Error('User plan is not configured');
  }

  const rawModelMode = String(modelMode || '').trim();
  const modelOptions = buildPlanModelOptions(subscription);
  const modelConfig = getSubscriptionModelConfig(subscription, rawModelMode);
  if (rawModelMode && rawModelMode !== modelConfig.modelKey) {
    logger.warn('Requested LLM model mode is unavailable for plan; using fallback model', {
      requestId,
      userId,
      conversationId,
      requestedModelMode: rawModelMode,
      fallbackModelMode: modelConfig.modelKey,
    });
  }

  const provider = await resolveProviderForPlanModel(modelConfig, await getActiveProvider());
  if (!provider) {
    logger.warn('LLM provider unavailable; fallback reply generated', {
      requestId,
      userId,
      conversationId,
      promptKind,
    });
    const fallbackPromptMessages = [{ role: 'user', content: String(userMessage || '') }];
    return {
      content: `${character.name} 看着你，轻声说：我听见你说“${String(userMessage || '').slice(0, 120)}”。现在后台还没配置可用的 LLM provider，所以我先陪你把流程跑通。`,
      usage: {
        inputTokens: estimatePromptTokens(fallbackPromptMessages),
        outputTokens: estimateTokens(userMessage || ''),
        totalTokens:
          estimatePromptTokens(fallbackPromptMessages) + estimateTokens(userMessage || ''),
        totalCost: 0,
        latencyMs: 0,
      },
      provider: null,
      plan: subscription,
      modelMode: modelConfig?.modelKey || modelMode,
      selectedModel: modelConfig,
      modelOptions,
    };
  }

  const providerForRequest = attachSelectedModel(provider, modelConfig);

  const runtimeContext = buildRuntimeContext({ user });
  const promptBuild = await buildPromptMessages({
    provider: providerForRequest,
    character,
    messages,
    userMessage,
    systemHint,
    runtimeContext,
  });
  const promptMessages = promptBuild.promptMessages;
  const estimatedTokens =
    estimatePromptTokens(promptMessages) + Number(subscription.max_output_tokens || 0);
  const quotaCheck = await assertUserQuotaAvailable(userId, estimatedTokens, modelConfig);

  const jobId = await createLlmJob({
    requestId,
    userId,
    conversationId,
    providerId: providerForRequest.id,
    priority: Number(subscription.priority_weight || 0),
    status: 'queued',
    promptKind,
  });

  return {
    subscription,
    provider: providerForRequest,
    modelConfig,
    modelOptions,
    quotaCheck,
    promptBuild,
    promptMessages,
    jobId,
  };
}

const { finalizeLlmJobSuccess, finalizeLlmJobFailure } = createLlmJobFinalizers({
  logger,
  updateLlmJob,
  createUsageLog,
  consumeEntitlementsForUsage,
  getBillableRequestUnits,
  getBillableTokenUnits,
  buildPlanModelOptions,
});

async function executeLlmQueued(requestMeta, runner) {
  const prepared = await executeLlmRequest(requestMeta);
  if (!prepared.provider) {
    return prepared;
  }
  const { subscription, provider, modelConfig, modelOptions, promptBuild, promptMessages, jobId } =
    prepared;
  return llmQueue.enqueueWithPriority(
    async () => {
      const startedAt = new Date();
      await updateLlmJob(jobId, {
        providerId: provider.id,
        status: 'running',
        startedAt,
      });

      try {
        const result = await runner({ provider, promptMessages, subscription, promptBuild });
        return await finalizeLlmJobSuccess({
          jobId,
          startedAt,
          provider,
          subscription,
          requestId: requestMeta.requestId,
          userId: requestMeta.userId,
          conversationId: requestMeta.conversationId,
          promptKind: requestMeta.promptKind,
          result,
          modelMode: requestMeta.modelMode,
          modelConfig,
          modelOptions,
          promptBuild,
        });
      } catch (error) {
        await finalizeLlmJobFailure({
          jobId,
          startedAt,
          provider,
          subscription,
          requestId: requestMeta.requestId,
          userId: requestMeta.userId,
          conversationId: requestMeta.conversationId,
          promptKind: requestMeta.promptKind,
          error,
        });
        throw error;
      }
    },
    Number(subscription.priority_weight || 0)
  );
}

function resolveCallModelMode(provider, modelMode) {
  return provider?.selected_model_key || modelMode;
}

const { streamOptimizeUserInputViaGateway, optimizeUserInputViaGateway } = createInputOptimizer({
  executeLlmQueued,
  resolveCallModelMode,
});

async function generateReplyViaGateway({
  requestId,
  userId,
  conversationId = null,
  character,
  messages,
  userMessage,
  systemHint = '',
  promptKind = 'chat',
  modelMode = 'standard',
  signal = null,
  user = null,
}) {
  const result = await executeLlmQueued(
    {
      requestId,
      userId,
      conversationId,
      character,
      messages,
      userMessage,
      systemHint,
      promptKind,
      modelMode,
      user,
    },
    ({ provider, promptMessages, subscription }) =>
      callProvider(
        provider,
        promptMessages,
        subscription.max_output_tokens || 0,
        resolveCallModelMode(provider, modelMode),
        { signal }
      )
  );
  return result.content;
}

async function streamReplyViaGateway({
  requestId,
  userId,
  conversationId = null,
  character,
  messages,
  userMessage,
  systemHint = '',
  promptKind = 'chat',
  modelMode = 'standard',
  onDelta = null,
  signal = null,
  user = null,
}) {
  return executeLlmQueued(
    {
      requestId,
      userId,
      conversationId,
      character,
      messages,
      userMessage,
      systemHint,
      promptKind,
      modelMode,
      user,
    },
    ({ provider, promptMessages, subscription }) =>
      callProviderStream(
        provider,
        promptMessages,
        subscription.max_output_tokens || 0,
        resolveCallModelMode(provider, modelMode),
        { onDelta, signal }
      )
  );
}

async function getChatModelSelector(userId = null) {
  const subscription = userId ? await getActiveSubscriptionForUser(userId) : null;
  const activeProvider = await getActiveProvider();
  if (!activeProvider && !subscription) {
    return {
      provider: null,
      options: [],
      maxContextTokens: DEFAULT_MAX_CONTEXT_TOKENS,
      trimContextTokens: DEFAULT_TRIM_CONTEXT_TOKENS,
    };
  }

  const options = subscription ? buildPlanModelOptions(subscription) : [];
  return {
    provider: activeProvider,
    plan: subscription,
    options,
    maxContextTokens: Number(activeProvider?.max_context_tokens || DEFAULT_MAX_CONTEXT_TOKENS),
    trimContextTokens: Number(activeProvider?.trim_context_tokens || DEFAULT_TRIM_CONTEXT_TOKENS),
  };
}

function getLlmRuntimeQueueState() {
  return llmQueue.getState();
}

module.exports = {
  MAX_GLOBAL_CONCURRENCY,
  getLlmRuntimeQueueState,
  generateReplyViaGateway,
  streamReplyViaGateway,
  streamOptimizeUserInputViaGateway,
  optimizeUserInputViaGateway,
  getChatModelSelector,
};
