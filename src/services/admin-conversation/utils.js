'use strict';

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

function normalizeDate(value) {
  const raw = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

function normalizePositiveInteger(value, fallback = 0) {
  const number = Number(value || 0);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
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

function normalizeStatusFilter(value) {
  const raw = String(value || 'all').trim();
  return ['all', 'active', 'archived', 'deleted'].includes(raw) ? raw : 'all';
}

function buildConversationWhere(filters = {}) {
  const clauses = [];
  const params = [];
  const userId = normalizePositiveInteger(filters.userId);
  const characterId = normalizePositiveInteger(filters.characterId);
  const date = normalizeDate(filters.date);
  const status = normalizeStatusFilter(filters.status);

  if (status !== 'all') {
    clauses.push('c.status = ?');
    params.push(status);
  }

  if (userId) {
    clauses.push('c.user_id = ?');
    params.push(userId);
  }
  if (characterId) {
    clauses.push('c.character_id = ?');
    params.push(characterId);
  }
  if (date) {
    clauses.push('DATE(c.created_at) = ?');
    params.push(date);
  }

  return {
    whereSql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
    normalized: { userId, characterId, date, status },
  };
}

module.exports = {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  normalizePositiveInteger,
  trimPreview,
  formatDateTime,
  buildConversationWhere,
};
