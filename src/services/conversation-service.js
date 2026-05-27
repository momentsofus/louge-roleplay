/**
 * @file src/services/conversation-service.js
 * @description
 * 会话与消息持久化服务。
 *
 * 目标：
 * 1. 使用 parent_message_id 保存消息之间的衔接关系。
 * 2. 支持重新生成、编辑后重发、从较早位置重写后续。
 * 3. 支持把某个位置之前的内容复制成独立对话。
 * 4. 聊天页优先读取当前显示链；完整消息列表只保留给独立对话复制/诊断脚本。
 */

const { query } = require('../lib/db');
const { getActiveSubscriptionForUser, getSubscriptionModelConfig } = require('./plan-service');
const { normalizeMessagePromptKind } = require('./conversation/validators');
const { invalidateConversationCache } = require('./conversation/cache');
const { buildPathMessages } = require('./conversation/message-view');
const { fetchPathMessages } = require('./conversation/path-repository');
const { createBranchService } = require('./conversation/branch-service');
const { createConversationCloneService } = require('./conversation/clone-service');
const { createConversationDeleteService } = require('./conversation/delete-service');

async function createConversation(userId, characterId, options = {}) {
  let selectedModelMode = String(options.selectedModelMode || '').trim();
  if (!selectedModelMode || selectedModelMode === 'standard') {
    try {
      const subscription = await getActiveSubscriptionForUser(userId);
      const defaultModel = getSubscriptionModelConfig(subscription, selectedModelMode);
      selectedModelMode = defaultModel?.modelKey || selectedModelMode || 'standard';
    } catch (_) {
      selectedModelMode = selectedModelMode || 'standard';
    }
  }

  const result = await query(
    `INSERT INTO conversations (
      user_id,
      character_id,
      parent_conversation_id,
      branched_from_message_id,
      current_message_id,
      selected_model_mode,
      title,
      status,
      last_message_at,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, NULL, ?, ?, 'active', NOW(), NOW(), NOW())`,
    [
      userId,
      characterId,
      options.parentConversationId || null,
      options.branchedFromMessageId || null,
      selectedModelMode,
      options.title || '新对话',
    ]
  );
  return result.insertId;
}

async function updateConversationTitle(conversationId, title) {
  await query('UPDATE conversations SET title = ?, updated_at = NOW() WHERE id = ?', [
    title,
    conversationId,
  ]);
}

async function updateConversationModelMode(conversationId, selectedModelMode) {
  await query('UPDATE conversations SET selected_model_mode = ?, updated_at = NOW() WHERE id = ?', [
    String(selectedModelMode || 'standard').trim(),
    conversationId,
  ]);
}

async function getConversationById(id, userId) {
  const rows = await query(
    `SELECT c.*, ch.name AS character_name, ch.summary AS character_summary, ch.personality, ch.first_message, ch.prompt_profile_json, ch.avatar_image_path, ch.background_image_path
     FROM conversations c
     JOIN characters ch ON ch.id = c.character_id
     WHERE c.id = ? AND c.user_id = ? AND c.status <> 'deleted' AND ch.status <> 'blocked'
     LIMIT 1`,
    [id, userId]
  );
  return rows[0] || null;
}

const {
  listUserConversations,
  listUserConversationsForManagement,
  listUserConversationFilterOptions,
  bulkSoftDeleteUserConversations,
  bulkArchiveUserConversations,
  bulkRestoreUserConversations,
} = require('./conversation/user-conversation-list');
const {
  listMessages,
  getMessageById,
  getLatestMessage,
  getMessageByIdIncludingDeleted,
  getLatestActiveMessage,
  getLatestActiveLeafMessage,
  isActiveMessage,
  isDisplayableMessageLeaf,
  resolveSafeConversationLeafId,
  repairConversationCurrentMessageIfInvalid,
  getConversationMessageCount,
  addMessage,
  addMessagesAtomically,
  setConversationCurrentMessage,
} = require('./conversation/message-repository');
const { cloneConversationBranch } = createConversationCloneService({
  getConversationById,
  createConversation,
});
const { countChildConversations, deleteMessageSafely, deleteConversationSafely } =
  createConversationDeleteService({ getConversationById, resolveSafeConversationLeafId });

const { createEditedMessageVariant, buildConversationPathView, resolveConversationLeafId } =
  createBranchService({ getMessageById, addMessage, getConversationMessageCount });

module.exports = {
  normalizeMessagePromptKind,
  createConversation,
  updateConversationTitle,
  updateConversationModelMode,
  getConversationById,
  listUserConversations,
  listUserConversationsForManagement,
  listUserConversationFilterOptions,
  listMessages,
  getMessageById,
  getLatestMessage,
  getMessageByIdIncludingDeleted,
  getLatestActiveMessage,
  getLatestActiveLeafMessage,
  isActiveMessage,
  isDisplayableMessageLeaf,
  resolveSafeConversationLeafId,
  repairConversationCurrentMessageIfInvalid,
  getConversationMessageCount,
  addMessage,
  addMessagesAtomically,
  setConversationCurrentMessage,
  createEditedMessageVariant,
  buildPathMessages,
  fetchPathMessages,
  buildConversationPathView,
  resolveConversationLeafId,
  cloneConversationBranch,
  countChildConversations,
  deleteMessageSafely,
  deleteConversationSafely,
  bulkSoftDeleteUserConversations,
  bulkArchiveUserConversations,
  bulkRestoreUserConversations,
  invalidateConversationCache,
};
