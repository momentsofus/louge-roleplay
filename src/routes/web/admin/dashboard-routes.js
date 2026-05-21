/**
 * @file src/routes/web/admin/dashboard-routes.js
 * @description 管理后台首页路由，展示概览、用户与套餐摘要。
 */

function registerAdminDashboardRoutes(app, ctx) {
  const { requireAdmin, getAdminOverview, getLlmRuntimeQueueState, renderPage } = ctx;

  app.get('/admin', requireAdmin, async (_req, res, next) => {
    try {
      const overview = await getAdminOverview({
        runtimeQueueState: getLlmRuntimeQueueState ? getLlmRuntimeQueueState() : null,
      });
      renderPage(res, 'admin', {
        title: '系统总览 · 管理员后台',
        overview,
        activeAdminNav: 'dashboard',
      });
    } catch (error) {
      next(error);
    }
  });
}

module.exports = { registerAdminDashboardRoutes };
