'use strict';

const {
  isNotificationPageScope,
  normalizeNotificationPageScope,
} = require('../../server-helpers/notification-page-scopes');

const DEFAULT_SUPPORT_QR_URL =
  'https://work.weixin.qq.com/u/vc4a43a573988025fe?v=5.0.7.68221&bb=66637a4084';

const VALID_NOTIFICATION_TYPES = new Set([
  'general',
  'new_user',
  'support',
  'error',
  'bug_support',
  'maintenance',
]);
const VALID_DISPLAY_POSITIONS = new Set(['modal', 'toast', 'banner']);
const VALID_AUDIENCES = new Set(['all', 'guest', 'user', 'admin']);
const DEFAULT_DISPLAY_SCOPES = ['global'];

const TRUTHY_VALUES = new Set(['1', 'true', 'on', 'yes', 'y']);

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

function normalizeString(value, maxLength = 255) {
  return String(value || '')
    .trim()
    .slice(0, maxLength);
}

function normalizeChoice(value, allowedSet, fallback) {
  const normalized = normalizeString(value, 80);
  return allowedSet.has(normalized) ? normalized : fallback;
}

function normalizeDisplayScopes(value) {
  const source = Array.isArray(value) ? value : String(value || '').split(',');
  const scopes = source.map((item) => normalizeString(item, 40)).filter(isNotificationPageScope);
  const uniqueScopes = Array.from(new Set(scopes));
  if (!uniqueScopes.length || uniqueScopes.includes('global')) {
    return [...DEFAULT_DISPLAY_SCOPES];
  }
  return uniqueScopes;
}

function encodeDisplayScopes(value) {
  return normalizeDisplayScopes(value).join(',');
}

function decodeDisplayScopes(value) {
  return normalizeDisplayScopes(value);
}

function isDuplicateColumnError(error) {
  return /duplicate column|already exists/i.test(String(error?.message || ''));
}

function normalizeOptionalDate(value) {
  const raw = normalizeString(value, 40);
  if (!raw) return null;
  // datetime-local: 2026-05-01T03:30 → SQL-friendly: 2026-05-01 03:30:00
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw)) {
    return raw.replace('T', ' ').slice(0, 16) + ':00';
  }
  return raw;
}

function toNumber(value, fallback = null) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function decodeNotification(row) {
  if (!row) return null;
  const displayScopes = decodeDisplayScopes(row.display_scopes || row.display_scope || 'global');
  return {
    ...row,
    id: Number(row.id),
    is_active: Number(row.is_active || 0),
    force_display: Number(row.force_display || 0),
    show_once: Number(row.show_once || 0),
    new_user_only: Number(row.new_user_only || 0),
    priority: Number(row.priority || 0),
    display_duration_ms: Number(row.display_duration_ms || 0),
    display_scopes: displayScopes.join(','),
    displayScopes,
  };
}

function formatDateForInput(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw.replace(' ', 'T').slice(0, 16);
}

module.exports = {
  DEFAULT_SUPPORT_QR_URL,
  VALID_NOTIFICATION_TYPES,
  VALID_DISPLAY_POSITIONS,
  VALID_AUDIENCES,
  DEFAULT_DISPLAY_SCOPES,
  normalizeBoolean,
  normalizeString,
  normalizeChoice,
  normalizeDisplayScopes,
  encodeDisplayScopes,
  decodeDisplayScopes,
  isDuplicateColumnError,
  normalizeOptionalDate,
  toNumber,
  decodeNotification,
  formatDateForInput,
  normalizeNotificationPageScope,
};
