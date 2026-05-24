/**
 * @file src/routes/web/auth/session-routes.js
 * @description 登录、登出路由，包含 IP 限流和失败原因脱敏日志。
 */

const { authFormRateLimit } = require('../../../../middleware/request-rate-limits');

function registerAuthSessionRoutes(app, ctx) {
  const {
    findUserByLogin,
    verifyPassword,
    hitLimit,
    logger,
    renderPage,
    getClientIp,
    buildLoginLogMeta,
  } = ctx;

  app.get('/login', (_req, res) => renderPage(res, 'login', { title: '登录' }));

  const handleLoginSubmit = async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const login = String(body.login || '').trim();
      const password = String(body.password || '').trim();
      const ip = getClientIp(req);
      const limited = await hitLimit(`rate:login:${ip}`, 60, 20);
      if (limited) {
        logger.warn('Login rate limited', buildLoginLogMeta(req, { login }));
        return renderPage(res, 'message', {
          title: '提示',
          message: '登录请求太频繁，请稍后再试。',
        });
      }
      if (!login || !password) {
        logger.warn('Login validation failed', {
          ...buildLoginLogMeta(req, { login }),
          reason: 'LOGIN_OR_PASSWORD_EMPTY',
        });
        return renderPage(res, 'message', { title: '提示', message: '账号和密码不能为空。' });
      }
      const user = await findUserByLogin(login);

      if (!user) {
        logger.warn('Login failed', {
          ...buildLoginLogMeta(req, { login }),
          reason: 'USER_NOT_FOUND',
        });
        return renderPage(res, 'message', { title: '提示', message: '账号或密码错误。' });
      }

      if (String(user.status || 'active') !== 'active') {
        logger.warn('Login blocked for disabled user', {
          ...buildLoginLogMeta(req, { login }),
          userId: user.id,
          status: user.status,
          reason: 'USER_BLOCKED',
        });
        return renderPage(res, 'message', {
          title: '提示',
          message: '这个账号已被禁用，请联系管理员。',
        });
      }

      const isValidPassword = await verifyPassword(password, user.password_hash);
      if (!isValidPassword) {
        logger.warn('Login failed', {
          ...buildLoginLogMeta(req, { login }),
          userId: user.id,
          reason: 'PASSWORD_MISMATCH',
        });
        return renderPage(res, 'message', { title: '提示', message: '账号或密码错误。' });
      }

      logger.info('Login succeeded', {
        ...buildLoginLogMeta(req, { login }),
        userId: user.id,
      });
      await new Promise((resolve, reject) => {
        req.session.regenerate((err) => {
          if (err) return reject(err);
          req.session.user = {
            id: user.id,
            publicId: user.public_id || null,
            username: user.username,
            role: user.role || 'user',
            status: user.status || 'active',
            show_nsfw: Number(user.show_nsfw || 0),
            reply_length_preference: user.reply_length_preference || 'medium',
            chat_visible_message_count: Number(user.chat_visible_message_count || 8) || 8,
          };
          resolve();
        });
      });
      return res.redirect('/dashboard');
    } catch (error) {
      logger.error('Login request failed', {
        ...buildLoginLogMeta(req, { login: req.body?.login }),
        error: error.message,
        stack: error.stack,
      });
      next(error);
    }
  };

  const handleLogoutSubmit = (req, res) => {
    if (!req.session || typeof req.session.destroy !== 'function') {
      res.clearCookie('louge.sid');
      return res.redirect('/');
    }
    req.session.destroy(() => {
      res.clearCookie('louge.sid');
      res.redirect('/');
    });
  };

  app.post('/login', authFormRateLimit, handleLoginSubmit);
  app.post('/logout', authFormRateLimit, handleLogoutSubmit);
}

module.exports = { registerAuthSessionRoutes };
