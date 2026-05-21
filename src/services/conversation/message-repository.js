'use strict';

const { query, withTransaction } = require('../../lib/db');
const { normalizeMessagePromptKind } = require('./validators');
const {
  invalidateConversationCache,
  readMessageListCache,
  writeMessageListCache,
  readMessageCountCache,
  writeMessageCountCache,
} = require('./cache');

async function fetchMessagesFromDatabase(conversationId, options = {}) {
  const includeDeleted = options.includeDeleted === true;
  const extraWhere = options.extraWhere || '';
  const extraParams = Array.isArray(options.extraParams) ? options.extraParams : [];
  const orderAndLimit = options.orderAndLimit || ' ORDER BY sequence_no ASC, id ASC';

  return query(
    `SELECT
       id,
       conversation_id,
       sender_type,
       content,
       sequence_no,
       status,
       created_at,
       parent_message_id,
       branch_from_message_id,
       edited_from_message_id,
       prompt_kind,
       metadata_json,
       deleted_at
     FROM messages
     WHERE conversation_id = ?${includeDeleted ? '' : ' AND deleted_at IS NULL'}${extraWhere}${orderAndLimit}`,
    [conversationId, ...extraParams]
  );
}

async function listMessages(conversationId) {
  const cached = await readMessageListCache(conversationId);
  if (cached) return cached;

  const rows = await fetchMessagesFromDatabase(conversationId);
  await writeMessageListCache(conversationId, rows);
  return rows;
}

async function getMessageById(conversationId, messageId) {
  const rows = await fetchMessagesFromDatabase(conversationId, {
    extraWhere: ' AND id = ?',
    extraParams: [messageId],
  });
  return rows[0] || null;
}

async function getLatestMessage(conversationId) {
  const rows = await fetchMessagesFromDatabase(conversationId, {
    orderAndLimit: ' ORDER BY sequence_no DESC, id DESC LIMIT 1',
  });
  return rows[0] || null;
}

async function getConversationMessageCount(conversationId) {
  const cached = await readMessageCountCache(conversationId);
  if (cached !== null) return cached;

  const rows = await query(
    'SELECT COUNT(*) AS messageCount FROM messages WHERE conversation_id = ? AND deleted_at IS NULL',
    [conversationId]
  );
  const count = Number(rows[0]?.messageCount || 0);
  await writeMessageCountCache(conversationId, count);
  return count;
}

async function addMessage(options) {
  const seqRows = await query(
    'SELECT COALESCE(MAX(sequence_no), 0) AS maxSeq FROM messages WHERE conversation_id = ?',
    [options.conversationId]
  );
  const nextSequence = Number(seqRows[0].maxSeq || 0) + 1;

  const result = await query(
    `INSERT INTO messages (
      conversation_id,
      sender_type,
      content,
      sequence_no,
      status,
      created_at,
      parent_message_id,
      branch_from_message_id,
      edited_from_message_id,
      prompt_kind,
      metadata_json
    ) VALUES (?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?)`,
    [
      options.conversationId,
      options.senderType,
      options.content,
      nextSequence,
      options.status || 'success',
      options.parentMessageId || null,
      options.branchFromMessageId || null,
      options.editedFromMessageId || null,
      normalizeMessagePromptKind(options.promptKind),
      options.metadataJson || null,
    ]
  );

  await setConversationCurrentMessage(options.conversationId, result.insertId);
  await invalidateConversationCache(options.conversationId);
  return result.insertId;
}

async function addMessagesAtomically(conversationId, messages) {
  const normalizedConversationId = Number(conversationId || 0);
  const items = Array.isArray(messages) ? messages : [];
  if (!normalizedConversationId || !items.length) {
    return [];
  }

  const insertedIds = await withTransaction(async (conn) => {
    const [seqRows] = await conn.execute(
      'SELECT COALESCE(MAX(sequence_no), 0) AS maxSeq FROM messages WHERE conversation_id = ?',
      [normalizedConversationId]
    );
    let nextSequence = Number(seqRows[0]?.maxSeq || 0);
    const ids = [];

    for (const item of items) {
      nextSequence += 1;
      const parentMessageId =
        item.parentMessageId === '__previous__'
          ? ids[ids.length - 1] || null
          : item.parentMessageId || null;
      const branchFromMessageId =
        item.branchFromMessageId === '__previous__'
          ? ids[ids.length - 1] || null
          : item.branchFromMessageId || null;
      const editedFromMessageId =
        item.editedFromMessageId === '__previous__'
          ? ids[ids.length - 1] || null
          : item.editedFromMessageId || null;

      const [result] = await conn.execute(
        `INSERT INTO messages (
          conversation_id,
          sender_type,
          content,
          sequence_no,
          status,
          created_at,
          parent_message_id,
          branch_from_message_id,
          edited_from_message_id,
          prompt_kind,
          metadata_json
        ) VALUES (?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?)`,
        [
          normalizedConversationId,
          item.senderType,
          item.content,
          nextSequence,
          item.status || 'success',
          parentMessageId,
          branchFromMessageId,
          editedFromMessageId,
          normalizeMessagePromptKind(item.promptKind),
          item.metadataJson || null,
        ]
      );
      ids.push(Number(result.insertId));
    }

    const leafId = ids[ids.length - 1] || null;
    await conn.execute(
      `UPDATE conversations
       SET current_message_id = ?, updated_at = NOW(), last_message_at = NOW()
       WHERE id = ?`,
      [leafId, normalizedConversationId]
    );

    return ids;
  });

  await invalidateConversationCache(normalizedConversationId);
  return insertedIds;
}

async function setConversationCurrentMessage(conversationId, messageId) {
  await query(
    `UPDATE conversations
     SET current_message_id = ?, updated_at = NOW(), last_message_at = NOW()
     WHERE id = ?`,
    [messageId || null, conversationId]
  );
}

module.exports = {
  fetchMessagesFromDatabase,
  listMessages,
  getMessageById,
  getLatestMessage,
  getConversationMessageCount,
  addMessage,
  addMessagesAtomically,
  setConversationCurrentMessage,
};
