/**
 * @file src/routes/api/v2-read-routes.js
 * @description 只读 JSON API（v2）：为 Next 前端 SPA 暴露现有页面数据。
 *   - 仅 GET，复用既有 service 函数，不重写查询逻辑。
 *   - 不包含任何写操作（POST/PUT/DELETE），不修改既有路由。
 *   - 统一返回 { ok:true, data } / { ok:false, error:{ code, message } }。
 */

const { apiOk, apiError } = require('../../server-helpers/view-models');

/**
 * JSON 版鉴权中间件：缺失 session 时返回 401 JSON（不 302）。
 * 不修改原 requireAuth，仅供本只读 API 使用。
 */
function requireAuthJson(req, res, next) {
  if (!req.session?.user?.id) {
    return res.status(401).json(apiError('需要登录', 'UNAUTHORIZED'));
  }
  return next();
}

function canShowNsfw(req) {
  return Boolean(req.session?.user?.id && Number(req.session.user.show_nsfw || 0) === 1);
}

function parsePageParams(query = {}) {
  const page = Number.parseInt(query.page || '1', 10);
  const pageSize = Number.parseInt(query.pageSize || '12', 10);
  return {
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    pageSize: Number.isSafeInteger(pageSize) && pageSize > 0 ? pageSize : 12,
  };
}

function registerV2ReadRoutes(app, ctx) {
  const {
    listPublicCharacters,
    getPublicCharacterDetail,
    listPublicTags,
    findUserById,
    listUserCharacters,
    listUserConversations,
    getActiveSubscriptionForUser,
    getUserQuotaSnapshot,
    listInboxMessagesForUser,
    getUnreadSiteMessageCount,
    parseIdParam,
    logger,
  } = ctx;

  // GET /api/v2/me —— 当前登录用户信息；未登录返回 user:null（200，不 302）。
  app.get('/api/v2/me', (req, res) => {
    const sessionUser = req.session?.user;
    if (!sessionUser?.id) {
      return res.json(apiOk({ user: null }));
    }
    return res.json(
      apiOk({
        user: {
          id: sessionUser.id,
          username: sessionUser.username || null,
          role: sessionUser.role || 'user',
          status: sessionUser.status || 'active',
          show_nsfw: Number(sessionUser.show_nsfw || 0),
          reply_length_preference: sessionUser.reply_length_preference ?? null,
          chat_visible_message_count: sessionUser.chat_visible_message_count ?? null,
          chat_font_id: sessionUser.chat_font_id ?? null,
        },
      })
    );
  });

  // GET /api/v2/characters/public —— 公开角色列表（query: q, sort, tags, tagMode, lang, page, pageSize）。
  app.get('/api/v2/characters/public', async (req, res, next) => {
    try {
      const { page, pageSize } = parsePageParams(req.query);
      const keyword = String(req.query.q || '').trim();
      const sort = ['newest', 'oldest', 'likes', 'comments', 'usage', 'heat', 'random'].includes(
        String(req.query.sort || '').trim()
      )
        ? String(req.query.sort || '').trim()
        : 'heat';
      const tags = String(req.query.tags || req.query.tag || '').trim();
      const tagMode = String(req.query.tagMode || 'or').trim() === 'and' ? 'and' : 'or';
      // 注：底层 characters 表暂无语言字段，lang 仅回显在 filters 中，方便前端无副作用透传。
      const lang = String(req.query.lang || '').trim();
      const includeNsfw = canShowNsfw(req);
      const result = await listPublicCharacters({
        page,
        pageSize,
        keyword,
        sort,
        tags,
        tagMode,
        includeNsfw,
      });
      return res.json(
        apiOk({
          characters: result.characters,
          pagination: result.pagination,
          filters: { ...result.filters, lang },
        })
      );
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/characters/public/:id —— 公开角色详情。
  app.get('/api/v2/characters/public/:id', async (req, res, next) => {
    try {
      const characterId = parseIdParam(req.params.id, '角色 ID');
      const character = await getPublicCharacterDetail(characterId, {
        includeNsfw: canShowNsfw(req),
      });
      if (!character) {
        return res.status(404).json(apiError('角色不存在或暂不可公开查看', 'NOT_FOUND'));
      }
      return res.json(apiOk({ character }));
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/tags/public —— 公开标签。
  app.get('/api/v2/tags/public', async (req, res, next) => {
    try {
      const includeNsfw = canShowNsfw(req);
      const tags = await listPublicTags({ includeNsfw });
      return res.json(apiOk({ tags }));
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/dashboard —— 当前用户控制台概况（需登录）。
  app.get('/api/v2/dashboard', requireAuthJson, async (req, res, next) => {
    try {
      const userId = req.session.user.id;
      const user = await findUserById(userId);
      if (!user) {
        return res.status(401).json(apiError('用户不存在或会话失效', 'UNAUTHORIZED'));
      }
      const [characters, conversations, subscription, quota, unreadSiteMessages] =
        await Promise.all([
          listUserCharacters(userId),
          listUserConversations(userId),
          getActiveSubscriptionForUser(userId),
          getUserQuotaSnapshot(userId),
          getUnreadSiteMessageCount ? getUnreadSiteMessageCount(userId) : Promise.resolve(0),
        ]);
      const entitlements = {
        instances: Array.isArray(quota?.activeInstances) ? quota.activeInstances : [],
        accounts: Array.isArray(quota?.accounts) ? quota.accounts : [],
        models: Array.isArray(quota?.models) ? quota.models : [],
      };
      return res.json(
        apiOk({
          user: {
            id: user.id,
            username: user.username,
            role: user.role || 'user',
            status: user.status || 'active',
          },
          characters,
          conversations,
          subscription,
          quota,
          entitlements,
          unreadSiteMessages,
        })
      );
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/conversations —— 当前用户会话列表（需登录）。
  app.get('/api/v2/conversations', requireAuthJson, async (req, res, next) => {
    try {
      const { pageSize } = parsePageParams(req.query);
      const conversations = await listUserConversations(req.session.user.id, {
        limit: pageSize,
      });
      return res.json(apiOk({ conversations }));
    } catch (error) {
      return next(error);
    }
  });

  // GET /api/v2/site-messages —— 站内信列表 + 未读数（需登录）。
  app.get('/api/v2/site-messages', requireAuthJson, async (req, res, next) => {
    try {
      const userId = req.session.user.id;
      const limit = Math.min(100, parsePageParams(req.query).pageSize);
      const [messages, unreadCount] = await Promise.all([
        listInboxMessagesForUser(userId, { limit }),
        getUnreadSiteMessageCount ? getUnreadSiteMessageCount(userId) : Promise.resolve(0),
      ]);
      return res.json(apiOk({ messages, unreadCount }));
    } catch (error) {
      return next(error);
    }
  });

  if (logger?.debug) {
    logger.debug('Registered read-only v2 JSON API routes', {
      routes: [
        'GET /api/v2/me',
        'GET /api/v2/characters/public',
        'GET /api/v2/characters/public/:id',
        'GET /api/v2/tags/public',
        'GET /api/v2/dashboard',
        'GET /api/v2/conversations',
        'GET /api/v2/site-messages',
      ],
    });
  }
}

module.exports = { registerV2ReadRoutes, requireAuthJson };
