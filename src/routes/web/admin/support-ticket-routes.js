/**
 * @file src/routes/web/admin/support-ticket-routes.js
 * @description 管理后台工单中心路由。
 */

function registerAdminSupportTicketRoutes(app, ctx) {
  const {
    requireAdmin,
    renderPage,
    parseIdParam,
    listUsersWithPlans,
    listSupportTicketsForAdmin,
    getSupportTicketStats,
    getSupportTicketDetailForAdmin,
    adminUpdateSupportTicket,
    addAdminSupportTicketMessage,
  } = ctx;

  app.get('/admin/support-tickets', requireAdmin, async (req, res, next) => {
    try {
      const [ticketResult, stats, users] = await Promise.all([
        listSupportTicketsForAdmin(req.query, {
          adminUserId: req.session?.user?.id || null,
          limit: 160,
        }),
        getSupportTicketStats(),
        listUsersWithPlans(),
      ]);
      renderPage(res, 'admin-support-tickets', {
        title: '工单中心',
        tickets: ticketResult.tickets,
        filters: ticketResult.filters,
        stats,
        users,
        formMessage: req.query.updated
          ? { type: 'success', text: '工单已更新。' }
          : req.query.replied
            ? { type: 'success', text: '回复已发送。' }
            : req.query.error
              ? { type: 'error', text: String(req.query.error).slice(0, 200) }
              : null,
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/admin/support-tickets/:ticketId', requireAdmin, async (req, res, next) => {
    try {
      const ticketId = parseIdParam(req.params.ticketId, '工单 ID');
      const [detail, users] = await Promise.all([
        getSupportTicketDetailForAdmin(ticketId),
        listUsersWithPlans(),
      ]);
      if (!detail) {
        return renderPage(res, 'message', { title: '提示', message: '工单不存在。' });
      }
      renderPage(res, 'admin-support-ticket-detail', {
        title: `工单 ${detail.ticket.ticket_code}`,
        ...detail,
        users: users.filter((user) => user.role === 'admin'),
        formMessage: req.query.updated
          ? { type: 'success', text: '工单属性已更新。' }
          : req.query.replied
            ? { type: 'success', text: '回复已发送。' }
            : req.query.note
              ? { type: 'success', text: '内部备注已保存。' }
              : req.query.error
                ? { type: 'error', text: String(req.query.error).slice(0, 200) }
                : null,
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/admin/support-tickets/:ticketId/update', requireAdmin, async (req, res, next) => {
    let ticketId = 0;
    try {
      ticketId = parseIdParam(req.params.ticketId, '工单 ID');
      await adminUpdateSupportTicket(ticketId, req.body, req.session?.user?.id || null);
      res.redirect(`/admin/support-tickets/${ticketId}?updated=1`);
    } catch (error) {
      if (error?.statusCode === 400 || String(error?.code || '').startsWith('SUPPORT_')) {
        res.redirect(
          `/admin/support-tickets/${ticketId || ''}?error=${encodeURIComponent(error.message || '更新失败。')}`
        );
        return;
      }
      next(error);
    }
  });

  app.post('/admin/support-tickets/:ticketId/reply', requireAdmin, async (req, res, next) => {
    let ticketId = 0;
    try {
      ticketId = parseIdParam(req.params.ticketId, '工单 ID');
      const messageType =
        req.body.messageType === 'internal_note' ? 'internal_note' : 'admin_reply';
      await addAdminSupportTicketMessage(ticketId, req.session?.user?.id || null, {
        ...req.body,
        messageType,
      });
      res.redirect(
        `/admin/support-tickets/${ticketId}?${messageType === 'internal_note' ? 'note' : 'replied'}=1`
      );
    } catch (error) {
      if (error?.statusCode === 400 || String(error?.code || '').startsWith('SUPPORT_')) {
        res.redirect(
          `/admin/support-tickets/${ticketId || ''}?error=${encodeURIComponent(error.message || '回复失败。')}`
        );
        return;
      }
      next(error);
    }
  });
}

module.exports = { registerAdminSupportTicketRoutes };
