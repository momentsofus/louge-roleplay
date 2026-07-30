/**
 * @file src/routes/api/v2-auth-routes.js
 * @description 认证写接口 JSON 版（v2）：为 Next 前端 SPA 提供 fetch 友好的登录/注册/登出/CSRF 接口。
 *   - 复用既有 service（user-service、password-service、verification-service、captcha-service）与限流逻辑，
 *     不重写任何认证/加密逻辑。
 *   - 不破坏旧的表单路由（/login /register /logout 继续给旧站使用），本文件仅新增 /api/v2/* 接口。
 *   - 写接口仍走全局 csrfProtection（前端 api.ts 带 X-CSRF-Token，或同源 Origin/Referer 兜底）；
 *     GET 拿 csrf/captcha 属安全方法，不需要 token。
 *   - 统一返回 { ok:true, data } / { ok:false, error:{ code, message } }，失败不再 302/HTML。
 */

const { apiOk, apiError } = require('../../server-helpers/view-models');

/**
 * 与旧表单登录一致的 session.user 结构构建，避免重复登录态字段。
 */
function buildSessionUser(user) {
  return {
    id: user.id,
    publicId: user.public_id || null,
    username: user.username,
    role: user.role || 'user',
    status: user.status || 'active',
    show_nsfw: Number(user.show_nsfw || 0),
    reply_length_preference: user.reply_length_preference || 'medium',
    chat_visible_message_count: Number(user.chat_visible_message_count || 8) || 8,
  };
}

/**
 * 对外暴露的安全用户视图（不含 password_hash 等敏感字段）。
 */
function toPublicUser(sessionUser) {
  return {
    id: sessionUser.id,
    publicId: sessionUser.publicId || null,
    username: sessionUser.username || null,
    role: sessionUser.role || 'user',
    status: sessionUser.status || 'active',
    show_nsfw: Number(sessionUser.show_nsfw || 0),
    reply_length_preference: sessionUser.reply_length_preference ?? 'medium',
    chat_visible_message_count: sessionUser.chat_visible_message_count ?? 8,
  };
}

function registerV2AuthRoutes(app, ctx) {
  const {
    findUserByLogin,
    findUserByUsername,
    findUserByEmail,
    findUserByPhone,
    findUserById,
    createUser,
    verifyPassword,
    hashPassword,
    verifyEmailCode,
    verifyPhoneCode,
    hitLimit,
    logger,
    getClientIp,
    buildLoginLogMeta,
    buildRegisterLogMeta,
    isEmail,
    isAllowedInternationalEmail,
    isDomesticPhone,
  } = ctx;

  // GET /api/v2/csrf —— SPA 首次拿当前 session 的 csrfToken。
  // csrfProtection 是全局中间件，已确保 req.session.csrfToken 存在并写入 res.locals。
  app.get('/api/v2/csrf', (req, res) => {
    const csrfToken =
      (typeof req.csrfToken === 'function' && req.csrfToken()) ||
      res.locals.csrfToken ||
      req.session?.csrfToken ||
      '';
    return res.json(apiOk({ csrfToken }));
  });

  // POST /api/v2/login —— JSON 登录。复用旧的 findUserByLogin + verifyPassword + IP 限流，成功 set session。
  app.post('/api/v2/login', async (req, res) => {
    const login = String(req.body.login || '').trim();
    try {
      const password = String(req.body.password || '').trim();
      const ip = getClientIp(req);

      const limited = await hitLimit(`rate:login:${ip}`, 60, 20);
      if (limited) {
        logger.warn('v2 login rate limited', buildLoginLogMeta(req, { login }));
        return res
          .status(429)
          .json(apiError('登录请求太频繁，请稍后再试。', 'LOGIN_RATE_LIMITED'));
      }

      if (!login || !password) {
        logger.warn('v2 login validation failed', {
          ...buildLoginLogMeta(req, { login }),
          reason: 'LOGIN_OR_PASSWORD_EMPTY',
        });
        return res.status(400).json(apiError('账号和密码不能为空。', 'LOGIN_OR_PASSWORD_EMPTY'));
      }

      const user = await findUserByLogin(login);
      if (!user) {
        logger.warn('v2 login failed', {
          ...buildLoginLogMeta(req, { login }),
          reason: 'USER_NOT_FOUND',
        });
        return res.status(401).json(apiError('账号或密码错误。', 'INVALID_CREDENTIALS'));
      }

      if (String(user.status || 'active') !== 'active') {
        logger.warn('v2 login blocked for disabled user', {
          ...buildLoginLogMeta(req, { login }),
          userId: user.id,
          status: user.status,
          reason: 'USER_BLOCKED',
        });
        return res
          .status(403)
          .json(apiError('这个账号已被禁用，请联系管理员。', 'USER_BLOCKED'));
      }

      const isValidPassword = await verifyPassword(password, user.password_hash);
      if (!isValidPassword) {
        logger.warn('v2 login failed', {
          ...buildLoginLogMeta(req, { login }),
          userId: user.id,
          reason: 'PASSWORD_MISMATCH',
        });
        return res.status(401).json(apiError('账号或密码错误。', 'INVALID_CREDENTIALS'));
      }

      logger.info('v2 login succeeded', {
        ...buildLoginLogMeta(req, { login }),
        userId: user.id,
      });

      await new Promise((resolve, reject) => {
        req.session.regenerate((err) => {
          if (err) return reject(err);
          req.session.user = buildSessionUser(user);
          resolve();
        });
      });

      return res.json(apiOk({ user: toPublicUser(req.session.user) }));
    } catch (error) {
      logger.error('v2 login request failed', {
        ...buildLoginLogMeta(req, { login }),
        error: error.message,
      });
      return res
        .status(500)
        .json(apiError('登录处理失败，请稍后再试。', 'INTERNAL_SERVER_ERROR'));
    }
  });

  // POST /api/v2/register —— JSON 注册。完全沿用旧表单校验链：限流 + 字段校验 + 验证码（邮箱/手机）。
  // 注：图形验证码在 /api/send-email-code、/api/send-phone-code 发码阶段已校验，注册阶段只校验短信/邮箱验证码，
  //     与旧 register-routes 行为保持一致。
  app.post('/api/v2/register', async (req, res) => {
    const registerLogMeta = () =>
      buildRegisterLogMeta(req, {
        username: req.body.username,
        countryType: req.body.countryType,
        email: req.body.email,
        phone: req.body.phone,
      });

    const fail = (status, message, code) => {
      logger.warn('v2 register validation failed', {
        ...registerLogMeta(),
        reason: code || message,
      });
      return res.status(status).json(apiError(message, code));
    };

    try {
      const ip = getClientIp(req);
      const limited = await hitLimit(`rate:register:${ip}`, 60, 10);
      if (limited) {
        return fail(429, '注册请求太频繁，请稍后再试。', 'REGISTER_RATE_LIMITED');
      }

      const username = String(req.body.username || '').trim();
      const password = String(req.body.password || '').trim();
      const registrationMode =
        String(req.body.countryType || 'domestic').trim() === 'domestic'
          ? 'domestic'
          : 'international';
      const email =
        String(req.body.email || '')
          .trim()
          .toLowerCase() || null;
      const emailCode = String(req.body.emailCode || '').trim();
      const phone = String(req.body.phone || '').trim() || null;
      const phoneCode = String(req.body.phoneCode || '').trim();
      const isDomesticRegistration = registrationMode === 'domestic';

      if (username.length < 1 || password.length < 6) {
        return fail(400, '用户名不能为空，密码至少 6 位。', 'USERNAME_OR_PASSWORD_TOO_SHORT');
      }
      if (!/^[\w\u4e00-\u9fa5.-]{1,50}$/u.test(username)) {
        return fail(400, '用户名包含不允许的字符。', 'USERNAME_INVALID_CHARS');
      }

      const existingUser = await findUserByUsername(username);
      if (existingUser) {
        return fail(409, '用户名已存在。', 'USERNAME_ALREADY_EXISTS');
      }

      let emailVerified = 0;
      let phoneVerified = 0;

      if (isDomesticRegistration) {
        if (!phone || !isDomesticPhone(phone)) {
          return fail(400, '国内用户必须填写正确手机号。', 'DOMESTIC_PHONE_INVALID');
        }
        if (!/^1[3-9]\d{9}$/.test(phone)) {
          return fail(400, '手机号格式不正确。', 'DOMESTIC_PHONE_INVALID');
        }
        if (await findUserByPhone(phone)) {
          return fail(409, '手机号已被注册。', 'PHONE_ALREADY_EXISTS');
        }
        const phoneOk = await verifyPhoneCode(phone, phoneCode);
        if (!phoneOk) {
          return fail(400, '短信验证码错误或已失效。', 'PHONE_CODE_INVALID');
        }
        phoneVerified = 1;

        if (email) {
          if (!isEmail(email)) {
            return fail(400, '邮箱格式不正确。', 'EMAIL_INVALID');
          }
          if (await findUserByEmail(email)) {
            return fail(409, '邮箱已被注册。', 'EMAIL_ALREADY_EXISTS');
          }
          const emailOk = await verifyEmailCode(email, emailCode);
          if (!emailOk) {
            return fail(400, '邮箱验证码错误或已失效。', 'EMAIL_CODE_INVALID');
          }
          emailVerified = 1;
        }
      } else {
        if (!email || !isEmail(email)) {
          return fail(400, '国外用户必须填写有效邮箱。', 'INTERNATIONAL_EMAIL_REQUIRED');
        }
        if (!isAllowedInternationalEmail(email)) {
          return fail(
            400,
            '海外用户仅支持 Gmail、Outlook、Hotmail、Live、iCloud、Yahoo、AOL、Proton 等主流邮箱。',
            'INTERNATIONAL_EMAIL_PROVIDER_NOT_ALLOWED'
          );
        }
        if (await findUserByEmail(email)) {
          return fail(409, '邮箱已被注册。', 'EMAIL_ALREADY_EXISTS');
        }
        const emailOk = await verifyEmailCode(email, emailCode);
        if (!emailOk) {
          return fail(400, '邮箱验证码错误或已失效。', 'EMAIL_CODE_INVALID');
        }
        emailVerified = 1;
      }

      const passwordHash = await hashPassword(password);
      const userId = await createUser({
        username,
        passwordHash,
        email,
        phone,
        countryType: registrationMode,
        emailVerified,
        phoneVerified,
      });
      logger.info('v2 register succeeded', { ...registerLogMeta(), userId });

      const registeredUser = await findUserById(userId);
      await new Promise((resolve, reject) => {
        req.session.regenerate((err) => {
          if (err) return reject(err);
          req.session.user = buildSessionUser(
            registeredUser || {
              id: userId,
              username,
              role: 'user',
              status: 'active',
            }
          );
          resolve();
        });
      });

      return res.json(apiOk({ user: toPublicUser(req.session.user) }));
    } catch (error) {
      logger.error('v2 register request failed', {
        ...registerLogMeta(),
        error: error.message,
      });
      return res
        .status(500)
        .json(apiError('注册处理失败，请稍后再试。', 'INTERNAL_SERVER_ERROR'));
    }
  });

  // POST /api/v2/logout —— 销毁 session 并清 cookie，返回空信封。
  app.post('/api/v2/logout', (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        logger.warn('v2 logout session destroy failed', {
          requestId: req.requestId,
          error: err.message,
        });
        return res
          .status(500)
          .json(apiError('退出登录失败，请稍后再试。', 'LOGOUT_FAILED'));
      }
      res.clearCookie('louge.sid');
      return res.json(apiOk({}));
    });
  });

  if (logger?.debug) {
    logger.debug('Registered v2 JSON auth API routes', {
      routes: [
        'GET /api/v2/csrf',
        'POST /api/v2/login',
        'POST /api/v2/register',
        'POST /api/v2/logout',
      ],
      reusedCaptcha: ['GET /api/captcha', 'GET /api/captcha/image/:captchaId'],
    });
  }
}

module.exports = { registerV2AuthRoutes };
