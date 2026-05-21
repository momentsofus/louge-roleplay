/**
 * @file src/routes/web/admin/user-routes.js
 * @description 管理后台用户角色与套餐调整路由。
 */

const { isValidationError } = require('./admin-route-utils');

function registerAdminUserRoutes(app, ctx) {
  const {
    requireAdmin,
    updateUserRole,
    updateUserStatus,
    safelyDeleteUserById,
    findUserById,
    findPlanById,
    updateUserPlan,
    listPlans,
    listUsersWithPlans,
    grantPlanToUser,
    grantCustomEntitlementToUser,
    listUserEntitlementDetails,
    cancelPlanInstance,
    renderPage,
    renderValidationMessage,
    parseIdParam,
    parseIntegerField,
  } = ctx;

  app.get('/admin/users', requireAdmin, async (_req, res, next) => {
    try {
      const [users, plans] = await Promise.all([listUsersWithPlans(), listPlans()]);
      renderPage(res, 'admin-users', {
        title: '用户管理 · 管理员后台',
        users,
        plans,
        activeAdminNav: 'users',
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/admin/users/:userId', requireAdmin, async (req, res, next) => {
    try {
      const userId = parseIdParam(req.params.userId, '用户 ID');
      const [user, plans, entitlements] = await Promise.all([
        findUserById(userId),
        listPlans(),
        listUserEntitlementDetails(userId).catch(() => ({
          instances: [],
          accounts: [],
          ledger: [],
        })),
      ]);
      if (!user) return renderValidationMessage(res, '用户不存在。');
      renderPage(res, 'admin-user-detail', {
        title: `用户详情 · ${user.nickname || user.username}`,
        user,
        plans,
        entitlements,
      });
    } catch (error) {
      if (isValidationError(error)) return renderValidationMessage(res, error.message);
      next(error);
    }
  });

  app.post('/admin/users/:userId/role', requireAdmin, async (req, res, next) => {
    try {
      const userId = parseIdParam(req.params.userId, '用户 ID');
      const role = String(req.body.role || 'user').trim();
      if (!['user', 'admin'].includes(role)) {
        return renderValidationMessage(res, '角色类型不支持。');
      }
      await updateUserRole(userId, role);
      return res.redirect('/admin');
    } catch (error) {
      if (isValidationError(error)) {
        return renderValidationMessage(res, error.message);
      }
      next(error);
    }
  });

  app.post('/admin/users/:userId/plan', requireAdmin, async (req, res, next) => {
    try {
      const userId = parseIdParam(req.params.userId, '用户 ID');
      const planId = parseIdParam(req.body.planId, '套餐 ID');
      const plan = await findPlanById(planId);
      if (!plan) {
        return renderValidationMessage(res, '套餐不存在。');
      }
      await updateUserPlan(userId, planId, {
        startsAt: req.body.startsAt || null,
        endsAt: req.body.endsAt || null,
        autoRenew: req.body.autoRenew === '1',
        sourceType: 'admin',
        createdByAdminId: req.session?.user?.id || null,
      });
      return res.redirect(req.body.returnTo ? `/admin/users/${userId}` : '/admin');
    } catch (error) {
      if (isValidationError(error)) {
        return renderValidationMessage(res, error.message);
      }
      next(error);
    }
  });

  app.post('/admin/users/:userId/entitlements/add', requireAdmin, async (req, res, next) => {
    try {
      const userId = parseIdParam(req.params.userId, '用户 ID');
      const planId = parseIdParam(req.body.planId, '套餐 ID');
      const plan = await findPlanById(planId);
      if (!plan) return renderValidationMessage(res, '套餐不存在。');
      await grantPlanToUser(userId, planId, {
        instanceType: 'addon',
        startsAt: req.body.startsAt || null,
        endsAt: req.body.endsAt || null,
        sourceType: 'admin',
        title: req.body.title || plan.name,
        note: req.body.note || null,
        createdByAdminId: req.session?.user?.id || null,
      });
      return res.redirect(`/admin/users/${userId}`);
    } catch (error) {
      if (isValidationError(error)) return renderValidationMessage(res, error.message);
      next(error);
    }
  });

  app.post('/admin/users/:userId/entitlements/custom', requireAdmin, async (req, res, next) => {
    try {
      const userId = parseIdParam(req.params.userId, '用户 ID');
      await grantCustomEntitlementToUser(userId, {
        title: req.body.title || '自定义权益包',
        note: req.body.note || null,
        requestQuota: parseIntegerField(req.body.requestQuota, {
          fieldLabel: '请求额度',
          defaultValue: 0,
          min: 0,
        }),
        tokenQuota: parseIntegerField(req.body.tokenQuota, {
          fieldLabel: '文字额度',
          defaultValue: 0,
          min: 0,
        }),
        quotaPeriod: String(req.body.quotaPeriod || 'lifetime').trim(),
        startsAt: req.body.startsAt || null,
        endsAt: req.body.endsAt || null,
        sourceType: 'admin',
        createdByAdminId: req.session?.user?.id || null,
      });
      return res.redirect(`/admin/users/${userId}`);
    } catch (error) {
      if (isValidationError(error)) return renderValidationMessage(res, error.message);
      next(error);
    }
  });

  app.post(
    '/admin/users/:userId/entitlements/:instanceId/cancel',
    requireAdmin,
    async (req, res, next) => {
      try {
        const userId = parseIdParam(req.params.userId, '用户 ID');
        const instanceId = parseIdParam(req.params.instanceId, '权益实例 ID');
        await cancelPlanInstance(userId, instanceId, req.session?.user?.id || null);
        return res.redirect(`/admin/users/${userId}`);
      } catch (error) {
        if (isValidationError(error)) return renderValidationMessage(res, error.message);
        next(error);
      }
    }
  );

  app.post('/admin/users/:userId/status', requireAdmin, async (req, res, next) => {
    try {
      const userId = parseIdParam(req.params.userId, '用户 ID');
      const status = String(req.body.status || 'active').trim();
      if (!['active', 'blocked'].includes(status)) {
        return renderValidationMessage(res, '用户状态不支持。');
      }
      if (Number(req.session?.user?.id || 0) === Number(userId) && status === 'blocked') {
        return renderValidationMessage(res, '不能禁用当前登录的管理员账号。');
      }
      await updateUserStatus(userId, status);
      return res.redirect('/admin');
    } catch (error) {
      if (isValidationError(error)) {
        return renderValidationMessage(res, error.message);
      }
      next(error);
    }
  });

  app.post('/admin/users/:userId/delete', requireAdmin, async (req, res, next) => {
    try {
      const userId = parseIdParam(req.params.userId, '用户 ID');
      if (Number(req.session?.user?.id || 0) === Number(userId)) {
        return renderValidationMessage(res, '不能删除当前登录的管理员账号。');
      }
      const user = await findUserById(userId);
      if (!user) {
        return renderValidationMessage(res, '用户不存在。');
      }
      const result = await safelyDeleteUserById(userId);
      if (!result.deleted && result.blocked) {
        return renderValidationMessage(
          res,
          '该用户已有角色、会话、订阅或用量记录，已改为禁用，避免误删业务数据。'
        );
      }
      return res.redirect('/admin');
    } catch (error) {
      if (isValidationError(error)) {
        return renderValidationMessage(res, error.message);
      }
      next(error);
    }
  });
}

module.exports = { registerAdminUserRoutes };
