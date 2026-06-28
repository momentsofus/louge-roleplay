/**
 * @file src/routes/api/v2-chat-routes.js
 * @description 聊天“读取态” JSON API（v2）：为 Next 前端 SPA 提供会话渲染所需的结构化数据。
 *   - GET /api/v2/chat/:conversationId —— 会话元信息 + 当前 leaf + 消息节点列表（含分支信息）+ 可用模型模式。
 *     复用 page-routes.js GET /chat/:id 当前组装 locals 所调用的同一批 service
 *     （getConversationById / resolveSafeConversationLeafId / buildConversationPathView / getChatModelSelector），
 *     不重写任何业务逻辑，仅把渲染层换成 JSON。
 *   - GET /api/v2/chat/:conversationId/messages/history —— 与旧端点对齐，返回
 *     { ok, html, count, hasMore, nextBeforeId, leafId? }（html 为已渲染气泡片段，迁移期保留）。
 *   - 注意：NDJSON 流式端点（message/stream、regenerate/stream 等）不在此文件内，前端同源复用旧 /chat/* 路由。
 *   - 需登录，用 requireAuthJson（复用 v2-read 导出），未登录返回 401 JSON（不 302）。
 */

const { apiOk, apiError } = require('../../server-helpers/view-models');
const { requireAuthJson } = require('./v2-read-routes');

function safeParseId(parseIdParam, value, fieldLabel) {
  try {
    return parseIdParam(value, fieldLabel);
  } catch (_) {
    return null;
  }
}

/**
 * 从装饰后的 pathMessage 中挑出前端渲染聊天所需字段（含分支信息），去掉内部冗余。
 * 与 EJS 聊天模板使用的字段对齐，便于 Next 前端直接消费。
 */
function toMessageNode(message) {
  return {
    id: Number(message.id),
    conversationId: message.conversation_id != null ? Number(message.conversation_id) : null,
    senderType: message.sender_type,
    content: message.content,
    visibleContent: message.visibleContent ?? message.content,
    promptKind: message.prompt_kind || 'normal',
    parentMessageId: message.parent_message_id != null ? Number(message.parent_message_id) : null,
    branchFromMessageId:
      message.branch_from_message_id != null ? Number(message.branch_from_message_id) : null,
    editedFromMessageId:
      message.edited_from_message_id != null ? Number(message.edited_from_message_id) : null,
    sequenceNo: message.sequence_no != null ? Number(message.sequence_no) : null,
    status: message.status ?? null,
    interrupted: Boolean(message.interrupted),
    createdAt: message.created_at ?? null,
    depth: message.depth ?? null,
    // 分支信息：同级变体 / 子分支选择，前端用于渲染分支切换 UI。
    hasVisibleContinuation: Boolean(message.hasVisibleContinuation),
    siblingVariants: Array.isArray(message.siblingVariants) ? message.siblingVariants : [],
    nextChoices: Array.isArray(message.nextChoices) ? message.nextChoices : [],
    currentNextMessageId:
      message.currentNextMessageId != null ? Number(message.currentNextMessageId) : null,
    siblingCount: Number(message.siblingCount || 0),
    childCount: Number(message.childCount || 0),
  };
}

function registerV2ChatRoutes(app, ctx) {
  const {
    getConversationById,
    resolveSafeConversationLeafId,
    buildConversationPathView,
    getChatModelSelector,
    renderChatMessageHtml,
    parseIdParam,
    parseIntegerField,
    logger,
  } = ctx;

  // GET /api/v2/chat/:conversationId —— 会话渲染所需结构化数据（JSON 版 /chat/:id）。
  app.get('/api/v2/chat/:conversationId', requireAuthJson, async (req, res, next) => {
    try {
      const conversationId = safeParseId(parseIdParam, req.params.conversationId, '会话 ID');
      if (!conversationId) {
        return res.status(400).json(apiError('会话 ID 不合法。', 'INVALID_CONVERSATION_ID'));
      }
      const conversation = await getConversationById(conversationId, req.session.user.id);
      if (!conversation) {
        return res.status(404).json(apiError('会话不存在或无权访问。', 'CONVERSATION_NOT_FOUND'));
      }

      // 与 renderChatPage 一致的安全 leaf 解析：默认取 current_message_id，可被 ?leaf= 覆盖。
      const rawFallbackLeafId = conversation.current_message_id || null;
      const safeFallbackLeafId = await resolveSafeConversationLeafId(
        conversationId,
        rawFallbackLeafId,
        {
          requestId: req.requestId,
          userId: req.session.user.id,
          source: 'v2-chat-default-leaf',
        }
      );
      const requestedLeafId =
        Number(req.query.leaf || safeFallbackLeafId || 0) || null;
      const activeLeafId = requestedLeafId
        ? await resolveSafeConversationLeafId(conversationId, requestedLeafId, {
            requestId: req.requestId,
            userId: req.session.user.id,
            source: 'v2-chat-requested-leaf',
          })
        : safeFallbackLeafId;

      const view = activeLeafId
        ? await buildConversationPathView(conversationId, activeLeafId)
        : { pathMessages: [], activeLeafId: null, messageCount: 0 };

      // 与 renderChatPage 一致：计算可用模型模式与当前激活模式。
      const chatModelSelector = await getChatModelSelector(req.session.user.id || null);
      const options = chatModelSelector.options || [];
      const activeMode = options.some((option) => option.mode === conversation.selected_model_mode)
        ? conversation.selected_model_mode
        : options.find((option) => option.isDefault)?.mode ||
          options[0]?.mode ||
          conversation.selected_model_mode ||
          'standard';

      const userVisibleCount = Number(req.session.user.chat_visible_message_count || 8) || 8;
      const initialVisibleCount = Math.max(4, Math.min(80, userVisibleCount));

      return res.json(
        apiOk({
          conversation: {
            id: Number(conversation.id),
            title: conversation.title ?? null,
            characterId:
              conversation.character_id != null ? Number(conversation.character_id) : null,
            characterName: conversation.character_name ?? null,
            characterSummary: conversation.character_summary ?? null,
            characterAvatarImagePath: conversation.character_avatar_image_path ?? null,
            characterBackgroundImagePath: conversation.character_background_image_path ?? null,
            currentMessageId:
              conversation.current_message_id != null
                ? Number(conversation.current_message_id)
                : null,
            selectedModelMode: activeMode,
            status: conversation.status ?? null,
            createdAt: conversation.created_at ?? null,
            updatedAt: conversation.updated_at ?? null,
          },
          activeLeafId: activeLeafId || null,
          messages: (view.pathMessages || []).map(toMessageNode),
          messageCount: Number(view.messageCount || 0),
          initialVisibleCount,
          modelSelector: {
            activeMode,
            options,
            provider: chatModelSelector.provider
              ? {
                  id: chatModelSelector.provider.id ?? null,
                  name: chatModelSelector.provider.name ?? null,
                }
              : null,
            maxContextTokens: chatModelSelector.maxContextTokens ?? null,
            trimContextTokens: chatModelSelector.trimContextTokens ?? null,
          },
        })
      );
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/chat/:conversationId/messages/history —— 增量历史（与旧端点同结构）。
  // 复用 page-routes.js 同款逻辑：安全 leaf 解析 + buildConversationPathView + renderChatMessageHtml。
  app.get('/api/v2/chat/:conversationId/messages/history', requireAuthJson, async (req, res, next) => {
    try {
      const conversationId = safeParseId(parseIdParam, req.params.conversationId, '会话 ID');
      if (!conversationId) {
        return res.status(400).json(apiError('会话 ID 不合法。', 'INVALID_CONVERSATION_ID'));
      }
      const conversation = await getConversationById(conversationId, req.session.user.id);
      if (!conversation) {
        return res.status(404).json(apiError('会话不存在或无权访问。', 'CONVERSATION_NOT_FOUND'));
      }

      let beforeId = null;
      let limit = 10;
      try {
        beforeId = parseIntegerField(req.query.beforeId || req.query.before, {
          fieldLabel: '起始消息 ID',
          min: 1,
          allowEmpty: true,
        });
        limit = Math.min(
          parseIntegerField(req.query.limit || '10', { fieldLabel: '加载数量', min: 1 }),
          30
        );
      } catch (validationError) {
        return res.status(400).json(apiError(validationError.message, 'INVALID_QUERY'));
      }

      let requestedLeafId = null;
      try {
        requestedLeafId = parseIntegerField(req.query.leaf || '', {
          fieldLabel: '当前消息 ID',
          min: 1,
          allowEmpty: true,
        });
      } catch (validationError) {
        return res.status(400).json(apiError(validationError.message, 'INVALID_QUERY'));
      }

      const fallbackLeafId = await resolveSafeConversationLeafId(
        conversationId,
        conversation.current_message_id || null,
        {
          requestId: req.requestId,
          userId: req.session.user.id,
          source: 'v2-chat-history-default-leaf',
        }
      );
      const leafId = requestedLeafId
        ? await resolveSafeConversationLeafId(conversationId, requestedLeafId, {
            requestId: req.requestId,
            userId: req.session.user.id,
            source: 'v2-chat-history-requested-leaf',
          })
        : fallbackLeafId;

      const view = await buildConversationPathView(conversationId, leafId);
      if (!view.pathMessages.length) {
        return res.json({
          ok: true,
          html: '',
          count: 0,
          hasMore: false,
          nextBeforeId: beforeId || null,
          leafId: leafId || null,
        });
      }

      const beforeIndex = beforeId
        ? view.pathMessages.findIndex((message) => Number(message.id) === Number(beforeId))
        : view.pathMessages.length;
      const end = beforeIndex >= 0 ? beforeIndex : view.pathMessages.length;
      const start = Math.max(0, end - limit);
      const messages = view.pathMessages.slice(start, end);
      const htmlParts = [];
      for (const message of messages) {
        htmlParts.push(await renderChatMessageHtml(req, conversation, message));
      }

      return res.json({
        ok: true,
        html: htmlParts.join('\n'),
        count: messages.length,
        hasMore: start > 0,
        nextBeforeId: messages.length ? messages[0].id : beforeId || null,
        leafId: leafId || null,
      });
    } catch (error) {
      return next(error);
    }
  });

  if (logger?.debug) {
    logger.debug('Registered v2 JSON chat read API routes', {
      routes: [
        'GET /api/v2/chat/:conversationId',
        'GET /api/v2/chat/:conversationId/messages/history',
      ],
    });
  }
}

module.exports = { registerV2ChatRoutes };
