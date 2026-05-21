/**
 * @file src/routes/web/auth/support-ticket-routes.js
 * @description 用户侧“帮助与反馈”工单路由。
 */

function registerAuthSupportTicketRoutes(app, ctx) {
  const {
    requireAuth,
    renderPage,
    parseIdParam,
    createSupportTicket,
    listSupportTicketsForUser,
    getSupportTicketDetailForUser,
    addUserSupportTicketMessage,
    closeSupportTicketByUser,
    logger,
  } = ctx;

  app.get('/support', requireAuth, async (req, res, next) => {
    try {
      const tickets = await listSupportTicketsForUser(req.session.user.id, { limit: 120 });
      const bugId = String(req.query.bugId || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 48);
      const prefill = bugId
        ? {
            bugId,
            requestId: String(req.query.requestId || bugId).slice(0, 120),
            errorCode: String(req.query.errorCode || '').slice(0, 120),
            relatedUrl: String(req.query.from || req.query.relatedUrl || '').slice(0, 600),
            occurredAt: String(req.query.occurredAt || new Date().toISOString()).slice(0, 40),
          }
        : null;
      if (prefill) {
        logger.error('Client bug report opened', {
          bugId: prefill.bugId,
          requestId: prefill.requestId,
          errorCode: prefill.errorCode,
          relatedUrl: prefill.relatedUrl,
          occurredAt: prefill.occurredAt,
          userId: req.session.user.id,
          requestIdContext: req.requestId,
        });
      }
      renderPage(res, 'support-tickets', {
        title: '帮助与反馈',
        notificationPageScope: prefill ? 'bug_support' : 'support',
        tickets,
        prefill,
        formMessage: req.query.created
          ? {
              type: 'success',
              text: `工单 ${String(req.query.created).slice(0, 40)} 已提交，我们会尽快回复。`,
            }
          : req.query.closed
            ? { type: 'success', text: '工单已关闭，感谢你的反馈。' }
            : req.query.error
              ? { type: 'error', text: String(req.query.error).slice(0, 200) }
              : null,
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/support', requireAuth, async (req, res, next) => {
    try {
      const ticket = await createSupportTicket(req.session.user.id, req.body, {
        currentUrl: req.get('referer') || '',
      });
      if (ticket.bug_id) {
        logger.info('Support ticket created for bug', {
          bugId: ticket.bug_id,
          requestId: ticket.request_id,
          ticketId: ticket.id,
          ticketCode: ticket.ticket_code,
          userId: req.session.user.id,
          requestIdContext: req.requestId,
        });
      }
      res.redirect(`/support/${ticket.id}?created=${encodeURIComponent(ticket.ticket_code)}`);
    } catch (error) {
      if (error?.statusCode === 400 || String(error?.code || '').startsWith('SUPPORT_')) {
        res.redirect(`/support?error=${encodeURIComponent(error.message || '工单提交失败。')}`);
        return;
      }
      next(error);
    }
  });

  app.get('/support/:ticketId', requireAuth, async (req, res, next) => {
    try {
      const ticketId = parseIdParam(req.params.ticketId, '工单 ID');
      const detail = await getSupportTicketDetailForUser(req.session.user.id, ticketId);
      if (!detail) {
        return renderPage(res, 'message', { title: '提示', message: '工单不存在或无权访问。' });
      }
      renderPage(res, 'support-ticket-detail', {
        title: `帮助与反馈 ${detail.ticket.ticket_code}`,
        ...detail,
        formMessage: req.query.created
          ? { type: 'success', text: `工单 ${String(req.query.created).slice(0, 40)} 已提交。` }
          : req.query.replied
            ? { type: 'success', text: '补充内容已提交。' }
            : req.query.closed
              ? { type: 'success', text: '工单已关闭。' }
              : req.query.error
                ? { type: 'error', text: String(req.query.error).slice(0, 200) }
                : null,
      });
    } catch (error) {
      next(error);
    }
  });

  app.post('/support/:ticketId/reply', requireAuth, async (req, res, next) => {
    let ticketId = 0;
    try {
      ticketId = parseIdParam(req.params.ticketId, '工单 ID');
      await addUserSupportTicketMessage(req.session.user.id, ticketId, req.body.body);
      res.redirect(`/support/${ticketId}?replied=1`);
    } catch (error) {
      if (error?.statusCode === 400 || String(error?.code || '').startsWith('SUPPORT_')) {
        res.redirect(
          `/support/${ticketId || ''}?error=${encodeURIComponent(error.message || '回复失败。')}`
        );
        return;
      }
      next(error);
    }
  });

  app.post('/support/:ticketId/close', requireAuth, async (req, res, next) => {
    let ticketId = 0;
    try {
      ticketId = parseIdParam(req.params.ticketId, '工单 ID');
      await closeSupportTicketByUser(req.session.user.id, ticketId, req.body);
      res.redirect('/support?closed=1');
    } catch (error) {
      if (error?.statusCode === 400 || String(error?.code || '').startsWith('SUPPORT_')) {
        res.redirect(
          `/support/${ticketId || ''}?error=${encodeURIComponent(error.message || '关闭工单失败。')}`
        );
        return;
      }
      next(error);
    }
  });
}

module.exports = { registerAuthSupportTicketRoutes };
