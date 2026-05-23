/**
 * @file src/backend/session-store.js
 * @description Fastify session stores for Redis and in-memory fallback.
 */

'use strict';

const logger = require('../lib/logger');
const { redisClient, isRedisReal } = require('../lib/redis');

function toCallback(promise, callback) {
  promise.then((value) => callback(null, value)).catch((error) => callback(error));
}

class RedisSessionStore {
  constructor({ prefix = 'sess:' } = {}) {
    this.prefix = prefix;
  }

  key(sessionId) {
    return `${this.prefix}${sessionId}`;
  }

  get(sessionId, callback) {
    toCallback(
      (async () => {
        const raw = await redisClient.get(this.key(sessionId));
        return raw ? JSON.parse(raw) : null;
      })(),
      callback
    );
  }

  set(sessionId, session, callback) {
    toCallback(
      (async () => {
        const ttlMs = Number(session?.cookie?.expires
          ? new Date(session.cookie.expires).getTime() - Date.now()
          : session?.cookie?.maxAge || 7 * 24 * 60 * 60 * 1000);
        const ttlSeconds = Math.max(1, Math.ceil(ttlMs / 1000));
        await redisClient.setEx(this.key(sessionId), ttlSeconds, JSON.stringify(session || {}));
      })(),
      callback
    );
  }

  destroy(sessionId, callback) {
    toCallback(redisClient.del(this.key(sessionId)).then(() => undefined), callback);
  }
}

class MemorySessionStore {
  constructor() {
    this.sessions = new Map();
    logger.warn('[bootstrap] Session 使用内存存储（重启后登录状态清空，不适合生产）');
  }

  get(sessionId, callback) {
    const record = this.sessions.get(sessionId);
    if (!record) return callback(null, null);
    if (record.expiresAt && record.expiresAt <= Date.now()) {
      this.sessions.delete(sessionId);
      return callback(null, null);
    }
    callback(null, record.session);
  }

  set(sessionId, session, callback) {
    const ttlMs = Number(session?.cookie?.expires
      ? new Date(session.cookie.expires).getTime() - Date.now()
      : session?.cookie?.maxAge || 7 * 24 * 60 * 60 * 1000);
    this.sessions.set(sessionId, {
      session,
      expiresAt: Date.now() + Math.max(1000, ttlMs),
    });
    callback();
  }

  destroy(sessionId, callback) {
    this.sessions.delete(sessionId);
    callback();
  }
}

function createSessionStore() {
  return isRedisReal() ? new RedisSessionStore() : new MemorySessionStore();
}

module.exports = {
  createSessionStore,
  RedisSessionStore,
  MemorySessionStore,
};
