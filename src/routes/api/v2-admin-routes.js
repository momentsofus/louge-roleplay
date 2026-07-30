/**
 * @file src/routes/api/v2-admin-routes.js
 * @description 管理后台 JSON API（v2）：为 Next 前端 SPA 提供 fetch 友好的后台管理接口。
 *   - 覆盖 API_CONTRACT §2.8 全部分组：用户 / 角色卡 / 会话审计 / 套餐 / 预设模型 / 供应商 /
 *     提示词 / 字体 / 站内信 / 通知 / 工单 / 日志 / 仪表盘。
 *   - GET 返回列表/详情 JSON；POST 返回 apiOk/apiError 信封（绝不 302、绝不渲染 HTML 错误页）。
 *   - 鉴权用 requireAdminJson：未登录 401 JSON、非管理员 403 JSON（不 302、不渲染 HTML）。
 *     与旧表单后台共用同一份 service 层，业务逻辑完全复用，绝不重写。
 *   - 写接口仍走全局 csrfProtection（前端带 X-CSRF-Token，或同源 Origin/Referer 兜底）。
 *   - 不破坏任何旧 /admin/* 表单路由，本文件仅新增 /api/v2/admin/* 接口。
 */

const { apiOk, apiError } = require('../../server-helpers/view-models');
const { isValidationError } = require('../web/admin/admin-route-utils');
const {
  getNotificationPageScopeOptions,
} = require('../../server-helpers/notification-page-scopes');

/**
 * 安全解析路径/字段 ID：失败返回 null（由调用方回 400 JSON），避免抛错走 HTML 错误页。
 */
function safeParseId(parseIdParam, value, fieldLabel) {
  try {
    return parseIdParam(value, fieldLabel);
  } catch (_) {
    return null;
  }
}

/**
 * 安全解析整数字段：失败返回 fallback，避免把 admin 表单解析的“抛错→HTML 错误页”带进 JSON API。
 */
function safeInt(parseIntegerField, value, fieldLabel, defaultValue, min) {
  try {
    return parseIntegerField(value, { fieldLabel, defaultValue, min });
  } catch (_) {
    return defaultValue;
  }
}

/**
 * 统一处理 service 抛出的“可预期校验错误”：转成 400 JSON；否则交给全局 next（500）。
 * 复用 admin 表单路由里的 isValidationError 语义 + 常见 statusCode/code 前缀判断。
 */
function handleAdminError(error, res, next, fallbackCode = 'ADMIN_ERROR') {
  if (
    isValidationError(error) ||
    error?.statusCode === 400 ||
    String(error?.code || '').startsWith('SUPPORT_') ||
    String(error?.code || '').startsWith('SITE_MESSAGE_') ||
    String(error?.code || '').startsWith('PRESET_MODEL_') ||
    String(error?.message || '').startsWith('PRESET_MODEL_') ||
    String(error?.message || '') === 'PLAN_IN_USE'
  ) {
    return res
      .status(400)
      .json(apiError(error.message || '请求失败。', error.code || fallbackCode));
  }
  return next(error);
}

/**
 * 内存分页/筛选辅助（用于 listUsersWithPlans 这类一次性返回全量行的 service）。
 */
function paginate(rows, page, pageSize) {
  const total = rows.length;
  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1;
  const safeSize = Number.isSafeInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 200) : 25;
  const start = (safePage - 1) * safeSize;
  const items = rows.slice(start, start + safeSize);
  return {
    items,
    pagination: {
      page: safePage,
      pageSize: safeSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
    },
  };
}

function registerV2AdminRoutes(app, ctx) {
  const {
    findUserById,
    // 用户管理
    updateUserRole,
    updateUserStatus,
    safelyDeleteUserById,
    findPlanById,
    updateUserPlan,
    listPlans,
    listUsersWithPlans,
    grantPlanToUser,
    grantCustomEntitlementToUser,
    listUserEntitlementDetails,
    cancelPlanInstance,
    getAdminOverview,
    // 角色卡管理
    ensureCharacterImageColumns,
    deleteAdminCharacter,
    ensureCharactersStatusEnumSupportsBlocked,
    getAdminCharacterDetail,
    getAdminCharacterById,
    listAdminCharacters,
    updateAdminCharacterStatus,
    uploadTavernCards,
    previewTavernImport,
    saveImportPreview,
    loadImportPreview,
    deleteImportPreview,
    importPreviewExists,
    buildConfirmItemsFromPreview,
    confirmTavernImport,
    listImportBatches,
    listAllTags,
    // 会话审计
    getAdminConversationDetail,
    listAdminConversations,
    permanentlyDeleteConversation,
    permanentlyDeleteMessage,
    restoreConversation,
    restoreMessage,
    invalidateConversationCache,
    // 套餐
    createPlan,
    updatePlan,
    deletePlan,
    parsePlanModelsFromBody,
    validatePlanModelsAgainstProviders,
    // 预设模型
    listPresetModels,
    createPresetModel,
    updatePresetModel,
    deletePresetModel,
    // 供应商
    listProviders,
    createProvider,
    updateProvider,
    getLlmRuntimeQueueState,
    // 提示词
    listPromptBlocks,
    createPromptBlock,
    updatePromptBlock,
    reorderPromptBlocks,
    deletePromptBlock,
    buildPromptPreview,
    // 字体
    listFontsForAdmin,
    createFont,
    updateFont,
    deleteFont,
    // 站内信
    createSiteMessage,
    listSiteMessagesForAdmin,
    revokeSiteMessage,
    // 通知
    DEFAULT_SUPPORT_QR_URL,
    listNotificationsForAdmin,
    createNotification,
    updateNotification,
    deleteNotification,
    // 工单
    listSupportTicketsForAdmin,
    getSupportTicketStats,
    getSupportTicketDetailForAdmin,
    adminUpdateSupportTicket,
    addAdminSupportTicketMessage,
    // 日志
    listLogEntries,
    // 公共
    parseIdParam,
    parseIntegerField,
    parseNumberField,
    logger,
  } = ctx;

  /**
   * requireAdmin 的 JSON 变体：未登录 401、用户失效 401、非管理员 403，全部返回 JSON（不 302/不 HTML）。
   * 与 middleware/auth.js 的 requireAdmin 校验顺序一致，但不调用 hydrateSessionUser（保持只读、轻量），
   * 仅依赖既有 session.user.role + findUserById 复核状态/角色，避免重写鉴权逻辑。
   */
  async function requireAdminJson(req, res, next) {
    try {
      if (!req.session?.user?.id) {
        return res.status(401).json(apiError('需要登录', 'UNAUTHORIZED'));
      }
      const user = await findUserById(req.session.user.id);
      if (!user || String(user.status || 'active') !== 'active') {
        return res.status(401).json(apiError('用户不存在或会话失效', 'UNAUTHORIZED'));
      }
      // 以数据库最新角色为准，顺带回写 session，防止旧 session 角色过期。
      req.session.user.role = user.role || 'user';
      req.session.user.status = user.status || 'active';
      if (req.session.user.role !== 'admin') {
        logger?.warn?.('Forbidden admin JSON access attempt', {
          requestId: req.requestId,
          userId: req.session.user.id,
          role: req.session.user.role,
          path: req.path,
        });
        return res.status(403).json(apiError('这里只有管理员能进。', 'FORBIDDEN'));
      }
      return next();
    } catch (error) {
      return next(error);
    }
  }

  // ===========================================================================
  // 仪表盘
  // ===========================================================================

  // GET /api/v2/admin/overview —— 系统总览（复用 getAdminOverview，含运行队列状态）。
  app.get('/api/v2/admin/overview', requireAdminJson, async (_req, res, next) => {
    try {
      const overview = await getAdminOverview({
        runtimeQueueState: getLlmRuntimeQueueState ? getLlmRuntimeQueueState() : null,
      });
      return res.json(apiOk({ overview }));
    } catch (error) {
      return next(error);
    }
  });

  // ===========================================================================
  // 用户管理
  // ===========================================================================

  // GET /api/v2/admin/users —— 用户列表（内存分页/筛选：keyword/role/status）。复用 listUsersWithPlans + listPlans。
  app.get('/api/v2/admin/users', requireAdminJson, async (req, res, next) => {
    try {
      const [users, plans] = await Promise.all([listUsersWithPlans(), listPlans()]);
      const keyword = String(req.query.keyword || req.query.q || '').trim().toLowerCase();
      const role = String(req.query.role || '').trim();
      const status = String(req.query.status || '').trim();
      let filtered = users;
      if (keyword) {
        filtered = filtered.filter((u) =>
          [u.username, u.nickname, u.email, u.phone, u.public_id]
            .map((v) => String(v || '').toLowerCase())
            .some((v) => v.includes(keyword))
        );
      }
      if (role && ['user', 'admin'].includes(role)) {
        filtered = filtered.filter((u) => String(u.role || 'user') === role);
      }
      if (status && ['active', 'blocked'].includes(status)) {
        filtered = filtered.filter((u) => String(u.status || 'active') === status);
      }
      const page = safeInt(parseIntegerField, req.query.page, '页码', 1, 1);
      const pageSize = safeInt(parseIntegerField, req.query.pageSize, '分页大小', 25, 1);
      const { items, pagination } = paginate(filtered, page, pageSize);
      return res.json(
        apiOk({
          users: items,
          plans,
          pagination,
          filters: { keyword, role, status },
        })
      );
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/admin/users/:userId —— 用户详情（含套餐与权益明细）。复用 findUserById + listPlans + listUserEntitlementDetails。
  app.get('/api/v2/admin/users/:userId', requireAdminJson, async (req, res, next) => {
    try {
      const userId = safeParseId(parseIdParam, req.params.userId, '用户 ID');
      if (!userId) return res.status(400).json(apiError('用户 ID 不合法。', 'INVALID_USER_ID'));
      const [user, plans, entitlements] = await Promise.all([
        findUserById(userId),
        listPlans(),
        listUserEntitlementDetails(userId).catch(() => ({ instances: [], accounts: [], ledger: [] })),
      ]);
      if (!user) return res.status(404).json(apiError('用户不存在。', 'USER_NOT_FOUND'));
      return res.json(apiOk({ user, plans, entitlements }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/users/:userId/role —— 调整角色。复用 updateUserRole。
  app.post('/api/v2/admin/users/:userId/role', requireAdminJson, async (req, res, next) => {
    try {
      const userId = safeParseId(parseIdParam, req.params.userId, '用户 ID');
      if (!userId) return res.status(400).json(apiError('用户 ID 不合法。', 'INVALID_USER_ID'));
      const role = String(req.body.role || 'user').trim();
      if (!['user', 'admin'].includes(role)) {
        return res.status(400).json(apiError('角色类型不支持。', 'ROLE_INVALID'));
      }
      await updateUserRole(userId, role);
      return res.json(apiOk({ userId, role }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/users/:userId/plan —— 调整套餐订阅。复用 findPlanById + updateUserPlan。
  app.post('/api/v2/admin/users/:userId/plan', requireAdminJson, async (req, res, next) => {
    try {
      const userId = safeParseId(parseIdParam, req.params.userId, '用户 ID');
      if (!userId) return res.status(400).json(apiError('用户 ID 不合法。', 'INVALID_USER_ID'));
      const planId = safeParseId(parseIdParam, req.body.planId, '套餐 ID');
      if (!planId) return res.status(400).json(apiError('套餐 ID 不合法。', 'INVALID_PLAN_ID'));
      const plan = await findPlanById(planId);
      if (!plan) return res.status(404).json(apiError('套餐不存在。', 'PLAN_NOT_FOUND'));
      await updateUserPlan(userId, planId, {
        startsAt: req.body.startsAt || null,
        endsAt: req.body.endsAt || null,
        autoRenew: req.body.autoRenew === '1' || req.body.autoRenew === true,
        sourceType: 'admin',
        createdByAdminId: req.session?.user?.id || null,
      });
      return res.json(apiOk({ userId, planId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/users/:userId/entitlements/add —— 追加套餐权益包（addon）。复用 grantPlanToUser。
  app.post('/api/v2/admin/users/:userId/entitlements/add', requireAdminJson, async (req, res, next) => {
    try {
      const userId = safeParseId(parseIdParam, req.params.userId, '用户 ID');
      if (!userId) return res.status(400).json(apiError('用户 ID 不合法。', 'INVALID_USER_ID'));
      const planId = safeParseId(parseIdParam, req.body.planId, '套餐 ID');
      if (!planId) return res.status(400).json(apiError('套餐 ID 不合法。', 'INVALID_PLAN_ID'));
      const plan = await findPlanById(planId);
      if (!plan) return res.status(404).json(apiError('套餐不存在。', 'PLAN_NOT_FOUND'));
      await grantPlanToUser(userId, planId, {
        instanceType: 'addon',
        startsAt: req.body.startsAt || null,
        endsAt: req.body.endsAt || null,
        sourceType: 'admin',
        title: req.body.title || plan.name,
        note: req.body.note || null,
        createdByAdminId: req.session?.user?.id || null,
      });
      return res.json(apiOk({ userId, planId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/users/:userId/entitlements/custom —— 自定义权益包。复用 grantCustomEntitlementToUser。
  app.post('/api/v2/admin/users/:userId/entitlements/custom', requireAdminJson, async (req, res, next) => {
    try {
      const userId = safeParseId(parseIdParam, req.params.userId, '用户 ID');
      if (!userId) return res.status(400).json(apiError('用户 ID 不合法。', 'INVALID_USER_ID'));
      await grantCustomEntitlementToUser(userId, {
        title: req.body.title || '自定义权益包',
        note: req.body.note || null,
        requestQuota: safeInt(parseIntegerField, req.body.requestQuota, '请求额度', 0, 0),
        tokenQuota: safeInt(parseIntegerField, req.body.tokenQuota, '文字额度', 0, 0),
        quotaPeriod: String(req.body.quotaPeriod || 'lifetime').trim(),
        startsAt: req.body.startsAt || null,
        endsAt: req.body.endsAt || null,
        sourceType: 'admin',
        createdByAdminId: req.session?.user?.id || null,
      });
      return res.json(apiOk({ userId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/users/:userId/entitlements/:instanceId/cancel —— 取消某个权益实例。复用 cancelPlanInstance。
  app.post(
    '/api/v2/admin/users/:userId/entitlements/:instanceId/cancel',
    requireAdminJson,
    async (req, res, next) => {
      try {
        const userId = safeParseId(parseIdParam, req.params.userId, '用户 ID');
        if (!userId) return res.status(400).json(apiError('用户 ID 不合法。', 'INVALID_USER_ID'));
        const instanceId = safeParseId(parseIdParam, req.params.instanceId, '权益实例 ID');
        if (!instanceId) {
          return res.status(400).json(apiError('权益实例 ID 不合法。', 'INVALID_INSTANCE_ID'));
        }
        await cancelPlanInstance(userId, instanceId, req.session?.user?.id || null);
        return res.json(apiOk({ userId, instanceId }));
      } catch (error) {
        return handleAdminError(error, res, next);
      }
    }
  );

  // POST /api/v2/admin/users/:userId/status —— 启用/禁用用户。复用 updateUserStatus。
  app.post('/api/v2/admin/users/:userId/status', requireAdminJson, async (req, res, next) => {
    try {
      const userId = safeParseId(parseIdParam, req.params.userId, '用户 ID');
      if (!userId) return res.status(400).json(apiError('用户 ID 不合法。', 'INVALID_USER_ID'));
      const status = String(req.body.status || 'active').trim();
      if (!['active', 'blocked'].includes(status)) {
        return res.status(400).json(apiError('用户状态不支持。', 'STATUS_INVALID'));
      }
      if (Number(req.session?.user?.id || 0) === Number(userId) && status === 'blocked') {
        return res.status(400).json(apiError('不能禁用当前登录的管理员账号。', 'CANNOT_BLOCK_SELF'));
      }
      await updateUserStatus(userId, status);
      return res.json(apiOk({ userId, status }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/users/:userId/delete —— 删除用户（有业务数据则降级为禁用）。复用 safelyDeleteUserById。
  app.post('/api/v2/admin/users/:userId/delete', requireAdminJson, async (req, res, next) => {
    try {
      const userId = safeParseId(parseIdParam, req.params.userId, '用户 ID');
      if (!userId) return res.status(400).json(apiError('用户 ID 不合法。', 'INVALID_USER_ID'));
      if (Number(req.session?.user?.id || 0) === Number(userId)) {
        return res.status(400).json(apiError('不能删除当前登录的管理员账号。', 'CANNOT_DELETE_SELF'));
      }
      const user = await findUserById(userId);
      if (!user) return res.status(404).json(apiError('用户不存在。', 'USER_NOT_FOUND'));
      const result = await safelyDeleteUserById(userId);
      if (!result.deleted && result.blocked) {
        return res.json(
          apiOk({
            userId,
            deleted: false,
            blocked: true,
            message: '该用户已有角色、会话、订阅或用量记录，已改为禁用，避免误删业务数据。',
          })
        );
      }
      return res.json(apiOk({ userId, deleted: true, blocked: false }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // ===========================================================================
  // 角色卡管理
  // ===========================================================================

  // GET /api/v2/admin/characters —— 全局角色卡列表（分页/筛选）。复用 listAdminCharacters。
  app.get('/api/v2/admin/characters', requireAdminJson, async (req, res, next) => {
    try {
      const characterResult = await listAdminCharacters({
        keyword: req.query.keyword,
        userId: req.query.userId,
        status: req.query.status,
        visibility: req.query.visibility,
        page: safeInt(parseIntegerField, req.query.page, '页码', 1, 1),
        pageSize: safeInt(parseIntegerField, req.query.pageSize, '分页大小', 25, 1),
      });
      return res.json(apiOk(characterResult));
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/admin/characters/:characterId —— 角色卡详情。复用 getAdminCharacterDetail。
  app.get('/api/v2/admin/characters/:characterId', requireAdminJson, async (req, res, next) => {
    try {
      const characterId = safeParseId(parseIdParam, req.params.characterId, '角色卡 ID');
      if (!characterId) {
        return res.status(400).json(apiError('角色卡 ID 不合法。', 'INVALID_CHARACTER_ID'));
      }
      const detail = await getAdminCharacterDetail(characterId);
      if (!detail) return res.status(404).json(apiError('角色卡不存在。', 'CHARACTER_NOT_FOUND'));
      return res.json(apiOk({ detail }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/characters/import/preview —— 上传酒馆卡解析预览（multipart）。复用 uploadTavernCards + previewTavernImport。
  app.post(
    '/api/v2/admin/characters/import/preview',
    requireAdminJson,
    uploadTavernCards,
    async (req, res, next) => {
      try {
        await ensureCharacterImageColumns();
        const files = Array.isArray(req.files) ? req.files : [];
        if (!files.length) {
          return res
            .status(400)
            .json(apiError('请选择至少一个 PNG 或 JSON 酒馆卡文件。', 'IMPORT_FILES_REQUIRED'));
        }
        const [previewItems, batches, allTags] = await Promise.all([
          previewTavernImport(files, req.session.user.id),
          listImportBatches(10),
          listAllTags(),
        ]);
        const previewToken = await saveImportPreview(previewItems);
        req.session.tavernImportPreviewToken = previewToken;
        return res.json(apiOk({ previewItems, previewToken, batches, allTags }));
      } catch (error) {
        return handleAdminError(error, res, next);
      }
    }
  );

  // POST /api/v2/admin/characters/import/confirm —— 确认导入。复用 loadImportPreview + buildConfirmItemsFromPreview + confirmTavernImport。
  app.post('/api/v2/admin/characters/import/confirm', requireAdminJson, async (req, res, next) => {
    try {
      await ensureCharacterImageColumns();
      const previewToken = String(
        req.body.previewToken || req.session.tavernImportPreviewToken || ''
      ).trim();
      const previewStillExists = await importPreviewExists(previewToken);
      const previewItems = previewStillExists ? await loadImportPreview(previewToken) : [];
      if (!previewStillExists || !previewItems.length) {
        return res
          .status(400)
          .json(apiError('导入预览已过期或不存在，请重新上传解析后再确认。', 'IMPORT_PREVIEW_EXPIRED'));
      }
      const submittedItems = buildConfirmItemsFromPreview(previewItems, req.body);
      const importResult = await confirmTavernImport(req.session.user.id, submittedItems);
      await deleteImportPreview(previewToken);
      req.session.tavernImportPreviewToken = undefined;
      return res.json(apiOk({ importResult }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/characters/:characterId/status —— 调整角色卡状态。复用 updateAdminCharacterStatus。
  app.post('/api/v2/admin/characters/:characterId/status', requireAdminJson, async (req, res, next) => {
    try {
      const characterId = safeParseId(parseIdParam, req.params.characterId, '角色卡 ID');
      if (!characterId) {
        return res.status(400).json(apiError('角色卡 ID 不合法。', 'INVALID_CHARACTER_ID'));
      }
      const status = String(req.body.status || '').trim();
      if (!['draft', 'published', 'blocked'].includes(status)) {
        return res.status(400).json(apiError('角色卡状态不支持。', 'STATUS_INVALID'));
      }
      const character = await getAdminCharacterById(characterId);
      if (!character) return res.status(404).json(apiError('角色卡不存在。', 'CHARACTER_NOT_FOUND'));
      await ensureCharactersStatusEnumSupportsBlocked();
      await updateAdminCharacterStatus(characterId, status);
      return res.json(apiOk({ characterId, status }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/characters/:characterId/delete —— 删除角色卡。复用 deleteAdminCharacter。
  app.post('/api/v2/admin/characters/:characterId/delete', requireAdminJson, async (req, res, next) => {
    try {
      const characterId = safeParseId(parseIdParam, req.params.characterId, '角色卡 ID');
      if (!characterId) {
        return res.status(400).json(apiError('角色卡 ID 不合法。', 'INVALID_CHARACTER_ID'));
      }
      const character = await getAdminCharacterById(characterId);
      if (!character) return res.status(404).json(apiError('角色卡不存在。', 'CHARACTER_NOT_FOUND'));
      await deleteAdminCharacter(characterId);
      return res.json(apiOk({ characterId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // ===========================================================================
  // 会话审计
  // ===========================================================================

  // GET /api/v2/admin/conversations —— 全局会话列表（分页/筛选）。复用 listAdminConversations。
  app.get('/api/v2/admin/conversations', requireAdminJson, async (req, res, next) => {
    try {
      const conversationResult = await listAdminConversations({
        userId: req.query.userId,
        characterId: req.query.characterId,
        date: req.query.date,
        status: req.query.status,
        page: safeInt(parseIntegerField, req.query.page, '页码', 1, 1),
        pageSize: safeInt(parseIntegerField, req.query.pageSize, '分页大小', 25, 1),
      });
      return res.json(apiOk(conversationResult));
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/admin/conversations/:conversationId —— 会话详情（含消息树）。复用 getAdminConversationDetail。
  app.get('/api/v2/admin/conversations/:conversationId', requireAdminJson, async (req, res, next) => {
    try {
      const conversationId = safeParseId(parseIdParam, req.params.conversationId, '会话 ID');
      if (!conversationId) {
        return res.status(400).json(apiError('会话 ID 不合法。', 'INVALID_CONVERSATION_ID'));
      }
      const detail = await getAdminConversationDetail(conversationId);
      if (!detail) return res.status(404).json(apiError('这条对话记录不存在。', 'CONVERSATION_NOT_FOUND'));
      return res.json(apiOk({ detail }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/conversations/:conversationId/restore —— 恢复软删会话。复用 restoreConversation。
  app.post('/api/v2/admin/conversations/:conversationId/restore', requireAdminJson, async (req, res, next) => {
    try {
      const conversationId = safeParseId(parseIdParam, req.params.conversationId, '会话 ID');
      if (!conversationId) {
        return res.status(400).json(apiError('会话 ID 不合法。', 'INVALID_CONVERSATION_ID'));
      }
      await restoreConversation(conversationId);
      return res.json(apiOk({ conversationId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/conversations/:conversationId/permanent-delete —— 永久删除会话。复用 permanentlyDeleteConversation。
  app.post(
    '/api/v2/admin/conversations/:conversationId/permanent-delete',
    requireAdminJson,
    async (req, res, next) => {
      try {
        const conversationId = safeParseId(parseIdParam, req.params.conversationId, '会话 ID');
        if (!conversationId) {
          return res.status(400).json(apiError('会话 ID 不合法。', 'INVALID_CONVERSATION_ID'));
        }
        await permanentlyDeleteConversation(conversationId);
        return res.json(apiOk({ conversationId }));
      } catch (error) {
        return handleAdminError(error, res, next);
      }
    }
  );

  // POST /api/v2/admin/conversations/:conversationId/messages/:messageId/restore —— 恢复软删消息。复用 restoreMessage。
  app.post(
    '/api/v2/admin/conversations/:conversationId/messages/:messageId/restore',
    requireAdminJson,
    async (req, res, next) => {
      try {
        const conversationId = safeParseId(parseIdParam, req.params.conversationId, '会话 ID');
        const messageId = safeParseId(parseIdParam, req.params.messageId, '消息 ID');
        if (!conversationId || !messageId) {
          return res.status(400).json(apiError('会话或消息 ID 不合法。', 'INVALID_ID'));
        }
        await restoreMessage(conversationId, messageId);
        invalidateConversationCache(conversationId).catch(() => {});
        return res.json(apiOk({ conversationId, messageId }));
      } catch (error) {
        return handleAdminError(error, res, next);
      }
    }
  );

  // POST /api/v2/admin/conversations/:conversationId/messages/:messageId/permanent-delete —— 永久删除消息。复用 permanentlyDeleteMessage。
  app.post(
    '/api/v2/admin/conversations/:conversationId/messages/:messageId/permanent-delete',
    requireAdminJson,
    async (req, res, next) => {
      try {
        const conversationId = safeParseId(parseIdParam, req.params.conversationId, '会话 ID');
        const messageId = safeParseId(parseIdParam, req.params.messageId, '消息 ID');
        if (!conversationId || !messageId) {
          return res.status(400).json(apiError('会话或消息 ID 不合法。', 'INVALID_ID'));
        }
        try {
          await permanentlyDeleteMessage(conversationId, messageId);
        } catch (error) {
          if (error.code === 'MESSAGE_HAS_CHILDREN') {
            return res.status(409).json(
              apiError(
                `这条消息还有 ${error.childMessageCount} 条子消息，不能单独永久删除。`,
                'MESSAGE_HAS_CHILDREN',
                { childMessageCount: error.childMessageCount }
              )
            );
          }
          throw error;
        }
        invalidateConversationCache(conversationId).catch(() => {});
        return res.json(apiOk({ conversationId, messageId }));
      } catch (error) {
        return handleAdminError(error, res, next);
      }
    }
  );

  // ===========================================================================
  // 套餐
  // ===========================================================================

  // GET /api/v2/admin/plans —— 套餐列表（含概览/供应商/预设模型，便于前端配置表单）。
  app.get('/api/v2/admin/plans', requireAdminJson, async (_req, res, next) => {
    try {
      const [overview, plans, providers, presetModels] = await Promise.all([
        getAdminOverview(),
        listPlans(),
        listProviders(),
        listPresetModels({ includeDisabled: true }),
      ]);
      return res.json(apiOk({ overview, plans, providers, presetModels }));
    } catch (error) {
      return next(error);
    }
  });

  // 套餐新增/更新共享的 body → payload 构建（与旧表单路由完全一致的字段解析）。
  async function buildPlanPayload(req) {
    const presetModels = await listPresetModels({ includeDisabled: false });
    const planModels = parsePlanModelsFromBody(req.body, presetModels);
    if (!planModels.length) {
      const err = new Error('每个套餐至少要配置一个可用模型。');
      err.statusCode = 400;
      err.code = 'PLAN_MODELS_REQUIRED';
      throw err;
    }
    try {
      await validatePlanModelsAgainstProviders(planModels);
    } catch (_error) {
      const err = new Error(
        '套餐模型配置无效：请确认已在「预设模型」里启用模型，然后在套餐中选择预设模型。'
      );
      err.statusCode = 400;
      err.code = 'PLAN_MODELS_INVALID';
      throw err;
    }
    return {
      name: String(req.body.name || '').trim(),
      description: String(req.body.description || '').trim(),
      billingMode: String(req.body.billingMode || 'per_request').trim(),
      quotaPeriod: String(req.body.quotaPeriod || 'monthly').trim(),
      requestQuota: safeInt(parseIntegerField, req.body.requestQuota, '请求额度', 0, 0),
      tokenQuota: safeInt(parseIntegerField, req.body.tokenQuota, 'Token 额度', 0, 0),
      priorityWeight: safeInt(parseIntegerField, req.body.priorityWeight, '优先级权重', 0, 0),
      concurrencyLimit: safeInt(parseIntegerField, req.body.concurrencyLimit, '并发上限', 1, 1),
      maxOutputTokens: safeInt(parseIntegerField, req.body.maxOutputTokens, '最大输出 Token', 1024, 1),
      planModels,
      status: String(req.body.status || 'active').trim(),
      isDefault: String(req.body.isDefault || '') === '1' || req.body.isDefault === true,
      sortOrder: safeInt(parseIntegerField, req.body.sortOrder, '排序值', 0, 0),
    };
  }

  // POST /api/v2/admin/plans/new —— 新增套餐。复用 createPlan。
  app.post('/api/v2/admin/plans/new', requireAdminJson, async (req, res, next) => {
    try {
      const code = String(req.body.code || '').trim();
      const name = String(req.body.name || '').trim();
      if (!code || !name) {
        return res.status(400).json(apiError('新增套餐时，code 和 name 不能为空。', 'PLAN_CODE_NAME_REQUIRED'));
      }
      const payload = await buildPlanPayload(req);
      const planId = await createPlan({ code, ...payload });
      return res.json(apiOk({ planId: planId || null }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/plans/:planId —— 更新套餐。复用 updatePlan。
  app.post('/api/v2/admin/plans/:planId', requireAdminJson, async (req, res, next) => {
    try {
      const planId = safeParseId(parseIdParam, req.params.planId, '套餐 ID');
      if (!planId) return res.status(400).json(apiError('套餐 ID 不合法。', 'INVALID_PLAN_ID'));
      const plan = await findPlanById(planId);
      if (!plan) return res.status(404).json(apiError('套餐不存在。', 'PLAN_NOT_FOUND'));
      const payload = await buildPlanPayload(req);
      await updatePlan(planId, payload);
      return res.json(apiOk({ planId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/plans/:planId/delete —— 删除套餐。复用 deletePlan。
  app.post('/api/v2/admin/plans/:planId/delete', requireAdminJson, async (req, res, next) => {
    try {
      const planId = safeParseId(parseIdParam, req.params.planId, '套餐 ID');
      if (!planId) return res.status(400).json(apiError('套餐 ID 不合法。', 'INVALID_PLAN_ID'));
      const plan = await findPlanById(planId);
      if (!plan) return res.status(404).json(apiError('套餐不存在。', 'PLAN_NOT_FOUND'));
      try {
        await deletePlan(planId);
      } catch (error) {
        if (error.message === 'PLAN_IN_USE') {
          return res.status(409).json(
            apiError(
              '这个套餐已经被订阅或历史记录引用，暂时不能删除。先解绑/更换用户套餐，再删。',
              'PLAN_IN_USE'
            )
          );
        }
        throw error;
      }
      return res.json(apiOk({ planId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // ===========================================================================
  // 预设模型
  // ===========================================================================

  // GET /api/v2/admin/models —— 预设模型列表（含概览/供应商）。复用 listPresetModels。
  app.get('/api/v2/admin/models', requireAdminJson, async (_req, res, next) => {
    try {
      const [overview, providers, presetModels] = await Promise.all([
        getAdminOverview(),
        listProviders(),
        listPresetModels({ includeDisabled: true }),
      ]);
      return res.json(apiOk({ overview, providers, presetModels }));
    } catch (error) {
      return next(error);
    }
  });

  function buildPresetModelPayload(req) {
    return {
      providerId: safeInt(parseIntegerField, req.body.providerId, 'Provider', 0, 1),
      modelId: String(req.body.modelId || '').trim(),
      modelKey: String(req.body.modelKey || '').trim(),
      name: String(req.body.name || '').trim(),
      description: String(req.body.description || '').trim(),
      status: String(req.body.status || 'active').trim(),
      sortOrder: safeInt(parseIntegerField, req.body.sortOrder, '排序值', 0, 0),
    };
  }

  // POST /api/v2/admin/models/new —— 新增预设模型。复用 createPresetModel。
  app.post('/api/v2/admin/models/new', requireAdminJson, async (req, res, next) => {
    try {
      await createPresetModel(buildPresetModelPayload(req));
      return res.json(apiOk({}));
    } catch (error) {
      if (error.message === 'PRESET_MODEL_DUPLICATE_PROVIDER_MODEL') {
        return res.status(409).json(
          apiError(
            '这个 Provider 下已经有相同模型 ID 的预设。请直接编辑已有预设，或先改成另一个模型 ID。',
            'PRESET_MODEL_DUPLICATE_PROVIDER_MODEL'
          )
        );
      }
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/models/:modelId —— 更新预设模型。复用 updatePresetModel。
  app.post('/api/v2/admin/models/:modelId', requireAdminJson, async (req, res, next) => {
    try {
      const modelId = safeParseId(parseIdParam, req.params.modelId, '预设模型 ID');
      if (!modelId) return res.status(400).json(apiError('预设模型 ID 不合法。', 'INVALID_MODEL_ID'));
      await updatePresetModel(modelId, buildPresetModelPayload(req));
      return res.json(apiOk({ modelId }));
    } catch (error) {
      if (error.message === 'PRESET_MODEL_DUPLICATE_PROVIDER_MODEL') {
        return res.status(409).json(
          apiError(
            '这个 Provider 下已经有相同模型 ID 的预设，不能保存成重复项。请换一个模型 ID，或编辑已有那条预设。',
            'PRESET_MODEL_DUPLICATE_PROVIDER_MODEL'
          )
        );
      }
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/models/:modelId/delete —— 删除预设模型。复用 deletePresetModel。
  app.post('/api/v2/admin/models/:modelId/delete', requireAdminJson, async (req, res, next) => {
    try {
      const modelId = safeParseId(parseIdParam, req.params.modelId, '预设模型 ID');
      if (!modelId) return res.status(400).json(apiError('预设模型 ID 不合法。', 'INVALID_MODEL_ID'));
      try {
        await deletePresetModel(modelId);
      } catch (error) {
        if (error.message === 'PRESET_MODEL_IN_USE') {
          return res.status(409).json(
            apiError('这个预设模型仍被套餐引用。先从套餐中移除或替换后再删除。', 'PRESET_MODEL_IN_USE')
          );
        }
        throw error;
      }
      return res.json(apiOk({ modelId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // ===========================================================================
  // 供应商
  // ===========================================================================

  // GET /api/v2/admin/providers —— 供应商列表（含概览/运行队列）。复用 listProviders。
  app.get('/api/v2/admin/providers', requireAdminJson, async (_req, res, next) => {
    try {
      const [overview, providers] = await Promise.all([
        getAdminOverview({
          runtimeQueueState: getLlmRuntimeQueueState ? getLlmRuntimeQueueState() : null,
        }),
        listProviders(),
      ]);
      return res.json(apiOk({ overview, providers }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/providers/new —— 新增供应商。复用 createProvider。
  app.post('/api/v2/admin/providers/new', requireAdminJson, async (req, res, next) => {
    try {
      const name = String(req.body.name || '').trim();
      const baseUrl = String(req.body.baseUrl || '').trim();
      const apiKey = String(req.body.apiKey || '').trim();
      if (!name || !baseUrl || !apiKey) {
        return res.status(400).json(
          apiError(
            '新增 Provider 时，名称、Base URL、API Key 不能为空。模型可在保存后从 API 返回列表里搜索选择。',
            'PROVIDER_FIELDS_REQUIRED'
          )
        );
      }
      await createProvider({
        name,
        baseUrl,
        apiKey,
        maxContextTokens: safeInt(parseIntegerField, req.body.maxContextTokens, '最大上下文 Token', 81920, 1),
        trimContextTokens: safeInt(parseIntegerField, req.body.trimContextTokens, '裁剪上下文 Token', 61440, 1),
        isActive: String(req.body.isActive || '') === '1' || req.body.isActive === true,
        status: String(req.body.status || 'active').trim(),
        maxConcurrency: safeInt(parseIntegerField, req.body.maxConcurrency, '最大并发数', 5, 1),
        timeoutMs: safeInt(parseIntegerField, req.body.timeoutMs, '超时时间(ms)', 60000, 1),
        inputTokenPrice: parseNumberField(req.body.inputTokenPrice, {
          fieldLabel: '输入 Token 单价',
          defaultValue: 0,
          min: 0,
        }),
        outputTokenPrice: parseNumberField(req.body.outputTokenPrice, {
          fieldLabel: '输出 Token 单价',
          defaultValue: 0,
          min: 0,
        }),
      });
      return res.json(apiOk({}));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/providers/:providerId —— 更新供应商。复用 updateProvider。
  app.post('/api/v2/admin/providers/:providerId', requireAdminJson, async (req, res, next) => {
    try {
      const providerId = safeParseId(parseIdParam, req.params.providerId, 'Provider ID');
      if (!providerId) return res.status(400).json(apiError('Provider ID 不合法。', 'INVALID_PROVIDER_ID'));
      await updateProvider(providerId, {
        name: req.body.name,
        baseUrl: req.body.baseUrl,
        apiKey: req.body.apiKey,
        maxContextTokens: safeInt(parseIntegerField, req.body.maxContextTokens, '最大上下文 Token', 81920, 1),
        trimContextTokens: safeInt(parseIntegerField, req.body.trimContextTokens, '裁剪上下文 Token', 61440, 1),
        refreshModels: String(req.body.refreshModels || '') === '1' ? '1' : '0',
        isActive: String(req.body.isActive || '') === '1' || req.body.isActive === true,
        status: String(req.body.status || 'active').trim(),
        maxConcurrency: safeInt(parseIntegerField, req.body.maxConcurrency, '最大并发数', 5, 1),
        timeoutMs: safeInt(parseIntegerField, req.body.timeoutMs, '超时时间(ms)', 60000, 1),
        inputTokenPrice: parseNumberField(req.body.inputTokenPrice, {
          fieldLabel: '输入 Token 单价',
          defaultValue: 0,
          min: 0,
        }),
        outputTokenPrice: parseNumberField(req.body.outputTokenPrice, {
          fieldLabel: '输出 Token 单价',
          defaultValue: 0,
          min: 0,
        }),
      });
      return res.json(apiOk({ providerId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // ===========================================================================
  // 提示词
  // ===========================================================================

  // GET /api/v2/admin/prompts —— 提示词片段列表 + 拼接预览。复用 listPromptBlocks + buildPromptPreview。
  app.get('/api/v2/admin/prompts', requireAdminJson, async (_req, res, next) => {
    try {
      const [overview, promptBlocks] = await Promise.all([getAdminOverview(), listPromptBlocks()]);
      const promptPreview = buildPromptPreview({
        promptBlocks: promptBlocks.map((item) => ({
          key: item.block_key,
          value: item.block_value,
          sortOrder: item.sort_order,
          isEnabled: item.is_enabled,
        })),
        character: {},
      });
      return res.json(apiOk({ overview, promptBlocks, promptPreview }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/prompt-blocks/new —— 新增提示词片段。复用 createPromptBlock。
  app.post('/api/v2/admin/prompt-blocks/new', requireAdminJson, async (req, res, next) => {
    try {
      const key = String(req.body.key || '').trim();
      const value = String(req.body.value || '').trim();
      if (!key || !value) {
        return res.status(400).json(apiError('提示词片段的 key 和 value 不能为空。', 'PROMPT_FIELDS_REQUIRED'));
      }
      await createPromptBlock({
        key,
        value,
        sortOrder: safeInt(parseIntegerField, req.body.sortOrder, '排序值', 0, 0),
        isEnabled: String(req.body.isEnabled || '1') !== '0',
      });
      return res.json(apiOk({}));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/prompt-blocks/reorder —— 重排提示词片段。复用 reorderPromptBlocks。
  app.post('/api/v2/admin/prompt-blocks/reorder', requireAdminJson, async (req, res, next) => {
    try {
      const blockIds = String(req.body.blockIds || '')
        .split(',')
        .map((item) => safeInt(parseIntegerField, item, '提示词片段 ID', 0, 1))
        .filter((item) => item > 0);
      await reorderPromptBlocks(blockIds);
      return res.json(apiOk({ blockIds }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/prompt-blocks/:blockId —— 更新提示词片段。复用 updatePromptBlock。
  app.post('/api/v2/admin/prompt-blocks/:blockId', requireAdminJson, async (req, res, next) => {
    try {
      const blockId = safeParseId(parseIdParam, req.params.blockId, '提示词片段 ID');
      if (!blockId) return res.status(400).json(apiError('提示词片段 ID 不合法。', 'INVALID_BLOCK_ID'));
      await updatePromptBlock(blockId, {
        key: req.body.key,
        value: req.body.value,
        sortOrder: safeInt(parseIntegerField, req.body.sortOrder, '排序值', 0, 0),
        isEnabled: String(req.body.isEnabled || '1') !== '0',
      });
      return res.json(apiOk({ blockId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // POST /api/v2/admin/prompt-blocks/:blockId/delete —— 删除提示词片段。复用 deletePromptBlock。
  app.post('/api/v2/admin/prompt-blocks/:blockId/delete', requireAdminJson, async (req, res, next) => {
    try {
      const blockId = safeParseId(parseIdParam, req.params.blockId, '提示词片段 ID');
      if (!blockId) return res.status(400).json(apiError('提示词片段 ID 不合法。', 'INVALID_BLOCK_ID'));
      await deletePromptBlock(blockId);
      return res.json(apiOk({ blockId }));
    } catch (error) {
      return handleAdminError(error, res, next);
    }
  });

  // ===========================================================================
  // 字体
  // ===========================================================================

  // GET /api/v2/admin/fonts —— 字体列表。复用 listFontsForAdmin。
  app.get('/api/v2/admin/fonts', requireAdminJson, async (_req, res, next) => {
    try {
      const fonts = await listFontsForAdmin();
      return res.json(apiOk({ fonts }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/fonts/new —— 新增字体。复用 createFont。
  app.post('/api/v2/admin/fonts/new', requireAdminJson, async (req, res, next) => {
    try {
      await createFont(req.body);
      return res.json(apiOk({}));
    } catch (error) {
      if (/duplicate|uniq_fonts_code/i.test(String(error?.message || ''))) {
        return res.status(409).json(apiError('字体标识已存在。', 'FONT_CODE_DUPLICATE'));
      }
      return handleAdminError(error, res, next, 'FONT_SAVE_FAILED');
    }
  });

  // POST /api/v2/admin/fonts/:fontId —— 更新字体。复用 updateFont。
  app.post('/api/v2/admin/fonts/:fontId', requireAdminJson, async (req, res, next) => {
    try {
      const fontId = safeParseId(parseIdParam, req.params.fontId, '字体 ID');
      if (!fontId) return res.status(400).json(apiError('字体 ID 不合法。', 'INVALID_FONT_ID'));
      await updateFont(fontId, req.body);
      return res.json(apiOk({ fontId }));
    } catch (error) {
      if (/duplicate|uniq_fonts_code/i.test(String(error?.message || ''))) {
        return res.status(409).json(apiError('字体标识已存在。', 'FONT_CODE_DUPLICATE'));
      }
      return handleAdminError(error, res, next, 'FONT_SAVE_FAILED');
    }
  });

  // POST /api/v2/admin/fonts/:fontId/delete —— 删除字体。复用 deleteFont。
  app.post('/api/v2/admin/fonts/:fontId/delete', requireAdminJson, async (req, res, next) => {
    try {
      const fontId = safeParseId(parseIdParam, req.params.fontId, '字体 ID');
      if (!fontId) return res.status(400).json(apiError('字体 ID 不合法。', 'INVALID_FONT_ID'));
      await deleteFont(fontId);
      return res.json(apiOk({ fontId }));
    } catch (error) {
      return handleAdminError(error, res, next, 'FONT_DELETE_FAILED');
    }
  });

  // ===========================================================================
  // 站内信
  // ===========================================================================

  // GET /api/v2/admin/site-messages —— 站内信投递历史（含套餐/用户便于前端选收件人）。复用 listSiteMessagesForAdmin。
  app.get('/api/v2/admin/site-messages', requireAdminJson, async (_req, res, next) => {
    try {
      const [messages, plans, users] = await Promise.all([
        listSiteMessagesForAdmin(50),
        listPlans(),
        listUsersWithPlans(),
      ]);
      return res.json(apiOk({ messages, plans, users }));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/site-messages/send —— 投递站内信。复用 createSiteMessage。
  app.post('/api/v2/admin/site-messages/send', requireAdminJson, async (req, res, next) => {
    try {
      const result = await createSiteMessage(req.body, req.session?.user?.id || null);
      return res.json(apiOk({ recipientCount: result.recipientCount, result }));
    } catch (error) {
      return handleAdminError(error, res, next, 'SITE_MESSAGE_SEND_FAILED');
    }
  });

  // POST /api/v2/admin/site-messages/:messageId/revoke —— 撤回站内信。复用 revokeSiteMessage。
  app.post('/api/v2/admin/site-messages/:messageId/revoke', requireAdminJson, async (req, res, next) => {
    try {
      const messageId = safeParseId(parseIdParam, req.params.messageId, '站内信 ID');
      if (!messageId) return res.status(400).json(apiError('站内信 ID 无效。', 'INVALID_MESSAGE_ID'));
      const revoked = await revokeSiteMessage(messageId, req.session?.user?.id || null);
      if (!revoked) {
        return res.status(409).json(apiError('该站内信已撤回或不存在。', 'SITE_MESSAGE_NOT_REVOCABLE'));
      }
      return res.json(apiOk({ messageId }));
    } catch (error) {
      return handleAdminError(error, res, next, 'SITE_MESSAGE_REVOKE_FAILED');
    }
  });

  // ===========================================================================
  // 通知
  // ===========================================================================

  // GET /api/v2/admin/notifications —— 通知中心列表 + 客服通知 + 展示范围选项。复用 listNotificationsForAdmin。
  app.get('/api/v2/admin/notifications', requireAdminJson, async (_req, res, next) => {
    try {
      const allNotifications = await listNotificationsForAdmin();
      const supportNotification =
        allNotifications.find((item) => item.notification_type === 'support') || null;
      const notifications = allNotifications.filter((item) => item.notification_type !== 'support');
      return res.json(
        apiOk({
          notifications,
          supportNotification,
          displayScopeOptions: getNotificationPageScopeOptions((key) => key),
          defaultSupportQrUrl: DEFAULT_SUPPORT_QR_URL,
        })
      );
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/notifications/new —— 新增通知。复用 createNotification。
  app.post('/api/v2/admin/notifications/new', requireAdminJson, async (req, res, next) => {
    try {
      await createNotification(req.body);
      return res.json(apiOk({}));
    } catch (error) {
      return handleAdminError(error, res, next, 'NOTIFICATION_SAVE_FAILED');
    }
  });

  // POST /api/v2/admin/notifications/:notificationId —— 更新通知。复用 updateNotification。
  app.post('/api/v2/admin/notifications/:notificationId', requireAdminJson, async (req, res, next) => {
    try {
      const notificationId = safeParseId(parseIdParam, req.params.notificationId, '通知 ID');
      if (!notificationId) return res.status(400).json(apiError('通知 ID 不合法。', 'INVALID_NOTIFICATION_ID'));
      await updateNotification(notificationId, req.body);
      return res.json(apiOk({ notificationId }));
    } catch (error) {
      return handleAdminError(error, res, next, 'NOTIFICATION_SAVE_FAILED');
    }
  });

  // POST /api/v2/admin/notifications/:notificationId/delete —— 删除通知。复用 deleteNotification。
  app.post('/api/v2/admin/notifications/:notificationId/delete', requireAdminJson, async (req, res, next) => {
    try {
      const notificationId = safeParseId(parseIdParam, req.params.notificationId, '通知 ID');
      if (!notificationId) return res.status(400).json(apiError('通知 ID 不合法。', 'INVALID_NOTIFICATION_ID'));
      await deleteNotification(notificationId);
      return res.json(apiOk({ notificationId }));
    } catch (error) {
      return handleAdminError(error, res, next, 'NOTIFICATION_DELETE_FAILED');
    }
  });

  // ===========================================================================
  // 工单
  // ===========================================================================

  // GET /api/v2/admin/support-tickets —— 工单列表（含统计与筛选）。复用 listSupportTicketsForAdmin。
  app.get('/api/v2/admin/support-tickets', requireAdminJson, async (req, res, next) => {
    try {
      const [ticketResult, stats] = await Promise.all([
        listSupportTicketsForAdmin(req.query, {
          adminUserId: req.session?.user?.id || null,
          limit: 160,
        }),
        getSupportTicketStats(),
      ]);
      return res.json(
        apiOk({ tickets: ticketResult.tickets, filters: ticketResult.filters, stats })
      );
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/admin/support-tickets/:ticketId —— 工单详情。复用 getSupportTicketDetailForAdmin。
  app.get('/api/v2/admin/support-tickets/:ticketId', requireAdminJson, async (req, res, next) => {
    try {
      const ticketId = safeParseId(parseIdParam, req.params.ticketId, '工单 ID');
      if (!ticketId) return res.status(400).json(apiError('工单 ID 不合法。', 'INVALID_TICKET_ID'));
      const detail = await getSupportTicketDetailForAdmin(ticketId);
      if (!detail) return res.status(404).json(apiError('工单不存在。', 'SUPPORT_TICKET_NOT_FOUND'));
      return res.json(apiOk(detail));
    } catch (error) {
      return next(error);
    }
  });

  // POST /api/v2/admin/support-tickets/:ticketId/update —— 更新工单属性。复用 adminUpdateSupportTicket。
  app.post('/api/v2/admin/support-tickets/:ticketId/update', requireAdminJson, async (req, res, next) => {
    try {
      const ticketId = safeParseId(parseIdParam, req.params.ticketId, '工单 ID');
      if (!ticketId) return res.status(400).json(apiError('工单 ID 不合法。', 'INVALID_TICKET_ID'));
      await adminUpdateSupportTicket(ticketId, req.body, req.session?.user?.id || null);
      return res.json(apiOk({ ticketId }));
    } catch (error) {
      return handleAdminError(error, res, next, 'SUPPORT_UPDATE_FAILED');
    }
  });

  // POST /api/v2/admin/support-tickets/:ticketId/reply —— 回复工单 / 内部备注。复用 addAdminSupportTicketMessage。
  app.post('/api/v2/admin/support-tickets/:ticketId/reply', requireAdminJson, async (req, res, next) => {
    try {
      const ticketId = safeParseId(parseIdParam, req.params.ticketId, '工单 ID');
      if (!ticketId) return res.status(400).json(apiError('工单 ID 不合法。', 'INVALID_TICKET_ID'));
      const messageType = req.body.messageType === 'internal_note' ? 'internal_note' : 'admin_reply';
      await addAdminSupportTicketMessage(ticketId, req.session?.user?.id || null, {
        ...req.body,
        messageType,
      });
      return res.json(apiOk({ ticketId, messageType }));
    } catch (error) {
      return handleAdminError(error, res, next, 'SUPPORT_REPLY_FAILED');
    }
  });

  // ===========================================================================
  // 日志
  // ===========================================================================

  // GET /api/v2/admin/logs —— 日志查询（日期/等级/文件/错误类型/函数名/关键词 + 分页）。复用 listLogEntries。
  app.get('/api/v2/admin/logs', requireAdminJson, async (req, res, next) => {
    try {
      const logResult = listLogEntries({
        date: req.query.date,
        level: req.query.level,
        file: req.query.file,
        errorType: req.query.errorType,
        functionName: req.query.functionName,
        q: req.query.q,
        page: safeInt(parseIntegerField, req.query.page, '页码', 1, 1),
        pageSize: safeInt(parseIntegerField, req.query.pageSize, '分页大小', 50, 1),
      });
      return res.json(apiOk(logResult));
    } catch (error) {
      return next(error);
    }
  });

  if (logger?.debug) {
    logger.debug('Registered v2 JSON admin API routes', {
      groups: [
        'overview',
        'users',
        'characters',
        'conversations',
        'plans',
        'models',
        'providers',
        'prompts',
        'fonts',
        'site-messages',
        'notifications',
        'support-tickets',
        'logs',
      ],
    });
  }
}

module.exports = { registerV2AdminRoutes };
