/**
 * @file src/routes/web/auth/client-error-report-routes.js
 * @description 客户端错误诊断上报接口。用于把前端异常与 BUG ID 绑定到 app-error 日志。
 */

function text(value, maxLength = 600) {
  return String(value == null ? '' : value)
    .trim()
    .slice(0, maxLength);
}

function normalizeBugId(value) {
  return text(value, 48)
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
}

function pickObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function sanitizeClientErrorPayload(body = {}, req) {
  const payload = pickObject(body);
  const error = pickObject(payload.error);
  const environment = pickObject(payload.environment);
  return {
    bugId: normalizeBugId(payload.bugId || req.bugId),
    requestId: text(payload.requestId || '', 120),
    errorCode: text(payload.errorCode || 'CLIENT_ERROR', 120),
    source: text(payload.source || 'client', 120),
    endpoint: text(payload.endpoint || '', 300),
    status: Number(payload.status || 0) || 0,
    statusText: text(payload.statusText || '', 160),
    responseSnippet: text(payload.responseSnippet || '', 1200),
    errorName: text(error.name || '', 120),
    errorMessage: text(error.message || '', 900),
    errorStack: text(error.stack || '', 3000),
    filename: text(error.filename || '', 300),
    line: Number(error.lineno || 0) || 0,
    column: Number(error.colno || 0) || 0,
    url: text(environment.url || req.get('referer') || '', 600),
    path: text(environment.path || '', 300),
    userAgent: text(environment.userAgent || req.get('user-agent') || '', 600),
    language: text(environment.language || '', 80),
    platform: text(environment.platform || '', 120),
    screen: text(environment.screen || '', 80),
    viewport: text(environment.viewport || '', 80),
    online: typeof environment.online === 'boolean' ? environment.online : null,
    timezone: text(environment.timezone || '', 120),
    occurredAt: text(environment.occurredAt || new Date().toISOString(), 80),
  };
}

function registerAuthClientErrorReportRoutes(app, ctx) {
  const { requireAuth, logger, getClientIp } = ctx;

  app.post('/api/client-error-reports', requireAuth, async (req, res, next) => {
    try {
      const report = sanitizeClientErrorPayload(req.body, req);
      logger.error('Client diagnostic report', {
        ...report,
        userId: req.session?.user?.id || null,
        ip: typeof getClientIp === 'function' ? getClientIp(req) : req.ip,
        requestIdContext: req.requestId,
      });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });
}

module.exports = {
  registerAuthClientErrorReportRoutes,
  sanitizeClientErrorPayload,
};
