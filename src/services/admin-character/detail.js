'use strict';

const { query } = require('../../lib/db');
const { getCharacterTags } = require('../character-tag-service');
const { normalizePositiveInteger, formatDateTime } = require('./utils');

function parsePromptProfileItems(value) {
  if (!value) return [];
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value || '[]');
    } catch (_) {
      return [];
    }
  }
  const items = Array.isArray(parsed) ? parsed : [parsed];
  return items
    .map((item, index) => ({
      key: String(item?.key || '').trim(),
      value: String(item?.value || '').trim(),
      isEnabled:
        item?.isEnabled === undefined
          ? Boolean(Number(item?.is_enabled ?? 1))
          : Boolean(item.isEnabled),
      sortOrder: Number(item?.sortOrder ?? item?.sort_order ?? index),
    }))
    .filter((item) => item.key || item.value)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

async function getAdminCharacterDetail(characterId) {
  const id = normalizePositiveInteger(characterId);
  if (!id) return null;

  const rows = await query(
    `SELECT
       c.*,
       u.username,
       u.nickname,
       (SELECT COUNT(*) FROM conversations conv WHERE conv.character_id = c.id) AS conversation_count,
       (SELECT COUNT(*) FROM conversations conv WHERE conv.character_id = c.id AND conv.status <> 'deleted') AS active_conversation_count,
       (SELECT COUNT(*) FROM conversations conv WHERE conv.character_id = c.id AND conv.status = 'deleted') AS deleted_conversation_count,
       (SELECT COUNT(*) FROM messages m JOIN conversations conv ON conv.id = m.conversation_id WHERE conv.character_id = c.id) AS message_count,
       COALESCE(c.like_count, 0) AS like_count,
       COALESCE(c.comment_count, 0) AS comment_count,
       COALESCE(c.usage_count, 0) AS usage_count,
       (SELECT MAX(conv.updated_at) FROM conversations conv WHERE conv.character_id = c.id) AS latest_conversation_at
     FROM characters c
     JOIN users u ON u.id = c.user_id
     WHERE c.id = ?
     LIMIT 1`,
    [id]
  );
  const row = rows[0];
  if (!row) return null;

  const recentConversations = await query(
    `SELECT conv.id, conv.title, conv.status, conv.created_at, conv.updated_at, conv.last_message_at, u.username, u.nickname,
            (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = conv.id) AS message_count
     FROM conversations conv
     JOIN users u ON u.id = conv.user_id
     WHERE conv.character_id = ?
     ORDER BY conv.updated_at DESC, conv.id DESC
     LIMIT 12`,
    [id]
  );

  const recentComments = await query(
    `SELECT cc.id, cc.body, cc.status, cc.created_at, cc.updated_at, u.username, u.nickname
     FROM character_comments cc
     JOIN users u ON u.id = cc.user_id
     WHERE cc.character_id = ?
     ORDER BY cc.created_at DESC, cc.id DESC
     LIMIT 12`,
    [id]
  );

  const character = {
    ...row,
    id: Number(row.id),
    user_id: Number(row.user_id),
    conversation_count: Number(row.conversation_count || 0),
    active_conversation_count: Number(row.active_conversation_count || 0),
    deleted_conversation_count: Number(row.deleted_conversation_count || 0),
    message_count: Number(row.message_count || 0),
    like_count: Number(row.like_count || 0),
    comment_count: Number(row.comment_count || 0),
    usage_count: Number(row.usage_count || 0),
    prompt_profile_items: parsePromptProfileItems(row.prompt_profile_json),
    tags: await getCharacterTags(row.id),
    display_created_at: formatDateTime(row.created_at),
    display_updated_at: formatDateTime(row.updated_at),
    display_latest_conversation_at: formatDateTime(row.latest_conversation_at),
  };

  return {
    character,
    recentConversations: recentConversations.map((conversation) => ({
      ...conversation,
      id: Number(conversation.id),
      message_count: Number(conversation.message_count || 0),
      display_created_at: formatDateTime(conversation.created_at),
      display_updated_at: formatDateTime(conversation.updated_at),
      display_last_message_at: formatDateTime(conversation.last_message_at),
    })),
    recentComments: recentComments.map((comment) => ({
      ...comment,
      id: Number(comment.id),
      display_created_at: formatDateTime(comment.created_at),
      display_updated_at: formatDateTime(comment.updated_at),
    })),
  };
}

module.exports = { getAdminCharacterDetail };
