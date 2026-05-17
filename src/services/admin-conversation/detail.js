'use strict';

const { query } = require('../../lib/db');
const { normalizePositiveInteger, formatDateTime } = require('./utils');

async function getAdminConversationDetail(conversationId) {
  const id = normalizePositiveInteger(conversationId);
  if (!id) return null;

  const rows = await query(
    `SELECT
       c.*,
       u.username,
       u.nickname,
       ch.name AS character_name,
       ch.summary AS character_summary,
       ch.visibility AS character_visibility,
       (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
     FROM conversations c
     JOIN users u ON u.id = c.user_id
     JOIN characters ch ON ch.id = c.character_id
     WHERE c.id = ?
     LIMIT 1`,
    [id],
  );
  const conversation = rows[0] || null;
  if (!conversation) return null;

  const messages = await query(
    `SELECT
       id,
       sender_type,
       content,
       sequence_no,
       status,
       parent_message_id,
       branch_from_message_id,
       edited_from_message_id,
       prompt_kind,
       created_at,
       deleted_at,
       metadata_json
     FROM messages
     WHERE conversation_id = ?
     ORDER BY sequence_no ASC, id ASC`,
    [id],
  );

  return {
    conversation: {
      ...conversation,
      message_count: Number(conversation.message_count || 0),
      display_created_at: formatDateTime(conversation.created_at),
      display_updated_at: formatDateTime(conversation.updated_at),
      display_last_message_at: formatDateTime(conversation.last_message_at),
      display_deleted_at: formatDateTime(conversation.deleted_at),
    },
    messages: messages.map((message) => ({
      ...message,
      display_created_at: formatDateTime(message.created_at),
      display_deleted_at: formatDateTime(message.deleted_at),
    })),
  };
}


module.exports = { getAdminConversationDetail };
