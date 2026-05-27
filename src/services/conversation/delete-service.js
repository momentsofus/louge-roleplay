'use strict';

const { query } = require('../../lib/db');
const { invalidateConversationCache } = require('./cache');
const { getMessageById, setConversationCurrentMessage } = require('./message-repository');

async function resolveConversationLeafId(conversationId, candidateMessageId = null) {
  if (!candidateMessageId) {
    return null;
  }
  let currentId = Number(candidateMessageId);
  // Prefer the deepest active descendant on the same sibling branch so deleting
  // an active leaf falls back to a complete sibling path instead of the parent.
  for (;;) {
    const rows = await query(
      `SELECT id
         FROM messages
        WHERE conversation_id = ? AND parent_message_id = ? AND deleted_at IS NULL
        ORDER BY sequence_no DESC, id DESC
        LIMIT 1`,
      [conversationId, currentId]
    );
    if (!rows[0]?.id) return currentId;
    currentId = Number(rows[0].id);
  }
}

function createConversationDeleteService({ getConversationById, resolveSafeConversationLeafId }) {
  async function countChildConversations(conversationId) {
    const rows = await query(
      'SELECT COUNT(*) AS childCount FROM conversations WHERE parent_conversation_id = ? AND deleted_at IS NULL',
      [conversationId]
    );
    return Number(rows[0]?.childCount || 0);
  }

  async function findSiblingFallbackMessageId(conversationId, targetMessage) {
    if (!targetMessage) return null;
    const parentClause = targetMessage.parent_message_id
      ? 'parent_message_id = ?'
      : 'parent_message_id IS NULL';
    const params = targetMessage.parent_message_id
      ? [conversationId, targetMessage.parent_message_id, targetMessage.id]
      : [conversationId, targetMessage.id];
    const rows = await query(
      `SELECT id
     FROM messages
     WHERE conversation_id = ?
       AND deleted_at IS NULL
       AND ${parentClause}
       AND id <> ?
     ORDER BY
       CASE WHEN sequence_no <= ? THEN 0 ELSE 1 END ASC,
       CASE WHEN sequence_no <= ? THEN sequence_no END DESC,
       CASE WHEN sequence_no > ? THEN sequence_no END ASC,
       id DESC
     LIMIT 1`,
      [...params, targetMessage.sequence_no, targetMessage.sequence_no, targetMessage.sequence_no]
    );
    return rows[0]?.id ? Number(rows[0].id) : null;
  }

  async function deleteMessageSafely(conversationId, messageId, userId) {
    const conversation = await getConversationById(conversationId, userId);
    if (!conversation) {
      const error = new Error('CONVERSATION_NOT_FOUND');
      error.code = 'CONVERSATION_NOT_FOUND';
      throw error;
    }

    const targetMessage = await getMessageById(conversationId, messageId);
    if (!targetMessage) {
      const error = new Error('MESSAGE_NOT_FOUND');
      error.code = 'MESSAGE_NOT_FOUND';
      throw error;
    }

    const childMessageRows = await query(
      'SELECT COUNT(*) AS childCount FROM messages WHERE conversation_id = ? AND parent_message_id = ? AND deleted_at IS NULL',
      [conversationId, messageId]
    );
    const childMessageCount = Number(childMessageRows[0]?.childCount || 0);
    if (childMessageCount > 0) {
      const error = new Error('MESSAGE_HAS_CHILDREN');
      error.code = 'MESSAGE_HAS_CHILDREN';
      error.childMessageCount = childMessageCount;
      throw error;
    }

    const branchedConversationRows = await query(
      'SELECT COUNT(*) AS branchConversationCount FROM conversations WHERE parent_conversation_id = ? AND branched_from_message_id = ? AND deleted_at IS NULL',
      [conversationId, messageId]
    );
    const branchConversationCount = Number(
      branchedConversationRows[0]?.branchConversationCount || 0
    );
    if (branchConversationCount > 0) {
      const error = new Error('MESSAGE_HAS_BRANCH_CONVERSATIONS');
      error.code = 'MESSAGE_HAS_BRANCH_CONVERSATIONS';
      error.branchConversationCount = branchConversationCount;
      throw error;
    }

    const siblingFallbackMessageId = await findSiblingFallbackMessageId(
      conversationId,
      targetMessage
    );
    const rawFallbackMessageId = siblingFallbackMessageId
      ? await resolveConversationLeafId(conversationId, siblingFallbackMessageId)
      : targetMessage.parent_message_id
        ? Number(targetMessage.parent_message_id)
        : null;

    await query('UPDATE messages SET deleted_at = NOW() WHERE id = ? AND conversation_id = ?', [
      messageId,
      conversationId,
    ]);

    const fallbackMessageId = await resolveSafeConversationLeafId(
      conversationId,
      rawFallbackMessageId
    );

    const currentLeafWasDeleted = Number(conversation.current_message_id || 0) === Number(messageId);
    if (currentLeafWasDeleted) {
      await setConversationCurrentMessage(conversationId, fallbackMessageId);
    } else if (conversation.current_message_id) {
      const safeCurrentLeafId = await resolveSafeConversationLeafId(
        conversationId,
        conversation.current_message_id
      );
      if (Number(safeCurrentLeafId || 0) !== Number(conversation.current_message_id || 0)) {
        await setConversationCurrentMessage(conversationId, safeCurrentLeafId);
      }
    }

    await invalidateConversationCache(conversationId);

    return {
      deletedMessageId: Number(messageId),
      fallbackMessageId,
    };
  }

  async function deleteConversationSafely(conversationId, userId) {
    const conversation = await getConversationById(conversationId, userId);
    if (!conversation) {
      const error = new Error('CONVERSATION_NOT_FOUND');
      error.code = 'CONVERSATION_NOT_FOUND';
      throw error;
    }

    await query(
      "UPDATE conversations SET status = 'deleted', deleted_at = NOW(), updated_at = NOW() WHERE id = ? AND user_id = ?",
      [conversationId, userId]
    );
    await invalidateConversationCache(conversationId);
  }

  return { countChildConversations, deleteMessageSafely, deleteConversationSafely };
}

module.exports = { createConversationDeleteService };
