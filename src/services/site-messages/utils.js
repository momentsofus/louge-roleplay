'use strict';

const { redisClient } = require('../../lib/redis');

class SiteMessageValidationError extends Error {
  constructor(message, code = 'SITE_MESSAGE_VALIDATION_ERROR') {
    super(message);
    this.name = 'SiteMessageValidationError';
    this.code = code;
    this.statusCode = 400;
  }
}

const VALID_TARGET_MODES = new Set(['all', 'filtered', 'users']);
const VALID_ROLES = new Set(['any', 'user', 'admin']);
const VALID_STATUSES = new Set(['any', 'active', 'blocked']);
const TRUTHY_VALUES = new Set(['1', 'true', 'on', 'yes', 'y']);

function normalizeString(value, maxLength = 255) {
  return String(value || '')
    .trim()
    .slice(0, maxLength);
}

function normalizeBoolean(value) {
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value ? 1 : 0;
  return TRUTHY_VALUES.has(
    String(value || '')
      .trim()
      .toLowerCase()
  )
    ? 1
    : 0;
}

function normalizeChoice(value, allowedSet, fallback) {
  const normalized = normalizeString(value, 80);
  return allowedSet.has(normalized) ? normalized : fallback;
}

function isDuplicateColumnError(error) {
  return /duplicate column|already exists/i.test(String(error?.message || ''));
}

function isDuplicateIndexError(error) {
  return /duplicate key|already exists/i.test(String(error?.message || ''));
}

function isDeadlockOrLockWaitError(error) {
  const message = String(error?.message || '');
  return (
    error?.code === 'ER_LOCK_DEADLOCK' ||
    error?.errno === 1213 ||
    /deadlock found when trying to get lock/i.test(message) ||
    error?.code === 'ER_LOCK_WAIT_TIMEOUT' ||
    error?.errno === 1205 ||
    /lock wait timeout exceeded/i.test(message)
  );
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeUserIdList(value) {
  const source = Array.isArray(value) ? value : String(value || '').split(/[\s,，;；]+/);
  return Array.from(
    new Set(
      source
        .map((item) => Number(String(item || '').trim()))
        .filter((item) => Number.isFinite(item) && item > 0)
    )
  );
}

async function invalidateUnreadSiteMessageCountCache(userIds = []) {
  const ids = Array.from(
    new Set(
      (Array.isArray(userIds) ? userIds : [userIds])
        .map((id) => Number(id || 0))
        .filter((id) => id > 0)
    )
  );
  if (!ids.length) return;
  try {
    await redisClient.del(ids.map((id) => `site-message:unread-count:${id}:v1`));
  } catch (_) {}
}

async function invalidateAllUnreadSiteMessageCountCacheBestEffort() {
  // 全员投递/撤回时不做 KEYS/SCAN，避免线上 Redis 阻塞；20 秒 TTL 会自然收敛。
}

function buildMessagePayload(payload = {}) {
  const title = normalizeString(payload.title, 120);
  const body = normalizeString(payload.body, 6000);
  if (!title)
    throw new SiteMessageValidationError('站内信标题不能为空。', 'SITE_MESSAGE_TITLE_REQUIRED');
  if (!body)
    throw new SiteMessageValidationError('站内信内容不能为空。', 'SITE_MESSAGE_BODY_REQUIRED');

  const targetMode = normalizeChoice(
    payload.targetMode || payload.target_mode,
    VALID_TARGET_MODES,
    'all'
  );
  const filterRole = normalizeChoice(payload.filterRole || payload.filter_role, VALID_ROLES, 'any');
  const filterStatus = normalizeChoice(
    payload.filterStatus || payload.filter_status,
    VALID_STATUSES,
    'any'
  );
  const filterPlanCode = normalizeString(payload.filterPlanCode || payload.filter_plan_code, 50);
  const userIds = normalizeUserIdList(payload.userIds || payload.user_ids);

  if (targetMode === 'users' && !userIds.length) {
    throw new SiteMessageValidationError(
      '请至少填写一个用户 ID。',
      'SITE_MESSAGE_RECIPIENT_REQUIRED'
    );
  }

  return {
    title,
    body,
    targetMode,
    filterRole,
    filterStatus,
    filterPlanCode,
    userIds,
    isImportant: normalizeBoolean(payload.isImportant || payload.is_important),
  };
}

module.exports = {
  SiteMessageValidationError,
  VALID_TARGET_MODES,
  VALID_ROLES,
  VALID_STATUSES,
  normalizeString,
  normalizeBoolean,
  normalizeChoice,
  isDuplicateColumnError,
  isDuplicateIndexError,
  isDeadlockOrLockWaitError,
  delay,
  normalizeUserIdList,
  buildMessagePayload,
  invalidateUnreadSiteMessageCountCache,
  invalidateAllUnreadSiteMessageCountCacheBestEffort,
};
