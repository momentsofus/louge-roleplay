/**
 * @file src/backend/csp.js
 * @description 后端 HTTP 安全头配置。前端资源来源在这里统一声明，避免散落在启动入口里。
 */

function buildCspDirectives(config) {
  const nonceValue = (_req, res) => `'nonce-${res.locals.cspNonce}'`;
  let appOrigin;
  try {
    appOrigin = config.appUrl ? new URL(config.appUrl).origin : "'self'";
  } catch (_) {
    appOrigin = "'self'";
  }

  return {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    objectSrc: ["'none'"],
    frameAncestors: ["'self'"],
    formAction: ["'self'"],
    scriptSrc: ["'self'", nonceValue],
    scriptSrcAttr: ["'none'"],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.xuejourney.xin'],
    styleSrcAttr: ["'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'blob:', 'https://api.qrserver.com'],
    fontSrc: ["'self'", 'data:', 'https://fonts.xuejourney.xin'],
    connectSrc: ["'self'", appOrigin],
    mediaSrc: ["'self'", 'blob:', 'data:'],
    workerSrc: ["'self'", 'blob:'],
    upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
  };
}

module.exports = { buildCspDirectives };
