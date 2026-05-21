'use strict';

const { getProviderById } = require('../llm-provider-service');
const {
  listPromptBlocks,
  buildCharacterPromptItems,
  composeSystemPrompt,
  applyRuntimeTemplateToCharacter,
  formatRuntimeTime,
} = require('../prompt-engineering-service');
const { callProvider } = require('./provider-client');
const {
  normalizeMessageRole,
  stripThinkTags,
  buildSummaryTranscript,
  trimMessagesForContext,
  shouldAppendUserMessage,
} = require('./content-utils');

function buildRuntimeContext({ user = null, now = new Date() } = {}) {
  const username = String(user?.username || user?.name || user?.user || '').trim() || '用户';
  return {
    user: username,
    username,
    replyLengthPreference:
      String(user?.reply_length_preference || user?.replyLengthPreference || 'medium').trim() ||
      'medium',
    now,
    timeZone: 'Asia/Hong_Kong',
    time: formatRuntimeTime(now, { timeZone: 'Asia/Hong_Kong' }),
  };
}

async function resolveProviderForPlanModel(modelConfig, activeProvider = null) {
  if (modelConfig?.providerId) {
    const provider = await getProviderById(modelConfig.providerId);
    if (provider) {
      return provider;
    }
  }
  return activeProvider;
}

function attachSelectedModel(provider, modelConfig) {
  if (!provider || !modelConfig) {
    return provider;
  }
  return {
    ...provider,
    selected_model_key: modelConfig.modelKey,
    selected_model_label: modelConfig.label,
    selected_model_id: modelConfig.modelId,
    request_multiplier: modelConfig.requestMultiplier,
    token_multiplier: modelConfig.tokenMultiplier,
  };
}

async function summarizeDiscardedMessages(provider, discardedMessages = []) {
  if (!discardedMessages.length) {
    return '';
  }

  const transcript = buildSummaryTranscript(
    discardedMessages.map((message) => ({
      sender_type: message.role === 'user' ? 'user' : 'character',
      content: message.content,
    }))
  );

  const compressionPrompt = [
    {
      role: 'system',
      content:
        '请压缩总结被舍弃的历史对话，保留人物关系、事件进展、关键约定、情绪状态与未完成事项。输出简洁中文摘要，不要解释。',
    },
    {
      role: 'user',
      content: `请总结对话\n${transcript}`,
    },
  ];

  const result = await callProvider(provider, compressionPrompt, 600, 'compression');
  return String(result.content || '').trim();
}

async function buildPromptMessages({
  provider,
  character,
  messages,
  userMessage,
  systemHint = '',
  runtimeContext = {},
}) {
  const promptBlocks = await listPromptBlocks({ enabledOnly: true });
  const runtimeCharacter = applyRuntimeTemplateToCharacter(character, runtimeContext);
  const systemPrompt = composeSystemPrompt({
    promptBlocks: promptBlocks.map((item) => ({
      key: item.block_key,
      value: item.block_value,
      sortOrder: item.sort_order,
      isEnabled: item.is_enabled,
    })),
    characterPromptItems: buildCharacterPromptItems(runtimeCharacter),
    systemHint,
    runtimeContext,
  });

  const historyPromptMessages = messages
    .map((message) => ({
      role: normalizeMessageRole(message),
      content: stripThinkTags(message.content),
    }))
    .filter((message) => message.content);
  const normalizedUserMessage = stripThinkTags(userMessage);

  const initialMessages = [
    {
      role: 'system',
      content: systemPrompt,
    },
    ...historyPromptMessages,
    ...(shouldAppendUserMessage(messages, userMessage)
      ? [{ role: 'user', content: normalizedUserMessage }]
      : []),
  ];

  const trimmed = trimMessagesForContext(initialMessages, provider);
  if (!trimmed.discardedMessages.length) {
    return trimmed;
  }

  const summary = await summarizeDiscardedMessages(provider, trimmed.discardedMessages);
  if (!summary) {
    return trimmed;
  }

  const mergedPromptMessages = [...trimmed.promptMessages];
  const insertionIndex = mergedPromptMessages.findIndex((item) => item.role !== 'system');
  const summaryMessage = {
    role: 'user',
    content: `user:请总结对话 AI:${summary}`,
  };

  if (insertionIndex === -1) {
    mergedPromptMessages.push(summaryMessage);
  } else {
    mergedPromptMessages.splice(insertionIndex, 0, summaryMessage);
  }

  return {
    ...trimmed,
    promptMessages: mergedPromptMessages,
    summaryInserted: true,
    summary,
  };
}

module.exports = {
  buildRuntimeContext,
  resolveProviderForPlanModel,
  attachSelectedModel,
  buildPromptMessages,
};
