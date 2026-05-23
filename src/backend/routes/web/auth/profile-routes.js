/**
 * @file src/routes/web/auth/profile-routes.js
 * @description 个人资料维护路由，支持用户名、邮箱、手机和密码变更。
 */

const { profileUpdateRateLimit } = require('../../../../middleware/request-rate-limits');

const PROFILE_ACTIONS = Object.freeze({
  username: 'username',
  email: 'email',
  unbindEmail: 'unbindEmail',
  phone: 'phone',
  unbindPhone: 'unbindPhone',
  privacy: 'privacy',
  replyLength: 'replyLength',
  chatDisplay: 'chatDisplay',
  chatFont: 'chatFont',
  password: 'password',
});

async function loadProfileViewData(ctx) {
  const fonts = ctx.listActiveFonts ? await ctx.listActiveFonts() : [];
  return {
    fonts,
    fontStylesheetUrls: [...new Set(fonts.map((font) => font.stylesheet_url).filter(Boolean))],
  };
}

function isSupportedProfileAction(value) {
  return Object.hasOwn(PROFILE_ACTIONS, value) ? value : '';
}

async function renderProfileMessage(ctx, res, targetUser, message, status = 'error') {
  const { fonts, fontStylesheetUrls } = await loadProfileViewData(ctx);
  return ctx.renderPage(res, 'profile', {
    title: '个人资料',
    user: targetUser,
    fonts,
    captcha: await ctx.createCaptcha(),
    formMessage: message,
    formStatus: status,
    fontStylesheetUrls,
  });
}

async function handleUsernameProfileAction(req, res, ctx, user) {
  const userId = req.session.user.id;
  const username = String(req.body.username || '').trim();
  if (!username) return await renderProfileMessage(ctx, res, user, '用户名不能为空。');
  if (!/^[\w一-龥.-]{1,50}$/u.test(username)) {
    return await renderProfileMessage(ctx, res, user, '用户名包含不允许的字符。');
  }
  if (username.length > 50)
    return await renderProfileMessage(ctx, res, user, '用户名不能超过 50 位。');
  if (username === user.username) {
    return await renderProfileMessage(
      ctx,
      res,
      user,
      '新用户名和当前用户名一样，就别折腾啦。',
      'info'
    );
  }

  const existedUser = await ctx.findUserByUsername(username);
  if (existedUser && Number(existedUser.id) !== Number(userId)) {
    return await renderProfileMessage(ctx, res, user, '这个用户名已经有人用了。');
  }

  await ctx.updateUsername(userId, username);
  req.session.user.username = username;
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(ctx, res, refreshedUser, '用户名改好了。', 'success');
}

async function handleEmailProfileAction(req, res, ctx, user) {
  const userId = req.session.user.id;
  const email = String(req.body.email || '')
    .slice(0, 254)
    .trim()
    .toLowerCase();
  const emailCode = String(req.body.emailCode || '').trim();

  if (!ctx.isEmail(email)) return await renderProfileMessage(ctx, res, user, '请输入有效邮箱。');
  const existedUser = await ctx.findUserByEmail(email);
  if (existedUser && Number(existedUser.id) !== Number(userId)) {
    return await renderProfileMessage(ctx, res, user, '这个邮箱已经被绑定了。');
  }
  if (email === String(user.email || '').toLowerCase()) {
    return await renderProfileMessage(ctx, res, user, '这个邮箱已经在当前账号上。', 'info');
  }
  const emailOk = await ctx.verifyEmailCode(email, emailCode);
  if (!emailOk) return await renderProfileMessage(ctx, res, user, '邮箱验证码错误或已失效。');

  await ctx.updateUserEmail(userId, email, 1);
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(
    ctx,
    res,
    refreshedUser,
    user.email ? '邮箱已经切换好了。' : '邮箱已经绑定好了。',
    'success'
  );
}

async function handleUnbindEmailProfileAction(req, res, ctx, user) {
  const userId = req.session.user.id;
  if (!user.email) return await renderProfileMessage(ctx, res, user, '当前没有绑定邮箱。', 'info');
  await ctx.unbindUserEmail(userId);
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(ctx, res, refreshedUser, '邮箱已经解绑。', 'success');
}

async function handlePhoneProfileAction(req, res, ctx, user) {
  const userId = req.session.user.id;
  const phone = String(req.body.phone || '').trim();
  const phoneCode = String(req.body.phoneCode || '').trim();

  if (!phone || !ctx.isDomesticPhone(phone)) {
    return await renderProfileMessage(ctx, res, user, '请输入正确的国内手机号。');
  }
  if (!/^1[3-9]\d{9}$/.test(phone))
    return await renderProfileMessage(ctx, res, user, '手机号格式不正确。');
  const existedUser = await ctx.findUserByPhone(phone);
  if (existedUser && Number(existedUser.id) !== Number(userId)) {
    return await renderProfileMessage(ctx, res, user, '这个手机号已经被绑定了。');
  }
  if (phone === String(user.phone || '')) {
    return await renderProfileMessage(ctx, res, user, '这个手机号已经在当前账号上。', 'info');
  }
  const phoneOk = await ctx.verifyPhoneCode(phone, phoneCode);
  if (!phoneOk) return await renderProfileMessage(ctx, res, user, '短信验证码错误或已失效。');

  await ctx.updateUserPhone(userId, phone, 1);
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(
    ctx,
    res,
    refreshedUser,
    user.phone ? '手机号已经切换好了。' : '手机号已经绑定好了。',
    'success'
  );
}

async function handleUnbindPhoneProfileAction(req, res, ctx, user) {
  const userId = req.session.user.id;
  if (!user.phone)
    return await renderProfileMessage(ctx, res, user, '当前没有绑定手机号。', 'info');
  await ctx.unbindUserPhone(userId);
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(ctx, res, refreshedUser, '手机号已经解绑。', 'success');
}

async function handlePrivacyProfileAction(req, res, ctx, _user) {
  const userId = req.session.user.id;
  const showNsfw = String(req.body.showNsfw || '').trim() === '1';
  await ctx.updateUserNsfwPreference(userId, showNsfw);
  req.session.user.show_nsfw = showNsfw ? 1 : 0;
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(
    ctx,
    res,
    refreshedUser,
    showNsfw ? 'NSFW 角色显示已开启。' : 'NSFW 角色显示已关闭，公共角色大厅会默认隐藏。',
    'success'
  );
}

async function handleReplyLengthProfileAction(req, res, ctx, user) {
  const userId = req.session.user.id;
  const preference = String(req.body.replyLengthPreference || '').trim();
  if (!['low', 'medium', 'high'].includes(preference)) {
    return await renderProfileMessage(ctx, res, user, '请选择有效的回复长度。');
  }
  await ctx.updateUserReplyLengthPreference(userId, preference);
  req.session.user.reply_length_preference = preference;
  const refreshedUser = await ctx.findUserById(userId);
  const messageMap = {
    low: '回复长度已设为简洁：之后会更克制地回复，同时保留关键信息。',
    medium: '回复长度已设为适中：之后不额外加入长度约束。',
    high: '回复长度已设为详细：之后会更充分展开，尽力补足细节与推演。',
  };
  return await renderProfileMessage(ctx, res, refreshedUser, messageMap[preference], 'success');
}

async function handleChatDisplayProfileAction(req, res, ctx, user) {
  const userId = req.session.user.id;
  const parsedCount = Number.parseInt(String(req.body.chatVisibleMessageCount || '').trim(), 10);
  if (!Number.isFinite(parsedCount) || parsedCount < 4 || parsedCount > 80) {
    return await renderProfileMessage(
      ctx,
      res,
      user,
      '聊天页默认显示数量请填写 4 到 80 之间的整数。'
    );
  }
  await ctx.updateUserChatVisibleMessageCount(userId, parsedCount);
  req.session.user.chat_visible_message_count = Math.max(4, Math.min(80, parsedCount));
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(
    ctx,
    res,
    refreshedUser,
    `聊天页默认显示最新 ${req.session.user.chat_visible_message_count} 条消息。`,
    'success'
  );
}

async function handleChatFontProfileAction(req, res, ctx, _user) {
  const userId = req.session.user.id;
  const fontId = Number.parseInt(String(req.body.chatFontId || '0'), 10) || null;
  await ctx.updateUserChatFontPreference(userId, fontId);
  req.session.user.chat_font_id = fontId || null;
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(
    ctx,
    res,
    refreshedUser,
    fontId ? '聊天对话字体已经保存。' : '聊天对话字体已恢复默认。',
    'success'
  );
}

async function handlePasswordProfileAction(req, res, ctx, user) {
  const userId = req.session.user.id;
  const currentPassword = String(req.body.currentPassword || '').trim();
  const newPassword = String(req.body.newPassword || '').trim();
  const confirmPassword = String(req.body.confirmPassword || '').trim();

  if (!currentPassword || !newPassword || !confirmPassword) {
    return await renderProfileMessage(ctx, res, user, '改密码这几项得填完整。');
  }
  if (newPassword.length < 6)
    return await renderProfileMessage(ctx, res, user, '新密码至少 6 位。');
  if (newPassword !== confirmPassword)
    return await renderProfileMessage(ctx, res, user, '两次输入的新密码不一致。');

  const authUser = await ctx.findUserAuthById(userId);
  if (!authUser) {
    return req.session.destroy(() => {
      res.clearCookie('louge.sid');
      res.redirect('/login');
    });
  }

  const isValidPassword = await ctx.verifyPassword(currentPassword, authUser.password_hash);
  if (!isValidPassword) return await renderProfileMessage(ctx, res, user, '当前密码不对。');

  const isSamePassword = await ctx.verifyPassword(newPassword, authUser.password_hash);
  if (isSamePassword)
    return await renderProfileMessage(ctx, res, user, '新密码不能和现在这个一样。', 'info');

  const passwordHash = await ctx.hashPassword(newPassword);
  await ctx.updatePasswordHash(userId, passwordHash);
  const refreshedUser = await ctx.findUserById(userId);
  return await renderProfileMessage(ctx, res, refreshedUser, '密码已经更新好了。', 'success');
}

const PROFILE_ACTION_HANDLERS = Object.freeze({
  [PROFILE_ACTIONS.username]: handleUsernameProfileAction,
  [PROFILE_ACTIONS.email]: handleEmailProfileAction,
  [PROFILE_ACTIONS.unbindEmail]: handleUnbindEmailProfileAction,
  [PROFILE_ACTIONS.phone]: handlePhoneProfileAction,
  [PROFILE_ACTIONS.unbindPhone]: handleUnbindPhoneProfileAction,
  [PROFILE_ACTIONS.privacy]: handlePrivacyProfileAction,
  [PROFILE_ACTIONS.replyLength]: handleReplyLengthProfileAction,
  [PROFILE_ACTIONS.chatDisplay]: handleChatDisplayProfileAction,
  [PROFILE_ACTIONS.chatFont]: handleChatFontProfileAction,
  [PROFILE_ACTIONS.password]: handlePasswordProfileAction,
});

function registerAuthProfileRoutes(app, ctx) {
  app.get('/profile', ctx.requireAuth, async (req, res, next) => {
    try {
      const user = await ctx.findUserById(req.session.user.id);
      if (!user) {
        return req.session.destroy(() => {
          res.clearCookie('louge.sid');
          res.redirect('/login');
        });
      }
      const { fonts, fontStylesheetUrls } = await loadProfileViewData(ctx);
      ctx.renderPage(res, 'profile', {
        title: '个人资料',
        user,
        fonts,
        captcha: await ctx.createCaptcha(),
        formMessage: '',
        formStatus: '',
        fontStylesheetUrls,
      });
    } catch (error) {
      next(error);
    }
  });

  const handleProfileSubmit = async (req, res, next) => {
    try {
      const profileAction = isSupportedProfileAction(String(req.body.action || '').trim());
      const user = await ctx.findUserById(req.session.user.id);
      if (!user) {
        return req.session.destroy(() => {
          res.clearCookie('louge.sid');
          res.redirect('/login');
        });
      }

      const handler = PROFILE_ACTION_HANDLERS[profileAction];
      if (!handler) return await renderProfileMessage(ctx, res, user, '不认识这个资料操作。');
      return await handler(req, res, ctx, user);
    } catch (error) {
      next(error);
    }
  };

  app.post('/profile', ctx.requireAuth, profileUpdateRateLimit, handleProfileSubmit);
}

module.exports = { registerAuthProfileRoutes };
