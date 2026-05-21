/**
 * @file src/services/admin-character-service.js
 * @description 管理后台全局角色卡查询、禁用、删除与关联对话入口服务。
 */

'use strict';

const { query, withTransaction, getDbType } = require('../lib/db');
const { invalidatePublicCharacterCache } = require('./character/public-character-cache');
const { deleteStoredImageIfOwned } = require('./upload-service');
const { attachTagsToCharacters } = require('./character-tag-service');
const { getAdminCharacterDetail } = require('./admin-character/detail');

const {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  VALID_STATUSES,
  normalizePositiveInteger,
  trimPreview,
  formatDateTime,
  buildCharacterWhere,
} = require('./admin-character/utils');
async function listCharacterFilterUsers() {
  const users = await query(
    `SELECT u.id, u.username, u.nickname, COUNT(c.id) AS character_count
     FROM users u
     JOIN characters c ON c.user_id = u.id
     GROUP BY u.id, u.username, u.nickname
     ORDER BY MAX(c.updated_at) DESC, u.id DESC
     LIMIT 300`
  );

  return users.map((user) => ({
    id: Number(user.id),
    label: user.nickname ? `${user.username}（${user.nickname}）` : user.username,
    count: Number(user.character_count || 0),
  }));
}

async function getCharacterFilterStats(options = {}) {
  const { whereSql, params } = buildCharacterWhere(options);
  const rows = await query(
    `SELECT
       COUNT(*) AS total_characters,
       COALESCE(SUM((SELECT COUNT(*) FROM conversations conv WHERE conv.character_id = c.id)), 0) AS total_conversations,
       COALESCE(SUM((SELECT COUNT(*) FROM conversations conv WHERE conv.character_id = c.id AND conv.status <> 'deleted')), 0) AS active_conversations,
       COALESCE(SUM((SELECT COUNT(*) FROM character_likes cl WHERE cl.character_id = c.id)), 0) AS total_likes,
       COALESCE(SUM((SELECT COUNT(*) FROM character_comments cc WHERE cc.character_id = c.id AND cc.status = 'visible')), 0) AS total_comments,
       COALESCE(SUM((SELECT COUNT(*) FROM character_usage_events cue WHERE cue.character_id = c.id)), 0) AS total_usage_events
     FROM characters c
     JOIN users u ON u.id = c.user_id
     ${whereSql}`,
    params
  );
  const row = rows[0] || {};
  return {
    totalCharacters: Number(row.total_characters || 0),
    totalConversations: Number(row.total_conversations || 0),
    activeConversations: Number(row.active_conversations || 0),
    totalLikes: Number(row.total_likes || 0),
    totalComments: Number(row.total_comments || 0),
    totalUsageEvents: Number(row.total_usage_events || 0),
  };
}

async function listAdminCharacters(options = {}) {
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number(options.pageSize || DEFAULT_PAGE_SIZE))
  );
  const requestedPage = Math.max(1, Number(options.page || 1));
  const { whereSql, params, normalized } = buildCharacterWhere(options);

  const countRows = await query(
    `SELECT COUNT(*) AS total
     FROM characters c
     JOIN users u ON u.id = c.user_id
     ${whereSql}`,
    params
  );
  const total = Number(countRows[0]?.total || 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * pageSize;

  const rows = await query(
    `SELECT
       c.id,
       c.user_id,
       c.name,
       c.summary,
       c.personality,
       c.first_message,
       c.visibility,
       c.status,
       c.is_nsfw,
       c.created_at,
       c.updated_at,
       u.username,
       u.nickname,
       (SELECT COUNT(*) FROM conversations conv WHERE conv.character_id = c.id) AS conversation_count,
       (SELECT COUNT(*) FROM conversations conv WHERE conv.character_id = c.id AND conv.status <> 'deleted') AS active_conversation_count,
       COALESCE(c.like_count, 0) AS like_count,
       COALESCE(c.comment_count, 0) AS comment_count,
       COALESCE(c.usage_count, 0) AS usage_count,
       (SELECT MAX(conv.updated_at) FROM conversations conv WHERE conv.character_id = c.id) AS latest_conversation_at
     FROM characters c
     JOIN users u ON u.id = c.user_id
     ${whereSql}
     ORDER BY c.updated_at DESC, c.id DESC
     LIMIT ${Number(pageSize)} OFFSET ${Number(offset)}`,
    params
  );

  const [filterUsers, stats] = await Promise.all([
    listCharacterFilterUsers(),
    getCharacterFilterStats(options),
  ]);

  const rowsWithTags = await attachTagsToCharacters(rows);

  return {
    characters: rowsWithTags.map((row) => ({
      ...row,
      id: Number(row.id),
      user_id: Number(row.user_id),
      conversation_count: Number(row.conversation_count || 0),
      active_conversation_count: Number(row.active_conversation_count || 0),
      like_count: Number(row.like_count || 0),
      comment_count: Number(row.comment_count || 0),
      usage_count: Number(row.usage_count || 0),
      summary_preview: trimPreview(row.summary || row.personality || row.first_message || ''),
      display_created_at: formatDateTime(row.created_at),
      display_updated_at: formatDateTime(row.updated_at),
      display_latest_conversation_at: formatDateTime(row.latest_conversation_at),
    })),
    total,
    page,
    pageSize,
    totalPages,
    stats: {
      ...stats,
      totalCharacters: total,
    },
    filters: normalized,
    filterOptions: { users: filterUsers },
  };
}

async function getAdminCharacterById(characterId) {
  const id = normalizePositiveInteger(characterId);
  if (!id) return null;
  const rows = await query(
    `SELECT c.*, u.username, u.nickname
     FROM characters c
     JOIN users u ON u.id = c.user_id
     WHERE c.id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

async function updateAdminCharacterStatus(characterId, status) {
  const id = normalizePositiveInteger(characterId);
  const normalizedStatus = String(status || '').trim();
  if (!id || !VALID_STATUSES.has(normalizedStatus)) {
    return false;
  }
  const result = await query('UPDATE characters SET status = ?, updated_at = NOW() WHERE id = ?', [
    normalizedStatus,
    id,
  ]);
  if (Number(result.affectedRows || 0) > 0) {
    await invalidatePublicCharacterCache('admin-character-status-updated');
    return true;
  }
  return false;
}

async function deleteAdminCharacter(characterId) {
  const id = normalizePositiveInteger(characterId);
  if (!id) return { deleted: false, reason: 'invalid-id' };

  let imagePaths = { avatarImagePath: null, backgroundImagePath: null };

  const result = await withTransaction(async (conn) => {
    const [characterRows] = await conn.execute(
      'SELECT id, avatar_image_path, background_image_path FROM characters WHERE id = ? LIMIT 1',
      [id]
    );
    if (!characterRows.length) {
      return { deleted: false, reason: 'not-found' };
    }

    imagePaths = {
      avatarImagePath: characterRows[0].avatar_image_path || null,
      backgroundImagePath: characterRows[0].background_image_path || null,
    };

    const [conversationRows] = await conn.execute(
      'SELECT id FROM conversations WHERE character_id = ?',
      [id]
    );
    const conversationIds = conversationRows
      .map((row) => Number(row.id))
      .filter((value) => value > 0);

    if (conversationIds.length) {
      const placeholders = conversationIds.map(() => '?').join(',');
      await conn.execute(
        `DELETE FROM messages WHERE conversation_id IN (${placeholders})`,
        conversationIds
      );
      await conn.execute(
        `DELETE FROM llm_usage_logs WHERE conversation_id IN (${placeholders})`,
        conversationIds
      );
      await conn.execute(
        `DELETE FROM conversations WHERE id IN (${placeholders})`,
        conversationIds
      );
    }

    await conn.execute('DELETE FROM character_likes WHERE character_id = ?', [id]);
    await conn.execute('DELETE FROM character_comments WHERE character_id = ?', [id]);
    await conn.execute('DELETE FROM character_usage_events WHERE character_id = ?', [id]);
    await conn.execute('DELETE FROM character_tags WHERE character_id = ?', [id]);
    const [result] = await conn.execute('DELETE FROM characters WHERE id = ?', [id]);

    return {
      deleted: Number(result?.affectedRows || 0) > 0,
      deletedConversations: conversationIds.length,
    };
  });

  if (result.deleted) {
    await invalidatePublicCharacterCache('admin-character-deleted');
    deleteStoredImageIfOwned(imagePaths.avatarImagePath);
    deleteStoredImageIfOwned(imagePaths.backgroundImagePath);
  }

  return result;
}

async function ensureCharactersStatusEnumSupportsBlocked() {
  if (getDbType() !== 'mysql') {
    return false;
  }
  await query(
    `ALTER TABLE \`characters\`
     MODIFY COLUMN \`status\`
       ENUM('draft','published','blocked')
       NOT NULL DEFAULT 'published'`
  );
  return true;
}

module.exports = {
  deleteAdminCharacter,
  ensureCharactersStatusEnumSupportsBlocked,
  getAdminCharacterDetail,
  getAdminCharacterById,
  listAdminCharacters,
  getCharacterFilterStats,
  updateAdminCharacterStatus,
};
