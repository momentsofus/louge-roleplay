/**
 * @file src/services/prompt-engineering-service.js
 * @description 全局提示词片段、角色提示词片段与最终 system prompt 拼接。
 */

const { query } = require('../lib/db');

const {
  normalizePromptItems,
  parsePromptItemsFromForm,
  formatPromptSection,
  buildCharacterPromptItems,
  formatRuntimeTime,
  applyRuntimeTemplate,
  applyRuntimeTemplateToCharacter,
  buildReplyLengthInstruction,
  composeSystemPrompt,
  buildPromptPreview,
} = require('./prompt-engineering/prompt-compose');

async function listPromptBlocks(options = {}) {
  const whereClause = options.enabledOnly ? 'WHERE is_enabled = 1' : '';
  return query(
    `SELECT id, block_key, block_value, sort_order, is_enabled, created_at, updated_at
     FROM system_prompt_blocks
     ${whereClause}
     ORDER BY sort_order ASC, id ASC`
  );
}

async function createPromptBlock(payload) {
  const rows = await query(
    'SELECT COALESCE(MAX(sort_order), -1) AS max_sort FROM system_prompt_blocks'
  );
  const nextSortOrder = Number(rows[0]?.max_sort ?? -1) + 1;

  const result = await query(
    `INSERT INTO system_prompt_blocks (
      block_key, block_value, sort_order, is_enabled, created_at, updated_at
    ) VALUES (?, ?, ?, ?, NOW(), NOW())`,
    [
      String(payload.key || '').trim(),
      String(payload.value || '').trim(),
      payload.sortOrder === undefined ? nextSortOrder : Number(payload.sortOrder || 0),
      payload.isEnabled ? 1 : 0,
    ]
  );

  return result.insertId;
}

async function updatePromptBlock(blockId, payload) {
  await query(
    `UPDATE system_prompt_blocks
     SET block_key = ?,
         block_value = ?,
         sort_order = ?,
         is_enabled = ?,
         updated_at = NOW()
     WHERE id = ?`,
    [
      String(payload.key || '').trim(),
      String(payload.value || '').trim(),
      Number(payload.sortOrder || 0),
      payload.isEnabled ? 1 : 0,
      blockId,
    ]
  );
}

async function reorderPromptBlocks(blockIds = []) {
  const normalizedIds = Array.from(
    new Set((blockIds || []).map((id) => Number(id)).filter((id) => id > 0))
  );
  for (let index = 0; index < normalizedIds.length; index += 1) {
    await query(
      `UPDATE system_prompt_blocks
       SET sort_order = ?, updated_at = NOW()
       WHERE id = ?`,
      [index, normalizedIds[index]]
    );
  }
}

async function deletePromptBlock(blockId) {
  await query('DELETE FROM system_prompt_blocks WHERE id = ?', [blockId]);
}

module.exports = {
  normalizePromptItems,
  parsePromptItemsFromForm,
  formatPromptSection,
  buildCharacterPromptItems,
  formatRuntimeTime,
  applyRuntimeTemplate,
  applyRuntimeTemplateToCharacter,
  buildReplyLengthInstruction,
  composeSystemPrompt,
  buildPromptPreview,
  listPromptBlocks,
  createPromptBlock,
  updatePromptBlock,
  reorderPromptBlocks,
  deletePromptBlock,
};
