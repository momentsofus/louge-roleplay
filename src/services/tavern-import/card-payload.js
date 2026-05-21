/**
 * @file src/services/tavern-import/card-payload.js
 * @description Normalize Tavern card JSON into Louge character fields and prompt items.
 */

'use strict';

const { parseTagInput } = require('../character-tag-service');
const { clampCharacterField } = require('../../constants/character-limits');
const { MAX_TEXT_FIELD } = require('./constants');
const {
  truncateText,
  normalizeExtensions,
  pickFirst,
  normalizeTavernTemplateText,
  joinSections,
} = require('./text-utils');

const {
  LOUGE_PROMPT_SOFT_LIMIT,
  normalizeWorldBookEntries,
  findWorldBooks,
  flattenWorldBooks,
} = require('./world-book');
const MAX_PROMPT_ITEM_VALUE_LENGTH = MAX_TEXT_FIELD;

function createPromptItem(key, value, sortOrder, context = {}, options = {}) {
  const maxLength = Number(options.maxLength || MAX_PROMPT_ITEM_VALUE_LENGTH);
  const normalizedValue = truncateText(normalizeTavernTemplateText(value, context), maxLength);
  if (!normalizedValue) return null;
  return { key: clampCharacterField(key), value: normalizedValue, sortOrder, isEnabled: true };
}

function estimatePromptItemsLength(items = []) {
  return (Array.isArray(items) ? items : [])
    .filter(Boolean)
    .reduce(
      (total, item) => total + String(item.key || '').length + String(item.value || '').length + 8,
      0
    );
}

function normalizeAlternateGreetings(root, data, context = {}) {
  const candidates = [
    data.alternate_greetings,
    data.alternateGreetings,
    root.alternate_greetings,
    root.alternateGreetings,
    data.extensions?.alternate_greetings,
    data.extensions?.alternateGreetings,
    root.extensions?.alternate_greetings,
    root.extensions?.alternateGreetings,
  ];
  const greetings = [];
  candidates.forEach((candidate) => {
    if (Array.isArray(candidate)) greetings.push(...candidate);
    else if (typeof candidate === 'string') greetings.push(candidate);
  });
  return greetings
    .map((item) => normalizeTavernTemplateText(item, context))
    .filter(Boolean)
    .slice(0, 8);
}

function collectTagsFromCard(root, data) {
  const tags = [];
  const candidates = [data.tags, root.tags, data.extensions?.tags, root.extensions?.tags];
  candidates.forEach((candidate) => {
    if (Array.isArray(candidate)) tags.push(...candidate);
    else if (typeof candidate === 'string') tags.push(...candidate.split(/[，,\n]/g));
  });
  return parseTagInput(tags);
}

function normalizeCardPayload(cardJson) {
  const root = cardJson && typeof cardJson === 'object' ? cardJson : {};
  const data = root.data && typeof root.data === 'object' ? root.data : root;
  const extensions = normalizeExtensions(data.extensions || root.extensions);
  const name = clampCharacterField(pickFirst(data.name, root.name, data.char_name, root.char_name));
  const templateContext = { charName: name };
  const description = normalizeTavernTemplateText(
    pickFirst(data.description, root.description, data.personality, root.personality),
    templateContext
  );
  const personality = normalizeTavernTemplateText(
    pickFirst(data.personality, root.personality),
    templateContext
  );
  const scenario = normalizeTavernTemplateText(
    pickFirst(data.scenario, root.scenario),
    templateContext
  );
  const mesExample = normalizeTavernTemplateText(
    pickFirst(data.mes_example, root.mes_example, data.example_dialogue, root.example_dialogue),
    templateContext
  );
  const creatorNotes = normalizeTavernTemplateText(
    pickFirst(data.creator_notes, root.creator_notes, data.creatorcomment, root.creatorcomment),
    templateContext
  );
  const systemPrompt = normalizeTavernTemplateText(
    pickFirst(data.system_prompt, root.system_prompt, extensions.system_prompt),
    templateContext
  );
  const postHistory = normalizeTavernTemplateText(
    pickFirst(
      data.post_history_instructions,
      root.post_history_instructions,
      extensions.post_history_instructions
    ),
    templateContext
  );
  const firstMessage = normalizeTavernTemplateText(
    pickFirst(data.first_mes, root.first_mes, data.first_message, root.first_message),
    templateContext
  );
  const alternateGreetings = normalizeAlternateGreetings(root, data, templateContext);
  const summary = clampCharacterField(pickFirst(data.summary, root.summary, description));

  const basePromptItems = [
    createPromptItem('角色名', name, 0, templateContext),
    createPromptItem('角色简介', summary, 1, templateContext),
    createPromptItem('角色设定', description, 2, templateContext),
    createPromptItem('性格与行为', personality || description, 3, templateContext),
    createPromptItem('当前场景', scenario, 4, templateContext),
    createPromptItem('示例对话', mesExample, 5, templateContext),
    createPromptItem('系统提示词', systemPrompt, 6, templateContext),
    createPromptItem('后历史指令', postHistory, 7, templateContext),
    createPromptItem('创作者备注', creatorNotes, 8, templateContext),
    alternateGreetings.length
      ? createPromptItem(
          '备用开场白',
          alternateGreetings.map((item, index) => `${index + 1}. ${item}`).join('\n\n'),
          9,
          templateContext
        )
      : null,
  ].filter(Boolean);

  let worldBook = flattenWorldBooks(root, data, templateContext);
  let worldBookItem = createPromptItem('世界书 / 背景资料', worldBook.text, 10, templateContext);
  const projectedPromptLength = estimatePromptItemsLength([...basePromptItems, worldBookItem]);
  if (worldBook.text && projectedPromptLength > LOUGE_PROMPT_SOFT_LIMIT) {
    const baseLength = estimatePromptItemsLength(basePromptItems);
    const worldBookBudget = Math.max(1200, LOUGE_PROMPT_SOFT_LIMIT - baseLength - 120);
    worldBook = flattenWorldBooks(root, data, templateContext, {
      compressed: true,
      targetLength: worldBookBudget,
    });
    worldBookItem = createPromptItem(
      '世界书 / 背景资料（压缩）',
      worldBook.text,
      10,
      templateContext,
      { maxLength: Math.max(worldBookBudget, 1200) }
    );
  }

  const promptItems = [...basePromptItems, worldBookItem].filter(Boolean);
  const finalPromptLength = estimatePromptItemsLength(promptItems);
  const personalityWithWorldBook = joinSections([personality || description, worldBook.text]);

  return {
    name: clampCharacterField(name),
    summary: summary || `${clampCharacterField(name) || '未命名角色'} · 酒馆卡导入`,
    personality: clampCharacterField(personalityWithWorldBook),
    firstMessage: clampCharacterField(firstMessage),
    promptProfileItems: promptItems,
    tags: collectTagsFromCard(root, data),
    sourceFormat: String(
      root.spec || root.spec_version || data.spec || data.spec_version || 'tavern-card'
    ).slice(0, 80),
    sourceCardJson: root,
    importedWorldBookJson: worldBook.raw,
    flattenedWorldBookText: worldBook.text,
    promptStats: {
      promptItemCount: promptItems.length,
      promptTextLength: finalPromptLength,
      worldBookEntryCount: worldBook.entries.length,
      worldBookOriginalLength: worldBook.originalLength,
      worldBookCompressed: worldBook.compressed,
      alternateGreetingCount: alternateGreetings.length,
      hasFirstMessage: Boolean(firstMessage),
    },
    warnings: [
      worldBook.warning,
      finalPromptLength > LOUGE_PROMPT_SOFT_LIMIT ? '压缩后提示词仍超过 1 万字，请人工复核' : '',
      name ? '' : '缺少角色名称，请手动填写',
    ].filter(Boolean),
  };
}

module.exports = {
  normalizeCardPayload,
  normalizeAlternateGreetings,
  collectTagsFromCard,
  normalizeWorldBookEntries,
  findWorldBooks,
  flattenWorldBooks,
  createPromptItem,
  estimatePromptItemsLength,
  LOUGE_PROMPT_SOFT_LIMIT,
};
