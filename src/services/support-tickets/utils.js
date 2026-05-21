'use strict';

const crypto = require('node:crypto');
const { URL, URLSearchParams } = require('node:url');

const TRUTHY_VALUES = new Set(['1', 'true', 'on', 'yes', 'y']);

function normalizeString(value, maxLength = 255) {
  return String(value || '')
    .trim()
    .slice(0, maxLength);
}

function normalizeNullableString(value, maxLength = 255) {
  const normalized = normalizeString(value, maxLength);
  return normalized || null;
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

function normalizeChoice(value, allowed, fallback) {
  const normalized = normalizeString(value, 60);
  return allowed.has(normalized) ? normalized : fallback;
}

function isDuplicateColumnError(error) {
  return /duplicate column|already exists/i.test(String(error?.message || ''));
}

function isDuplicateIndexError(error) {
  return /duplicate key|already exists/i.test(String(error?.message || ''));
}

function nowSql() {
  return 'NOW()';
}

function toNumber(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

function buildTicketCode() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `TK-${date}-${suffix}`;
}

function normalizeBugId(value = '') {
  const normalized = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 48);
  return normalized || null;
}

function parseBugOccurredAt(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function deriveRelatedUrl(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return `${url.pathname}${url.search}${url.hash}`.slice(0, 600) || raw.slice(0, 600);
  } catch (_) {
    return raw.slice(0, 600);
  }
}

function buildBugLogUrl(ticket = {}) {
  const bugId = normalizeBugId(ticket.bug_id || ticket.request_id || '');
  if (!bugId) return '';
  const dateSource = ticket.bug_occurred_at || ticket.created_at || new Date();
  const date = new Date(String(dateSource).replace(' ', 'T'));
  const dateKey = Number.isNaN(date.getTime())
    ? new Date().toISOString().slice(0, 10)
    : date.toISOString().slice(0, 10);
  const params = new URLSearchParams({ date: dateKey, q: bugId, pageSize: '100' });
  return `/admin/logs?${params.toString()}`;
}

module.exports = {
  normalizeString,
  normalizeNullableString,
  normalizeBoolean,
  normalizeChoice,
  isDuplicateColumnError,
  isDuplicateIndexError,
  nowSql,
  toNumber,
  buildTicketCode,
  normalizeBugId,
  parseBugOccurredAt,
  deriveRelatedUrl,
  buildBugLogUrl,
};
