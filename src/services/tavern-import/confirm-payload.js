'use strict';

const { parseTagInput } = require('../character-tag-service');
const { MAX_CHARACTER_FIELD_LENGTH, clampCharacterField } = require('../../constants/character-limits');
const { truncateText, safeJsonParse } = require('./text-utils');

function parseConfirmPayload(body = {}) {
  const raw = String(body.itemsJson || body.adjustmentsJson || '[]');
  const parsed = safeJsonParse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

function normalizeImportItemForInsert(item = {}) {
  const parsed = item.parsed || {};
  const name = clampCharacterField(item.name || parsed.name) || '未命名角色';
  return {
    fileName: truncateText(item.fileName, 255, { decodeEscapes: false }),
    fileHash: truncateText(item.fileHash, 64, { decodeEscapes: false }),
    name,
    summary: clampCharacterField(item.summary || parsed.summary || `${name} · 酒馆卡导入`),
    personality: clampCharacterField(item.personality || parsed.personality || ''),
    firstMessage: clampCharacterField(item.firstMessage || parsed.firstMessage || ''),
    promptProfileItems: Array.isArray(parsed.promptProfileItems) ? parsed.promptProfileItems : [],
    tags: parseTagInput(item.tags || parsed.tags || []),
    visibility: String(item.visibility || 'public') === 'private' ? 'private' : 'public',
    isNsfw: Boolean(item.isNsfw),
    duplicateAction: ['skip', 'copy', 'overwrite'].includes(String(item.duplicateAction || 'copy')) ? String(item.duplicateAction || 'copy') : 'copy',
    duplicateId: Number(item.duplicate?.id || item.duplicateId || 0) || null,
    avatarPreviewDataUrl: '',
    sourceFormat: truncateText(parsed.sourceFormat || 'tavern-card', 80, { decodeEscapes: false }),
    sourceCardJson: parsed.sourceCardJson || null,
    importedWorldBookJson: parsed.importedWorldBookJson || null,
    flattenedWorldBookText: truncateText(parsed.flattenedWorldBookText || '', 60000),
  };
}

function buildConfirmItemsFromPreview(previewItems = [], body = {}) {
  const adjustments = parseConfirmPayload({ itemsJson: body.adjustmentsJson || body.itemsJson || '[]' });
  const byIndex = new Map(adjustments.map((item) => [Number(item.index), item]));
  return (Array.isArray(previewItems) ? previewItems : []).map((previewItem, index) => {
    const patch = byIndex.get(Number(previewItem.index ?? index)) || {};
    return {
      ...previewItem,
      selected: Boolean(patch.selected),
      name: patch.name,
      summary: patch.summary,
      tags: patch.tags,
      visibility: patch.visibility,
      isNsfw: Boolean(patch.isNsfw),
      duplicateAction: patch.duplicateAction,
      duplicateId: Number(patch.duplicateId || previewItem.duplicate?.id || 0) || null,
      avatarPreviewDataUrl: '',
    };
  });
}


module.exports = { parseConfirmPayload, normalizeImportItemForInsert, buildConfirmItemsFromPreview };
