/**
 * @file src/middleware/request-rate-limits.js
 * @description Fastify-compatible lightweight per-route throttle for sensitive write/auth routes.
 */

const { getClientIp } = require('../server-helpers/request-meta');

const buckets = new Map();

function cleanupExpired(now = Date.now()) {
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function sendRateLimitResponse(req, res, message) {
  if (res.headersSent || res.writableEnded) return;
  const accept = req.accepts ? req.accepts(['json', 'html', 'text']) : false;
  res.status(429);
  if (accept === 'json') {
    res.json({
      ok: false,
      error: {
        code: 'RATE_LIMITED',
        message,
      },
    });
    return;
  }
  if (accept === 'html') {
    res.type('html').send(`<!doctype html><meta charset="utf-8"><title>请求太频繁</title><p>${message}</p>`);
    return;
  }
  res.type('text/plain').send(message);
}

function createRouteRateLimit({ windowSeconds, limit, message }) {
  return (req, res, next) => {
    const now = Date.now();
    cleanupExpired(now);
    const key = `${getClientIp(req)}:${req.method}:${req.path}`;
    const current = buckets.get(key) || { count: 0, resetAt: now + windowSeconds * 1000 };
    if (current.resetAt <= now) {
      current.count = 0;
      current.resetAt = now + windowSeconds * 1000;
    }
    current.count += 1;
    buckets.set(key, current);
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - current.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil(current.resetAt / 1000)));
    if (current.count > limit) {
      sendRateLimitResponse(req, res, message);
      return;
    }
    next();
  };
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
