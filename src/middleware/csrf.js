/**
 * @file src/middleware/csrf.js
 * @description 基于 session 的轻量 CSRF 防护。优先校验 token；为避免上线时旧页面脚本瞬断，允许同源 Origin/Referer 兜底。
 */

'use strict';

const { randomBytes, timingSafeEqual, createHmac } = require('node:crypto');

const config = require('../config');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const TOKEN_VERSION = 'v1';

function signToken(nonce) {
  return createHmac('sha256', config.sessionSecret).update(`${TOKEN_VERSION}.${nonce}`).digest('hex');
}

function createCsrfToken() {
  const nonce = randomBytes(32).toString('hex');
  return `${TOKEN_VERSION}.${nonce}.${signToken(nonce)}`;
}

function isStatelessTokenValid(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return false;
  const [, nonce, signature] = parts;
  if (!/^[a-f0-9]{64}$/i.test(nonce) || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  return safeCompare(signature, signToken(nonce));
}

function safeCompare(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  if (left.length !== right.length || left.length === 0) {
    return false;
  }
  return timingSafeEqual(left, right);
}

function getSubmittedToken(req) {
  const headers = req.headers || {};
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const query = req.query && typeof req.query === 'object' ? req.query : {};
  return String(
    headers['x-csrf-token'] ||
      headers['csrf-token'] ||
      body._csrf ||
      query._csrf ||
      ''
  ).trim();
}

function getExpectedOrigin(req) {
  const host = typeof req.get === 'function' ? req.get('host') : req.headers?.host;
  if (!host) return '';
  const protocol = req.protocol || (req.secure ? 'https' : 'http');
  return `${protocol}://${host}`;
}

function isSameOrigin(req, rawUrl) {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(String(rawUrl));
    return parsed.origin === getExpectedOrigin(req);
  } catch (_) {
    return false;
  }
}

function getRequestHeader(req, name) {
  if (typeof req.get === 'function') return req.get(name);
  return req.headers?.[String(name || '').toLowerCase()];
}

function hasSameOriginSignal(req) {
  const origin = getRequestHeader(req, 'origin');
  if (origin) {
    return isSameOrigin(req, origin);
  }
  const referer = getRequestHeader(req, 'referer');
  return isSameOrigin(req, referer);
}

function csrfProtection(req, res, next) {
  if (!req.session) {
    return next(new Error('CSRF_SESSION_UNAVAILABLE'));
  }

  if (!req.session.csrfToken) {
    req.session.csrfToken = createCsrfToken();
  }

  req.csrfToken = () => req.session.csrfToken;
  res.locals.csrfToken = req.session.csrfToken;

  if (SAFE_METHODS.has(String(req.method || '').toUpperCase())) {
    return next();
  }

  const submittedToken = getSubmittedToken(req);
  if (safeCompare(submittedToken, req.session.csrfToken) || isStatelessTokenValid(submittedToken) || hasSameOriginSignal(req)) {
    return next();
  }

  const error = new Error('CSRF_TOKEN_INVALID');
  error.statusCode = 403;
  return next(error);
}

module.exports = {
  csrfProtection,
};
