/**
 * @file src/services/ai-service.js
 * @description AI 回复生成服务。优先调用兼容 OpenAI 的接口，未配置时返回本地 fallback 文本。
 */

const config = require('../config');
const { applyRuntimeTemplateToCharacter, formatRuntimeTime } = require('./prompt-engineering-service');

const { stripThinkTags, shouldAppendUserMessage, callProvider } = require('./ai/provider-client');

async function generateReply({ character, messages, userMessage, systemHint = '', user = null }) {
  if (!config.openaiBaseUrl || !config.openaiApiKey || !config.openaiModel) {
    const runtimeContext = buildRuntimeContext({ user });
    const runtimeCharacter = applyRuntimeTemplateToCharacter(character, runtimeContext);
    return `${runtimeCharacter.name} 看着你，轻声说：我听见你说“${String(userMessage || '').slice(0, 120)}”。现在还没接上正式 AI 接口，所以我先陪你把网站流程跑通。`;
  }

  const promptMessages = buildPromptMessages({ character, messages, userMessage, systemHint, user });
  return callProvider(promptMessages);
}

function buildOptimizePromptMessages(userInput) {
  return [
    {
      role: 'system',
      content: [
        '你是“用户输入润色器”，不是聊天角色，也不是回复生成器。',
        '只把用户即将发送给角色的话润色得更清楚、更自然。',
        '只能输出润色后的用户输入本身；不要解释、不要加标题、不要加引号。',
        '必须保持第一人称/第二人称关系、原意、情绪、语气和信息量。',
        '不要代替角色回复，不要写 AI/助手/角色会说的话。',
        '不要续写剧情，不要增加新的动作、事实、承诺或设定。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: `原始用户输入：\n${String(userInput || '').trim()}`,
    },
  ];
}

async function optimizeUserInput({ character, messages, userInput, user = null }) {
  if (!config.openaiBaseUrl || !config.openaiApiKey || !config.openaiModel) {
    return String(userInput || '').trim();
  }

  return callProvider(buildOptimizePromptMessages(userInput));
}

module.exports = {
  generateReply,
  optimizeUserInput,
};
