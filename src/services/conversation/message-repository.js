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

async function getMessageByIdIncludingDeleted(conversationId, messageId) {
  const rows = await fetchMessagesFromDatabase(conversationId, {
    includeDeleted: true,
    extraWhere: ' AND id = ?',
    extraParams: [messageId],
  });
  return rows[0] || null;
}

async function getLatestActiveMessage(conversationId) {
  return getLatestMessage(conversationId);
}

async function getLatestActiveLeafMessage(conversationId) {
  const rows = await query(
    `SELECT m.id,
            m.conversation_id,
            m.sender_type,
            m.content,
            m.sequence_no,
            m.status,
            m.created_at,
            m.parent_message_id,
            m.branch_from_message_id,
            m.edited_from_message_id,
            m.prompt_kind,
            m.metadata_json,
            m.deleted_at
       FROM messages m
       WHERE m.conversation_id = ?
         AND m.deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1
             FROM messages child
            WHERE child.conversation_id = m.conversation_id
              AND child.parent_message_id = m.id
              AND child.deleted_at IS NULL
         )
       ORDER BY m.sequence_no DESC, m.id DESC
       LIMIT 1`,
    [conversationId]
  );
  return rows[0] || null;
}

async function isActiveMessage(conversationId, messageId) {
  if (!messageId) return false;
  const rows = await query(
    'SELECT id FROM messages WHERE conversation_id = ? AND id = ? AND deleted_at IS NULL LIMIT 1',
    [conversationId, messageId]
  );
  return Boolean(rows[0]?.id);
}

async function resolveSafeConversationLeafId(conversationId, candidateMessageId = null) {
  const normalizedConversationId = Number(conversationId || 0);
  const normalizedCandidateId = Number(candidateMessageId || 0) || null;
  if (!normalizedConversationId) return null;

  if (
    normalizedCandidateId &&
    (await isActiveMessage(normalizedConversationId, normalizedCandidateId))
  ) {
    return normalizedCandidateId;
  }

  const latestLeaf = await getLatestActiveLeafMessage(normalizedConversationId);
  if (latestLeaf?.id) return Number(latestLeaf.id);

  const latestActive = await getLatestActiveMessage(normalizedConversationId);
  return latestActive?.id ? Number(latestActive.id) : null;
}

async function repairConversationCurrentMessageIfInvalid(conversationId) {
  const normalizedConversationId = Number(conversationId || 0);
  if (!normalizedConversationId) return null;

  const rows = await query(
    `SELECT c.current_message_id,
            m.id AS message_id,
            m.deleted_at AS message_deleted_at
       FROM conversations c
       LEFT JOIN messages m
         ON m.id = c.current_message_id
        AND m.conversation_id = c.id
      WHERE c.id = ?
      LIMIT 1`,
    [normalizedConversationId]
  );
  const row = rows[0];
  if (!row) return null;

  const currentId = Number(row.current_message_id || 0) || null;
  const currentIsValid = !currentId || (row.message_id && row.message_deleted_at === null);
  if (currentIsValid) return currentId;

  const safeLeafId = await resolveSafeConversationLeafId(normalizedConversationId, null);
  await setConversationCurrentMessage(normalizedConversationId, safeLeafId);
  await invalidateConversationCache(normalizedConversationId);
  return safeLeafId;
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
  getMessageByIdIncludingDeleted,
  getLatestActiveMessage,
  getLatestActiveLeafMessage,
  isActiveMessage,
  resolveSafeConversationLeafId,
  repairConversationCurrentMessageIfInvalid,
  getConversationMessageCount,
  addMessage,
  addMessagesAtomically,
  setConversationCurrentMessage,
};
