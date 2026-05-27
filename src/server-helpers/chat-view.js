/**
 * @file src/server-helpers/chat-view.js
 * @description 聊天页 view model、对话标题和会话加载辅助。保持路由层薄一点，避免把页面状态散落到各聊天子路由。
 */

const {
  getConversationById,
  getLatestMessage,
  getConversationMessageCount,
  setConversationCurrentMessage,
  buildConversationPathView,
  fetchPathMessages,
  resolveSafeConversationLeafId,
} = require('../services/conversation-service');
const {
  getChatModelSelector: defaultGetChatModelSelector,
} = require('../services/llm-gateway-service');
const logger = require('../lib/logger');
const { renderPage: defaultRenderPage } = require('./rendering');

async function buildChatRequestContext(
  _req,
  conversation,
  rawContent,
  parentMessageId,
  options = {}
) {
  const messageCount =
    options.messageCount === undefined
      ? await getConversationMessageCount(conversation.id)
      : Number(options.messageCount || 0);
  const isFirstTurn = messageCount === 0;
  const content = String(rawContent || '').trim() || (isFirstTurn ? '[开始一次新的对话]' : '');
  let fallbackLeafId = conversation.current_message_id || options.fallbackLeafId || null;
  if (!isFirstTurn) {
    fallbackLeafId = await resolveSafeConversationLeafId(conversation.id, fallbackLeafId, {
      requestId: options.requestId,
      source: 'chat-request-context',
    });
    if (!fallbackLeafId) {
      const latestMessage = await getLatestMessage(conversation.id);
      fallbackLeafId = latestMessage?.id || null;
    }
  }
  const history = await fetchPathMessages(
    conversation.id,
    parentMessageId || fallbackLeafId || null
  );
  return {
    isFirstTurn,
    content,
    history,
    promptKind: isFirstTurn ? 'conversation-start' : 'chat',
    messageCount,
  };
}

function buildConversationTitle(characterName, content = '') {
  const tail = String(content || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 28);
  return tail ? `${characterName} · ${tail}` : `${characterName} · 新对话`;
}

function buildNextConversationTitle(conversation, userContent) {
  return buildConversationTitle(
    conversation.character_name,
    userContent || conversation.character_summary || ''
  );
}

async function renderChatPage(req, res, conversation, options = {}) {
  const rawFallbackLeafId = conversation.current_message_id || null;
  const safeFallbackLeafId = await resolveSafeConversationLeafId(
    conversation.id,
    rawFallbackLeafId,
    {
      requestId: req.requestId,
      userId: req.session?.user?.id,
      source: 'chat-page-default-leaf',
    }
  );
  const requestedLeafId = Number(options.leafId || req.query.leaf || safeFallbackLeafId || 0) || null;
  const activeLeafId = requestedLeafId
    ? await resolveSafeConversationLeafId(conversation.id, requestedLeafId, {
        requestId: req.requestId,
        userId: req.session?.user?.id,
        source: 'chat-page-requested-leaf',
      })
    : safeFallbackLeafId;

  const shouldRepairCurrentLeaf =
    activeLeafId &&
    !options.leafId &&
    !req.query.leaf &&
    Number(conversation.current_message_id || 0) !== Number(activeLeafId);
  if (shouldRepairCurrentLeaf) {
    logger.warn('Repairing invalid conversation current leaf during chat page render', {
      requestId: req.requestId,
      userId: req.session?.user?.id,
      conversationId: conversation.id,
      previousCurrentMessageId: conversation.current_message_id || null,
      repairedCurrentMessageId: activeLeafId,
    });
    await setConversationCurrentMessage(conversation.id, activeLeafId);
    conversation.current_message_id = activeLeafId;
  }

  if (
    options.persistLeaf &&
    activeLeafId &&
    Number(conversation.current_message_id || 0) !== Number(activeLeafId)
  ) {
    await setConversationCurrentMessage(conversation.id, activeLeafId);
    conversation.current_message_id = activeLeafId;
  }

  const view = activeLeafId
    ? await buildConversationPathView(conversation.id, activeLeafId, {
        messageCount: options.messageCount,
      })
    : {
        pathMessages: [],
        activeLeafId: null,
        messageCount:
          options.messageCount === undefined
            ? await getConversationMessageCount(conversation.id)
            : Number(options.messageCount || 0),
      };
  const userVisibleCount = req.session?.user?.chat_visible_message_count;
  const initialVisibleCount = Math.max(
    4,
    Math.min(80, Number(options.initialVisibleCount || userVisibleCount || 8))
  );
  const keepFromIndex = Math.max(0, view.pathMessages.length - initialVisibleCount);
  view.visiblePathMessages = view.pathMessages.slice(keepFromIndex);
  view.hasOlderMessages = view.pathMessages.length > view.visiblePathMessages.length;
  view.oldestVisibleMessageId = view.visiblePathMessages.length
    ? view.visiblePathMessages[0].id
    : null;
  view.initialVisibleCount = initialVisibleCount;
  const getChatModelSelector = options.getChatModelSelector || defaultGetChatModelSelector;
  const renderPage = options.renderPage || defaultRenderPage;
  const chatModelSelector = await getChatModelSelector(req.session?.user?.id || null);

  const activeMode = (chatModelSelector.options || []).some(
    (option) => option.mode === conversation.selected_model_mode
  )
    ? conversation.selected_model_mode
    : (chatModelSelector.options || []).find((option) => option.isDefault)?.mode ||
      (chatModelSelector.options || [])[0]?.mode ||
      conversation.selected_model_mode ||
      'standard';

  const chatFontStylesheetUrl = req.session?.user?.chat_font_stylesheet_url || '';

  return renderPage(res, 'chat', {
    title: req.t ? req.t('聊天') : '聊天',
    conversation: {
      ...conversation,
      selected_model_mode: activeMode,
    },
    view,
    draftContent: options.draftContent || String(req.query.draft || ''),
    optimizedContent: options.optimizedContent || '',
    newContinuationPreview: options.newContinuationPreview || null,
    chatModelSelector,
    fontStylesheetUrls: chatFontStylesheetUrl ? [chatFontStylesheetUrl] : [],
    errorMessage: options.errorMessage || null,
  });
}

async function loadConversationForUserOrFail(req, res, conversationId) {
  const conversation = await getConversationById(conversationId, req.session.user.id);
  if (!conversation) {
    defaultRenderPage(res, 'message', {
      title: req.t ? req.t('提示') : '提示',
      message: req.t ? req.t('会话不存在或无权访问。') : '会话不存在或无权访问。',
    });
    return null;
  }
  return conversation;
}

module.exports = {
  buildChatRequestContext,
  buildConversationTitle,
  buildNextConversationTitle,
  renderChatPage,
  loadConversationForUserOrFail,
};
