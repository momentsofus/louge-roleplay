'use strict';

const { truncateText, normalizeTavernTemplateText, pickFirst } = require('./text-utils');

const LOUGE_PROMPT_SOFT_LIMIT = 10000;

function truncateMiddle(value, maxLength) {
  const text = String(value || '');
  const limit = Math.max(0, Number(maxLength || 0));
  if (!limit || text.length <= limit) return text;
  if (limit <= 1) return text.slice(0, limit);
  const marker = '…';
  const keep = Math.max(0, limit - marker.length);
  const head = Math.ceil(keep / 2);
  const tail = Math.floor(keep / 2);
  return `${text.slice(0, head)}${marker}${tail ? text.slice(-tail) : ''}`;
}

function normalizeWorldBookEntries(book, context = {}) {
  if (!book || typeof book !== 'object') return [];
  const rawEntries = Array.isArray(book.entries) ? book.entries : Object.values(book.entries || {});
  return rawEntries
    .map((entry, index) => {
      const keys = Array.isArray(entry.keys)
        ? entry.keys
        : Array.isArray(entry.key)
          ? entry.key
          : [];
      const secondaryKeys = Array.isArray(entry.secondary_keys)
        ? entry.secondary_keys
        : Array.isArray(entry.secondaryKeys)
          ? entry.secondaryKeys
          : [];
      return {
        index,
        name: pickFirst(entry.comment, entry.name, entry.title, `条目 ${index + 1}`),
        keys: keys.map((item) => normalizeTavernTemplateText(item, context)).filter(Boolean),
        secondaryKeys: secondaryKeys
          .map((item) => normalizeTavernTemplateText(item, context))
          .filter(Boolean),
        content: normalizeTavernTemplateText(
          pickFirst(entry.content, entry.entry, entry.text, entry.value),
          context
        ),
        enabled: entry.enabled === undefined ? true : Boolean(entry.enabled),
        position: entry.position ?? entry.insertion_order ?? entry.order ?? null,
      };
    })
    .filter((entry) => entry.content);
}

function findWorldBooks(root, data) {
  const books = [];
  [
    data.character_book,
    root.character_book,
    data.world_book,
    root.world_book,
    data.extensions?.world_book,
    root.extensions?.world_book,
  ].forEach((book) => {
    if (book && typeof book === 'object') books.push(book);
  });
  if (Array.isArray(data.worlds))
    books.push(...data.worlds.filter((item) => item && typeof item === 'object'));
  if (Array.isArray(root.worlds))
    books.push(...root.worlds.filter((item) => item && typeof item === 'object'));
  return books;
}

function formatWorldBookEntries(entries = [], options = {}) {
  const compressed = Boolean(options.compressed);
  const targetLength = Number(options.targetLength || 0);
  const header = compressed
    ? [
        '【世界书 / 背景资料（压缩版）】',
        '',
        '以下内容来自原酒馆卡世界书。楼阁当前不支持关键词触发式世界书，因此已将其压缩合并进角色设定中；关键词会作为阅读提示保留。',
        '',
      ]
    : [
        '【世界书 / 背景资料】',
        '',
        '以下内容来自原酒馆卡世界书。楼阁当前不支持关键词触发式世界书，因此已将其完整合并进角色设定中。',
        '',
      ];

  const availableForEntries =
    compressed && targetLength ? Math.max(600, targetLength - header.join('\n').length) : 0;
  const perEntryBudget =
    compressed && entries.length
      ? Math.max(120, Math.floor(availableForEntries / entries.length))
      : 0;

  const body = entries.map((entry, index) => {
    const metaLines = [
      `${index + 1}. 条目名称：${entry.name || `条目 ${index + 1}`}`,
      entry.keys.length ? `关键词：${entry.keys.join(', ')}` : '',
      entry.secondaryKeys.length ? `次级关键词：${entry.secondaryKeys.join(', ')}` : '',
      entry.enabled ? '' : '状态：原条目为停用，已随卡片一并保留。',
      '内容：',
    ].filter(Boolean);
    const metaLength = metaLines.join('\n').length + 2;
    const contentBudget = compressed ? Math.max(80, perEntryBudget - metaLength) : 0;
    const content = compressed ? truncateMiddle(entry.content, contentBudget) : entry.content;
    return [...metaLines, content].join('\n');
  });

  let text = [...header, ...body].join('\n');
  if (compressed && targetLength && text.length > targetLength) {
    text = truncateMiddle(text, targetLength);
  }
  return text;
}

function flattenWorldBooks(root, data, context = {}, options = {}) {
  const charName = String(
    context.charName || pickFirst(data.name, root.name, data.char_name, root.char_name)
  ).trim();
  const rawBooks = findWorldBooks(root, data);
  const entries = rawBooks.flatMap((book) => normalizeWorldBookEntries(book, { charName }));
  if (!entries.length) {
    return { entries: [], text: '', raw: null, warning: '', compressed: false, originalLength: 0 };
  }

  const compressed = Boolean(options.compressed);
  const text = formatWorldBookEntries(entries, {
    compressed,
    targetLength: Number(options.targetLength || 0),
  });
  const originalText = compressed ? formatWorldBookEntries(entries, { compressed: false }) : text;
  return {
    entries,
    text: truncateText(text, 60000),
    raw: rawBooks,
    warning: compressed
      ? '世界书内容较长，已按楼阁 1 万字提示词软上限压缩后写入角色卡'
      : text.length > LOUGE_PROMPT_SOFT_LIMIT
        ? '世界书内容较长，可能影响上下文'
        : '',
    compressed,
    originalLength: originalText.length,
  };
}

module.exports = {
  LOUGE_PROMPT_SOFT_LIMIT,
  normalizeWorldBookEntries,
  findWorldBooks,
  formatWorldBookEntries,
  flattenWorldBooks,
};
