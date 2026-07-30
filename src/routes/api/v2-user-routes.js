/**
 * @file src/routes/api/v2-user-routes.js
 * @description 用户工作区写接口 + 缺失读接口的 JSON 版（v2）：为 Next 前端 SPA 提供 fetch 友好的
 *   资料维护、会话批量管理、角色编辑、站内信已读、工单等接口。
 *   - 复用既有 service（user-service、conversation-service、character-service、
 *     character-social-service、site-message-service、support-ticket-service）与限流逻辑，
 *     不重写任何业务逻辑。
 *   - 不破坏旧的表单路由（/profile /conversations/bulk /characters/* /messages/* /support/* 继续给旧站用），
 *     本文件仅新增 /api/v2/* 接口。
 *   - 写接口仍走全局 csrfProtection（前端 api.ts 带 X-CSRF-Token，或同源 Origin/Referer 兜底）
 *     与现有限流（profileUpdateRateLimit、hitLimit）。
 *   - 需登录的接口用 requireAuthJson（复用 v2-read 导出），未登录返回 401 JSON（不 302）。
 *   - 统一返回 { ok:true, data } / { ok:false, error:{ code, message } }，失败不再 302/HTML。
 */

const { apiOk, apiError } = require('../../server-helpers/view-models');
const { requireAuthJson } = require('./v2-read-routes');
const { profileUpdateRateLimit } = require('../../middleware/request-rate-limits');
const {
  toProfileUser,
  toFontOptions,
  toApiCharacters,
  toApiSupportTicket,
  toApiSupportTickets,
  toApiSupportMessages,
} = require('../../server-helpers/v2-view-mappers');

/**
 * 安全解析路径 ID 参数：失败返回 null（由调用方回 400 JSON），避免抛错走 HTML 错误页。
 */
function safeParseId(parseIdParam, value, fieldLabel) {
  try {
    return parseIdParam(value, fieldLabel);
  } catch (_) {
    return null;
  }
}

/**
 * 把当前 session.user 的偏好同步进数据库行后的安全资料视图（不含 password_hash 等敏感字段）。
 * 输出 camelCase，对齐前端 ProfileData.user（workspace-types.ts / types.ts User）。
 */
function toProfileView(user, plan) {
  return toProfileUser(user, { plan });
}

function normalizeConversationIds(value) {
  const values = Array.isArray(value) ? value : [value];
  return [
    ...new Set(
      values
        .flatMap((item) => String(item ?? '').split(','))
        .map((item) => Number(String(item || '').trim()))
        .filter((id) => Number.isSafeInteger(id) && id > 0)
    ),
  ].slice(0, 100);
}

/**
 * 处理工单 service 抛出的校验错误：statusCode 400 或 SUPPORT_* code → 400 JSON；否则交给全局 next。
 */
function handleSupportError(error, res, next) {
  if (error?.statusCode === 400 || String(error?.code || '').startsWith('SUPPORT_')) {
    return res.status(400).json(apiError(error.message || '工单请求失败。', error.code || 'SUPPORT_ERROR'));
  }
  return next(error);
}

function registerV2UserRoutes(app, ctx) {
  const {
    findUserById,
    findUserAuthById,
    findUserByUsername,
    updateUsername,
    updatePasswordHash,
    updateUserNsfwPreference,
    updateUserReplyLengthPreference,
    updateUserChatVisibleMessageCount,
    updateUserChatFontPreference,
    verifyPassword,
    hashPassword,
    listActiveFonts,
    getActiveSubscriptionForUser,
    // 会话
    bulkSoftDeleteUserConversations,
    bulkArchiveUserConversations,
    bulkRestoreUserConversations,
    // 角色
    ensureCharacterImageColumns,
    listUserCharacters,
    getCharacterById,
    createCharacter,
    updateCharacter,
    deleteCharacterSafely,
    uploadCharacterImages,
    getUploadedCharacterImagePaths,
    cleanupUploadedCharacterFiles,
    deleteStoredImageIfOwned,
    buildCharacterPromptProfileFromForm,
    clampCharacterField,
    // 角色社交
    toggleCharacterLike,
    addCharacterComment,
    listCharacterComments,
    // 站内信
    markSiteMessageRead,
    markAllSiteMessagesRead,
    // 工单
    createSupportTicket,
    listSupportTicketsForUser,
    getSupportTicketDetailForUser,
    addUserSupportTicketMessage,
    closeSupportTicketByUser,
    // 公共
    hitLimit,
    getClientIp,
    parseIdParam,
    logger,
  } = ctx;

  const canShowNsfw = (req) =>
    Boolean(req.session?.user?.id && Number(req.session.user.show_nsfw || 0) === 1);

  /**
   * 组装 GET/POST /api/v2/profile 的统一响应：user(camelCase,含 plan) + fontOptions。
   * plan 取自当前有效订阅（plan_name 优先，回退 plan_code）。
   */
  async function buildProfileData(userId) {
    const [user, fonts, subscription] = await Promise.all([
      findUserById(userId),
      listActiveFonts ? listActiveFonts() : Promise.resolve([]),
      getActiveSubscriptionForUser
        ? getActiveSubscriptionForUser(userId).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (!user) return null;
    const plan = subscription?.plan_name || subscription?.plan_code || null;
    return { user: toProfileView(user, plan), fontOptions: toFontOptions(fonts) };
  }

  // ---------------------------------------------------------------------------
  // 资料 Profile
  // ---------------------------------------------------------------------------

  // GET /api/v2/profile —— 当前用户资料（账号/联系方式/偏好/套餐/字体选项）。输出 camelCase + fontOptions。
  app.get('/api/v2/profile', requireAuthJson, async (req, res, next) => {
    try {
      const data = await buildProfileData(req.session.user.id);
      if (!data) {
        return res.status(401).json(apiError('用户不存在或会话失效', 'UNAUTHORIZED'));
      }
      return res.json(apiOk(data));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/profile —— 更新资料子集（用户名/隐私/回复长度/聊天显示数/字体/密码）。
  // 走 profileUpdateRateLimit + 全局 csrfProtection。按旧 /profile 能力子集，复用现有校验与 service。
  // body.action 决定子操作；JSON 版只取“无需图形/短信验证码”的安全子集，邮箱/手机换绑仍走旧表单或独立验证码接口。
  app.post('/api/v2/profile', requireAuthJson, profileUpdateRateLimit, async (req, res, next) => {
    try {
      const userId = req.session.user.id;
      const user = await findUserById(userId);
      if (!user) {
        return res.status(401).json(apiError('用户不存在或会话失效', 'UNAUTHORIZED'));
      }
      const action = String(req.body.action || '').trim();

      if (action === 'username') {
        const username = String(req.body.username || '').trim();
        if (!username) return res.status(400).json(apiError('用户名不能为空。', 'USERNAME_EMPTY'));
        if (!/^[\w\u4e00-\u9fa5.-]{1,50}$/u.test(username)) {
          return res.status(400).json(apiError('用户名包含不允许的字符。', 'USERNAME_INVALID_CHARS'));
        }
        if (username === user.username) {
          return res.status(400).json(apiError('新用户名和当前用户名一样。', 'USERNAME_UNCHANGED'));
        }
        const existed = await findUserByUsername(username);
        if (existed && Number(existed.id) !== Number(userId)) {
          return res.status(409).json(apiError('这个用户名已经有人用了。', 'USERNAME_ALREADY_EXISTS'));
        }
        await updateUsername(userId, username);
        req.session.user.username = username;
        return res.json(apiOk(await buildProfileData(userId)));
      }

      if (action === 'privacy') {
        const showNsfw = String(req.body.showNsfw || '').trim() === '1';
        await updateUserNsfwPreference(userId, showNsfw);
        req.session.user.show_nsfw = showNsfw ? 1 : 0;
        return res.json(apiOk(await buildProfileData(userId)));
      }

      if (action === 'replyLength') {
        const preference = String(req.body.replyLengthPreference || '').trim();
        if (!['low', 'medium', 'high'].includes(preference)) {
          return res.status(400).json(apiError('请选择有效的回复长度。', 'REPLY_LENGTH_INVALID'));
        }
        await updateUserReplyLengthPreference(userId, preference);
        req.session.user.reply_length_preference = preference;
        return res.json(apiOk(await buildProfileData(userId)));
      }

      if (action === 'chatDisplay') {
        const count = Number.parseInt(String(req.body.chatVisibleMessageCount || '').trim(), 10);
        if (!Number.isFinite(count) || count < 4 || count > 80) {
          return res
            .status(400)
            .json(apiError('聊天页默认显示数量请填写 4 到 80 之间的整数。', 'CHAT_DISPLAY_INVALID'));
        }
        await updateUserChatVisibleMessageCount(userId, count);
        req.session.user.chat_visible_message_count = Math.max(4, Math.min(80, count));
        return res.json(apiOk(await buildProfileData(userId)));
      }

      if (action === 'chatFont') {
        const fontId = Number.parseInt(String(req.body.chatFontId || '0'), 10) || null;
        await updateUserChatFontPreference(userId, fontId);
        req.session.user.chat_font_id = fontId || null;
        return res.json(apiOk(await buildProfileData(userId)));
      }

      if (action === 'password') {
        const currentPassword = String(req.body.currentPassword || '').trim();
        const newPassword = String(req.body.newPassword || '').trim();
        const confirmPassword = String(req.body.confirmPassword || '').trim();
        if (!currentPassword || !newPassword || !confirmPassword) {
          return res.status(400).json(apiError('改密码这几项得填完整。', 'PASSWORD_FIELDS_REQUIRED'));
        }
        if (newPassword.length < 6) {
          return res.status(400).json(apiError('新密码至少 6 位。', 'PASSWORD_TOO_SHORT'));
        }
        if (newPassword !== confirmPassword) {
          return res.status(400).json(apiError('两次输入的新密码不一致。', 'PASSWORD_MISMATCH'));
        }
        const authUser = await findUserAuthById(userId);
        if (!authUser) {
          return res.status(401).json(apiError('用户不存在或会话失效', 'UNAUTHORIZED'));
        }
        const valid = await verifyPassword(currentPassword, authUser.password_hash);
        if (!valid) {
          return res.status(400).json(apiError('当前密码不对。', 'CURRENT_PASSWORD_INVALID'));
        }
        const same = await verifyPassword(newPassword, authUser.password_hash);
        if (same) {
          return res.status(400).json(apiError('新密码不能和现在这个一样。', 'PASSWORD_UNCHANGED'));
        }
        const passwordHash = await hashPassword(newPassword);
        await updatePasswordHash(userId, passwordHash);
        return res.json(apiOk(await buildProfileData(userId)));
      }

      return res
        .status(400)
        .json(apiError('不支持的资料操作（JSON 版仅支持 username/privacy/replyLength/chatDisplay/chatFont/password）。', 'PROFILE_ACTION_UNSUPPORTED'));
    } catch (error) {
      return next(error);
    }
  });

  // ---------------------------------------------------------------------------
  // 会话批量管理
  // ---------------------------------------------------------------------------

  // POST /api/v2/conversations/bulk —— 批量软删/归档/恢复。复用 bulkSoftDelete/Archive/Restore。
  app.post('/api/v2/conversations/bulk', requireAuthJson, async (req, res, next) => {
    try {
      const action = String(req.body.action || '').trim();
      const ids = normalizeConversationIds(req.body.conversationIds);
      if (!ids.length) {
        return res.status(400).json(apiError('请先选择至少一条会话。', 'CONVERSATION_IDS_REQUIRED'));
      }
      const userId = req.session.user.id;
      if (action === 'archive') {
        await bulkArchiveUserConversations(userId, ids);
      } else if (action === 'restore') {
        await bulkRestoreUserConversations(userId, ids);
      } else if (action === 'delete') {
        await bulkSoftDeleteUserConversations(userId, ids);
      } else {
        return res.status(400).json(apiError('不支持的批量操作。', 'BULK_ACTION_UNSUPPORTED'));
      }
      return res.json(apiOk({ action, count: ids.length, ids }));
    } catch (error) {
      return next(error);
    }
  });

  // ---------------------------------------------------------------------------
  // 角色（我的角色 / 增删改 / 点赞 / 评论）
  // ---------------------------------------------------------------------------

  // GET /api/v2/characters/mine —— 当前用户创建的角色列表。复用 listUserCharacters。输出 camelCase。
  app.get('/api/v2/characters/mine', requireAuthJson, async (req, res, next) => {
    try {
      const rows = await listUserCharacters(req.session.user.id);
      return res.json(apiOk({ characters: toApiCharacters(rows) }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/characters —— 新建角色（multipart 头像/背景）。复用 uploadCharacterImages + createCharacter。
  app.post('/api/v2/characters', requireAuthJson, uploadCharacterImages, async (req, res, next) => {
    try {
      await ensureCharacterImageColumns();
      const name = clampCharacterField(req.body.name);
      if (!name) {
        cleanupUploadedCharacterFiles(req.files);
        return res.status(400).json(apiError('角色名称不能为空。', 'CHARACTER_NAME_REQUIRED'));
      }
      const uploadedPaths = getUploadedCharacterImagePaths(req.files);
      const promptProfileItems = buildCharacterPromptProfileFromForm(req.body);
      const payload = {
        name,
        summary: clampCharacterField(req.body.summary),
        personality: clampCharacterField(req.body.traitDescription),
        firstMessage: clampCharacterField(req.body.firstMessage),
        promptProfileJson: JSON.stringify(promptProfileItems),
        visibility:
          String(req.body.visibility || 'public').trim() === 'private' ? 'private' : 'public',
        isNsfw: String(req.body.isNsfw || '').trim() === '1',
        tags: req.body.tags,
        avatarImagePath: uploadedPaths.avatarImagePath,
        backgroundImagePath: uploadedPaths.backgroundImagePath,
      };
      const characterId = await createCharacter(req.session.user.id, payload);
      return res.json(apiOk({ id: characterId }));
    } catch (error) {
      cleanupUploadedCharacterFiles(req.files);
      return next(error);
    }
  });

  // POST /api/v2/characters/:id —— 更新角色（multipart 头像/背景可选）。复用 updateCharacter。
  app.post('/api/v2/characters/:id', requireAuthJson, uploadCharacterImages, async (req, res, next) => {
    try {
      const characterId = safeParseId(parseIdParam, req.params.id, '角色 ID');
      if (!characterId) {
        cleanupUploadedCharacterFiles(req.files);
        return res.status(400).json(apiError('角色 ID 不合法。', 'INVALID_CHARACTER_ID'));
      }
      await ensureCharacterImageColumns();
      const character = await getCharacterById(characterId, req.session.user.id);
      if (!character) {
        cleanupUploadedCharacterFiles(req.files);
        return res.status(404).json(apiError('角色不存在或无权编辑。', 'CHARACTER_NOT_FOUND'));
      }
      const name = clampCharacterField(req.body.name);
      if (!name) {
        cleanupUploadedCharacterFiles(req.files);
        return res.status(400).json(apiError('角色名称不能为空。', 'CHARACTER_NAME_REQUIRED'));
      }
      const uploadedPaths = getUploadedCharacterImagePaths(req.files);
      const avatarImagePath = uploadedPaths.avatarImagePath || character.avatar_image_path || null;
      const backgroundImagePath =
        uploadedPaths.backgroundImagePath || character.background_image_path || null;
      const promptProfileItems = buildCharacterPromptProfileFromForm(req.body);
      const payload = {
        name,
        summary: clampCharacterField(req.body.summary),
        personality: clampCharacterField(req.body.traitDescription),
        firstMessage: clampCharacterField(req.body.firstMessage),
        promptProfileJson: JSON.stringify(promptProfileItems),
        visibility:
          String(req.body.visibility || 'public').trim() === 'private' ? 'private' : 'public',
        isNsfw: String(req.body.isNsfw || '').trim() === '1',
        tags: req.body.tags,
        avatarImagePath,
        backgroundImagePath,
      };
      await updateCharacter(characterId, req.session.user.id, payload);
      if (uploadedPaths.avatarImagePath && character.avatar_image_path) {
        deleteStoredImageIfOwned(character.avatar_image_path);
      }
      if (uploadedPaths.backgroundImagePath && character.background_image_path) {
        deleteStoredImageIfOwned(character.background_image_path);
      }
      return res.json(apiOk({ id: characterId }));
    } catch (error) {
      cleanupUploadedCharacterFiles(req.files);
      return next(error);
    }
  });

  // POST /api/v2/characters/:id/delete —— 删除角色（仅未开过对话的）。复用 deleteCharacterSafely。
  app.post('/api/v2/characters/:id/delete', requireAuthJson, async (req, res, next) => {
    try {
      const characterId = safeParseId(parseIdParam, req.params.id, '角色 ID');
      if (!characterId) {
        return res.status(400).json(apiError('角色 ID 不合法。', 'INVALID_CHARACTER_ID'));
      }
      try {
        await deleteCharacterSafely(characterId, req.session.user.id);
      } catch (error) {
        if (error.code === 'CHARACTER_NOT_FOUND') {
          return res.status(404).json(apiError('角色不存在或无权删除。', 'CHARACTER_NOT_FOUND'));
        }
        if (error.code === 'CHARACTER_HAS_CONVERSATIONS') {
          return res.status(409).json(
            apiError(
              `这个角色下面还有 ${error.conversationCount} 条对话记录，目前只允许删除“从未开过对话”的角色。`,
              'CHARACTER_HAS_CONVERSATIONS',
              { conversationCount: error.conversationCount }
            )
          );
        }
        throw error;
      }
      return res.json(apiOk({ id: characterId }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/characters/public/:id/like —— 点赞/取消点赞。复用 toggleCharacterLike + 现有限流。
  app.post('/api/v2/characters/public/:id/like', requireAuthJson, async (req, res, next) => {
    try {
      const characterId = safeParseId(parseIdParam, req.params.id, '角色 ID');
      if (!characterId) {
        return res.status(400).json(apiError('角色 ID 不合法。', 'INVALID_CHARACTER_ID'));
      }
      const limited = await hitLimit(`rate:character-like:${req.session.user.id}`, 60, 60);
      if (limited) {
        return res.status(429).json(apiError('操作太频繁，请稍后再试。', 'RATE_LIMITED'));
      }
      try {
        const result = await toggleCharacterLike(characterId, req.session.user.id, {
          includeNsfw: canShowNsfw(req),
        });
        return res.json(apiOk(result));
      } catch (error) {
        if (error.code === 'CHARACTER_NOT_FOUND') {
          return res.status(404).json(apiError('角色不存在或暂不可公开查看。', 'CHARACTER_NOT_FOUND'));
        }
        throw error;
      }
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/characters/public/:id/comments —— 发表评论。复用 addCharacterComment + 现有限流。
  app.post('/api/v2/characters/public/:id/comments', requireAuthJson, async (req, res, next) => {
    try {
      const characterId = safeParseId(parseIdParam, req.params.id, '角色 ID');
      if (!characterId) {
        return res.status(400).json(apiError('角色 ID 不合法。', 'INVALID_CHARACTER_ID'));
      }
      const limited = await hitLimit(
        `rate:character-comment:${req.session.user.id}:${getClientIp(req)}`,
        60,
        12
      );
      if (limited) {
        return res.status(429).json(apiError('评论太频繁，请稍后再试。', 'RATE_LIMITED'));
      }
      const body = req.body.commentBody ?? req.body.body;
      try {
        await addCharacterComment(characterId, req.session.user.id, body, {
          includeNsfw: canShowNsfw(req),
        });
      } catch (error) {
        if (error.code === 'COMMENT_EMPTY') {
          return res.status(400).json(apiError('评论内容不能为空。', 'COMMENT_EMPTY'));
        }
        if (error.code === 'CHARACTER_NOT_FOUND') {
          return res.status(404).json(apiError('角色不存在或暂不可公开查看。', 'CHARACTER_NOT_FOUND'));
        }
        throw error;
      }
      const comments = await listCharacterComments(characterId, 50);
      return res.json(apiOk({ comments }));
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/characters/public/:id/comments —— 评论列表。复用 listCharacterComments。
  app.get('/api/v2/characters/public/:id/comments', async (req, res, next) => {
    try {
      const characterId = safeParseId(parseIdParam, req.params.id, '角色 ID');
      if (!characterId) {
        return res.status(400).json(apiError('角色 ID 不合法。', 'INVALID_CHARACTER_ID'));
      }
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit || '50', 10) || 50));
      const comments = await listCharacterComments(characterId, limit);
      return res.json(apiOk({ comments }));
    } catch (error) {
      return next(error);
    }
  });

  // ---------------------------------------------------------------------------
  // 站内信已读
  // ---------------------------------------------------------------------------

  // POST /api/v2/site-messages/:id/read —— 单条已读。复用 markSiteMessageRead。
  app.post('/api/v2/site-messages/:id/read', requireAuthJson, async (req, res, next) => {
    try {
      const messageId = safeParseId(parseIdParam, req.params.id, '站内信 ID');
      if (!messageId) {
        return res.status(400).json(apiError('站内信 ID 不合法。', 'INVALID_MESSAGE_ID'));
      }
      await markSiteMessageRead(req.session.user.id, messageId);
      return res.json(apiOk({ id: messageId }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/site-messages/read-all —— 全部已读。复用 markAllSiteMessagesRead。
  app.post('/api/v2/site-messages/read-all', requireAuthJson, async (req, res, next) => {
    try {
      await markAllSiteMessagesRead(req.session.user.id);
      return res.json(apiOk({}));
    } catch (error) {
      return next(error);
    }
  });

  // ---------------------------------------------------------------------------
  // 工单 Support
  // ---------------------------------------------------------------------------

  // GET /api/v2/support —— 工单列表。复用 listSupportTicketsForUser。输出 camelCase。
  app.get('/api/v2/support', requireAuthJson, async (req, res, next) => {
    try {
      const tickets = await listSupportTicketsForUser(req.session.user.id, { limit: 120 });
      return res.json(apiOk({ tickets: toApiSupportTickets(tickets) }));
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/support/:id —— 工单详情（含消息）。复用 getSupportTicketDetailForUser。输出 camelCase。
  app.get('/api/v2/support/:id', requireAuthJson, async (req, res, next) => {
    try {
      const ticketId = safeParseId(parseIdParam, req.params.id, '工单 ID');
      if (!ticketId) {
        return res.status(400).json(apiError('工单 ID 不合法。', 'INVALID_TICKET_ID'));
      }
      const detail = await getSupportTicketDetailForUser(req.session.user.id, ticketId);
      if (!detail) {
        return res.status(404).json(apiError('工单不存在或无权访问。', 'SUPPORT_TICKET_NOT_FOUND'));
      }
      return res.json(
        apiOk({
          ticket: toApiSupportTicket(detail.ticket),
          messages: toApiSupportMessages(detail.messages),
        })
      );
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/support —— 建单。复用 createSupportTicket。输出 camelCase。
  app.post('/api/v2/support', requireAuthJson, async (req, res, next) => {
    try {
      const ticket = await createSupportTicket(req.session.user.id, req.body, {
        currentUrl: req.get('referer') || '',
      });
      return res.json(apiOk({ ticket: toApiSupportTicket(ticket) }));
    } catch (error) {
      return handleSupportError(error, res, next);
    }
  });

  // POST /api/v2/support/:id/reply —— 追加回复。复用 addUserSupportTicketMessage。输出 camelCase。
  app.post('/api/v2/support/:id/reply', requireAuthJson, async (req, res, next) => {
    try {
      const ticketId = safeParseId(parseIdParam, req.params.id, '工单 ID');
      if (!ticketId) {
        return res.status(400).json(apiError('工单 ID 不合法。', 'INVALID_TICKET_ID'));
      }
      const ticket = await addUserSupportTicketMessage(
        req.session.user.id,
        ticketId,
        req.body.body
      );
      return res.json(apiOk({ ticket: toApiSupportTicket(ticket) }));
    } catch (error) {
      return handleSupportError(error, res, next);
    }
  });

  // POST /api/v2/support/:id/close —— 关闭工单（可带评分/评论）。复用 closeSupportTicketByUser。
  app.post('/api/v2/support/:id/close', requireAuthJson, async (req, res, next) => {
    try {
      const ticketId = safeParseId(parseIdParam, req.params.id, '工单 ID');
      if (!ticketId) {
        return res.status(400).json(apiError('工单 ID 不合法。', 'INVALID_TICKET_ID'));
      }
      const ticket = await closeSupportTicketByUser(req.session.user.id, ticketId, req.body);
      return res.json(apiOk({ ticket: toApiSupportTicket(ticket) }));
    } catch (error) {
      return handleSupportError(error, res, next);
    }
  });

  if (logger?.debug) {
    logger.debug('Registered v2 JSON user-workspace API routes', {
      routes: [
        'GET /api/v2/profile',
        'POST /api/v2/profile',
        'POST /api/v2/conversations/bulk',
        'GET /api/v2/characters/mine',
        'POST /api/v2/characters',
        'POST /api/v2/characters/:id',
        'POST /api/v2/characters/:id/delete',
        'POST /api/v2/characters/public/:id/like',
        'POST /api/v2/characters/public/:id/comments',
        'GET /api/v2/characters/public/:id/comments',
        'POST /api/v2/site-messages/:id/read',
        'POST /api/v2/site-messages/read-all',
        'GET /api/v2/support',
        'GET /api/v2/support/:id',
        'POST /api/v2/support',
        'POST /api/v2/support/:id/reply',
        'POST /api/v2/support/:id/close',
      ],
    });
  }
}

module.exports = { registerV2UserRoutes };
