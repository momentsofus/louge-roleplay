'use strict';

const { query } = require('../../lib/db');
const { decoratePathMessages, shortText } = require('./message-view');
const { fetchPathMessages } = require('./path-repository');

function createBranchService({ getMessageById, addMessage, getConversationMessageCount }) {
  async function createEditedMessageVariant(conversationId, sourceMessageId, content) {
    const sourceMessage = await getMessageById(conversationId, sourceMessageId);
    if (!sourceMessage) {
      return null;
    }

    return addMessage({
      conversationId,
      senderType: sourceMessage.sender_type,
      content,
      parentMessageId: sourceMessage.parent_message_id || null,
      branchFromMessageId: sourceMessage.id,
      editedFromMessageId: sourceMessage.id,
      promptKind: 'edit',
      metadataJson: JSON.stringify({
        sourceMessageId: Number(sourceMessageId),
        editMode: 'fork-variant',
      }),
    });
  }

  function toBranchChoice(message) {
    if (!message) return null;
    return {
      id: Number(message.id),
      sender_type: message.sender_type,
      contentPreview: shortText(message.content, 28),
      prompt_kind: message.prompt_kind || 'normal',
      isEdited: Boolean(message.edited_from_message_id),
      isRegenerated: message.prompt_kind === 'regenerate',
      created_at: message.created_at,
    };
  }

  async function resolveConversationLeafId(conversationId, messageId) {
    const target = await getMessageById(conversationId, messageId);
    if (!target) return null;
    let current = target;
    const visited = new Set();
    while (current && !visited.has(Number(current.id))) {
      visited.add(Number(current.id));
      const childRows = await query(
        `SELECT id, sender_type, content, sequence_no, parent_message_id, branch_from_message_id, edited_from_message_id, prompt_kind, created_at
       FROM messages
       WHERE conversation_id = ? AND parent_message_id = ? AND deleted_at IS NULL
       ORDER BY sequence_no DESC, id DESC
       LIMIT 1`,
        [conversationId, current.id]
      );
      if (!childRows.length) break;
      current = childRows[0];
    }
    return current?.id ? Number(current.id) : Number(target.id);
  }

  async function fetchBranchChoiceMaps(conversationId, pathMessages) {
    const messages = Array.isArray(pathMessages) ? pathMessages : [];
    if (!messages.length) {
      return { siblingGroups: new Map(), childGroups: new Map() };
    }

    const parentKeys = Array.from(
      new Set(
        messages.map((message) =>
          message.parent_message_id ? String(message.parent_message_id) : '__root__'
        )
      )
    );
    const childParentIds = messages.map((message) => Number(message.id)).filter(Boolean);
    const siblingGroups = new Map(parentKeys.map((key) => [key, []]));
    const childGroups = new Map(childParentIds.map((id) => [String(id), []]));

    if (parentKeys.length) {
      const rootRequested = parentKeys.includes('__root__');
      const parentIds = parentKeys
        .filter((key) => key !== '__root__')
        .map(Number)
        .filter(Boolean);
      const whereParts = [];
      const params = [conversationId];
      if (parentIds.length) {
        whereParts.push(`parent_message_id IN (${parentIds.map(() => '?').join(',')})`);
        params.push(...parentIds);
      }
      if (rootRequested) {
        whereParts.push('parent_message_id IS NULL');
      }
      if (whereParts.length) {
        const rows = await query(
          `SELECT id, sender_type, content, sequence_no, parent_message_id, branch_from_message_id, edited_from_message_id, prompt_kind, created_at
         FROM messages
         WHERE conversation_id = ? AND deleted_at IS NULL AND (${whereParts.join(' OR ')})
         ORDER BY sequence_no ASC, id ASC`,
          params
        );
        rows.forEach((row) => {
          const key = row.parent_message_id ? String(row.parent_message_id) : '__root__';
          if (!siblingGroups.has(key)) siblingGroups.set(key, []);
          siblingGroups.get(key).push(toBranchChoice(row));
        });
      }
    }

    if (childParentIds.length) {
      const rows = await query(
        `SELECT id, sender_type, content, sequence_no, parent_message_id, branch_from_message_id, edited_from_message_id, prompt_kind, created_at
       FROM messages
       WHERE conversation_id = ? AND deleted_at IS NULL AND parent_message_id IN (${childParentIds.map(() => '?').join(',')})
       ORDER BY sequence_no ASC, id ASC`,
        [conversationId, ...childParentIds]
      );
      rows.forEach((row) => {
        const key = String(row.parent_message_id);
        if (!childGroups.has(key)) childGroups.set(key, []);
        childGroups.get(key).push(toBranchChoice(row));
      });
    }

    return { siblingGroups, childGroups };
  }

  async function buildConversationPathView(conversationId, activeLeafId, options = {}) {
    const normalizedLeafId = activeLeafId ? Number(activeLeafId) : null;
    const rawPathMessages = await fetchPathMessages(conversationId, normalizedLeafId);
    const branchChoices = await fetchBranchChoiceMaps(conversationId, rawPathMessages);
    const pathMessages = decoratePathMessages(rawPathMessages, branchChoices);
    const messageCount =
      options.messageCount === undefined
        ? await getConversationMessageCount(conversationId)
        : Number(options.messageCount || 0);

    return {
      pathMessages,
      activeLeafId: normalizedLeafId,
      messageCount,
    };
  }

  return {
    createEditedMessageVariant,
    buildConversationPathView,
    resolveConversationLeafId,
  };
}

module.exports = { createBranchService };
