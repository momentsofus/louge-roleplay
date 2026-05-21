'use strict';

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const VALID_STATUSES = new Set(['draft', 'published', 'blocked']);
const VALID_VISIBILITIES = new Set(['public', 'private', 'unlisted']);

function normalizePositiveInteger(value, fallback = 0) {
  const number = Number(value || 0);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function normalizeStatusFilter(value) {
  const raw = String(value || 'all').trim();
  return raw === 'all' || VALID_STATUSES.has(raw) ? raw : 'all';
}

function normalizeVisibilityFilter(value) {
  const raw = String(value || 'all').trim();
  return raw === 'all' || VALID_VISIBILITIES.has(raw) ? raw : 'all';
}

function normalizeKeyword(value) {
  return String(value || '')
    .trim()
    .slice(0, 120);
}

function trimPreview(value = '', maxLength = 180) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('zh-CN', { timeZone: 'Asia/Hong_Kong', hour12: false });
}

function buildCharacterWhere(filters = {}) {
  const clauses = [];
  const params = [];
  const userId = normalizePositiveInteger(filters.userId);
  const keyword = normalizeKeyword(filters.keyword);
  const status = normalizeStatusFilter(filters.status);
  const visibility = normalizeVisibilityFilter(filters.visibility);

  if (userId) {
    clauses.push('c.user_id = ?');
    params.push(userId);
  }
  if (status !== 'all') {
    clauses.push('c.status = ?');
    params.push(status);
  }
  if (visibility !== 'all') {
    clauses.push('c.visibility = ?');
    params.push(visibility);
  }
  if (keyword) {
    clauses.push('(c.name LIKE ? OR c.summary LIKE ? OR u.username LIKE ? OR u.nickname LIKE ?)');
    const likeKeyword = `%${keyword}%`;
    params.push(likeKeyword, likeKeyword, likeKeyword, likeKeyword);
  }

  return {
    whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
    normalized: { userId, keyword, status, visibility },
  };
}

module.exports = {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  VALID_STATUSES,
  normalizePositiveInteger,
  trimPreview,
  formatDateTime,
  buildCharacterWhere,
};
