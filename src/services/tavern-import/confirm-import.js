'use strict';

const { withTransaction } = require('../../lib/db');
const { setCharacterTags } = require('../character-tag-service');
const { normalizeImportItemForInsert } = require('./confirm-payload');

async function confirmTavernImport(adminUserId, submittedItems = []) {
  const items = (Array.isArray(submittedItems) ? submittedItems : [])
    .filter((item) => item && item.ok !== false && item.selected !== false)
    .map(normalizeImportItemForInsert);

  if (!items.length) {
    return {
      batchId: null,
      total: 0,
      successCount: 0,
      failedCount: 0,
      skippedCount: 0,
      message: '没有选中的可导入角色。',
    };
  }

  return withTransaction(async (conn) => {
    const [batchResult] = await conn.execute(
      `INSERT INTO import_batches (admin_user_id, total_count, success_count, failed_count, skipped_count, status, options_json, created_at, updated_at)
       VALUES (?, ?, 0, 0, 0, 'processing', ?, NOW(), NOW())`,
      [adminUserId, items.length, JSON.stringify({ source: 'admin-tavern-batch' })]
    );
    const batchId = Number(batchResult.insertId);
    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (const item of items) {
      try {
        let characterId = null;
        let itemStatus = 'success';
        const errorMessage = '';
        if (item.duplicateId && item.duplicateAction === 'skip') {
          itemStatus = 'skipped';
          skippedCount += 1;
        } else if (item.duplicateId && item.duplicateAction === 'overwrite') {
          await conn.execute(
            `UPDATE characters
             SET name = ?, summary = ?, personality = ?, first_message = ?, prompt_profile_json = ?, visibility = ?, is_nsfw = ?,
                 avatar_image_path = avatar_image_path, source_type = 'tavern', source_format = ?, source_file_name = ?, source_file_hash = ?, source_card_json = ?, imported_world_book_json = ?,
                 flattened_world_book_text = ?, import_batch_id = ?, updated_at = NOW()
             WHERE id = ?`,
            [
              item.name,
              item.summary,
              item.personality,
              item.firstMessage,
              JSON.stringify(item.promptProfileItems),
              item.visibility,
              item.isNsfw ? 1 : 0,
              item.sourceFormat,
              item.fileName,
              item.fileHash,
              JSON.stringify(item.sourceCardJson),
              item.importedWorldBookJson ? JSON.stringify(item.importedWorldBookJson) : null,
              item.flattenedWorldBookText || null,
              batchId,
              item.duplicateId,
            ]
          );
          characterId = item.duplicateId;
          await setCharacterTags(characterId, item.tags, conn);
          successCount += 1;
        } else {
          const [insertResult] = await conn.execute(
            `INSERT INTO characters (
               user_id, name, summary, personality, first_message, prompt_profile_json, visibility,
               avatar_image_path, background_image_path, status, is_nsfw, source_type, source_format, source_file_name, source_file_hash,
               source_card_json, imported_world_book_json, flattened_world_book_text, import_batch_id, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'published', ?, 'tavern', ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [
              adminUserId,
              item.name,
              item.summary,
              item.personality,
              item.firstMessage,
              JSON.stringify(item.promptProfileItems),
              item.visibility,
              null,
              item.isNsfw ? 1 : 0,
              item.sourceFormat,
              item.fileName,
              item.fileHash,
              JSON.stringify(item.sourceCardJson),
              item.importedWorldBookJson ? JSON.stringify(item.importedWorldBookJson) : null,
              item.flattenedWorldBookText || null,
              batchId,
            ]
          );
          characterId = Number(insertResult.insertId);
          await setCharacterTags(characterId, item.tags, conn);
          successCount += 1;
        }

        await conn.execute(
          `INSERT INTO import_items (batch_id, file_name, file_hash, status, error_message, parsed_role_name, created_role_id, raw_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [
            batchId,
            item.fileName,
            item.fileHash,
            itemStatus,
            errorMessage,
            item.name,
            characterId,
            JSON.stringify(item.sourceCardJson),
          ]
        );
      } catch (error) {
        failedCount += 1;
        await conn.execute(
          `INSERT INTO import_items (batch_id, file_name, file_hash, status, error_message, parsed_role_name, created_role_id, raw_json, created_at)
           VALUES (?, ?, ?, 'failed', ?, ?, NULL, ?, NOW())`,
          [
            batchId,
            item.fileName,
            item.fileHash,
            String(error.message || '导入失败').slice(0, 1000),
            item.name,
            JSON.stringify(item.sourceCardJson),
          ]
        );
      }
    }

    await conn.execute(
      `UPDATE import_batches SET success_count = ?, failed_count = ?, skipped_count = ?, status = ?, updated_at = NOW() WHERE id = ?`,
      [successCount, failedCount, skippedCount, failedCount > 0 ? 'partial' : 'completed', batchId]
    );

    return { batchId, total: items.length, successCount, failedCount, skippedCount };
  });
}

module.exports = { confirmTavernImport };
