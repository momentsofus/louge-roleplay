/**
 * @file src/middleware/request-rate-limits.js
 * @description Express rate-limit middleware for sensitive write/auth routes. These guards complement
 * the Redis-backed business limits so static analysis and production traffic both see an explicit
 * per-route throttle before handlers run.
 */

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { getClientIp } = require('../server-helpers/request-meta');

function buildRateLimitHandler(message) {
  return (_req, res) => {
    if (res.headersSent) return;
    res.status(429).format({
      json: () =>
        res.json({
          ok: false,
          error: {
            code: 'RATE_LIMITED',
            message,
          },
        }),
      html: () =>
        res.send(`<!doctype html><meta charset="utf-8"><title>请求太频繁</title><p>${message}</p>`),
      default: () => res.type('text/plain').send(message),
    });
  };
}

function createRouteRateLimit({ windowSeconds, limit, message }) {
  return rateLimit({
    windowMs: windowSeconds * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(getClientIp(req)),
    handler: buildRateLimitHandler(message),
  });
}

const authFormRateLimit = createRouteRateLimit({
  windowSeconds: 60,
  limit: 30,
  message: '登录或注册请求太频繁，请稍后再试。',
});

const profileUpdateRateLimit = createRouteRateLimit({
  windowSeconds: 60,
  limit: 30,
  message: '资料更新请求太频繁，请稍后再试。',
});

const verificationCodeRateLimit = createRouteRateLimit({
  windowSeconds: 60,
  limit: 30,
  message: '验证码请求太频繁，请稍后再试。',
});

module.exports = {
  authFormRateLimit,
  profileUpdateRateLimit,
  verificationCodeRateLimit,
};
