'use strict';

const { getDbType } = require('../../lib/db');

function nowSql() {
  return getDbType() === 'sqlite' ? "datetime('now')" : 'NOW()';
}

function jsonStringify(value) {
  return JSON.stringify(value || {});
}

function safeJson(value, fallback = {}) {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch (_) {
    return fallback;
  }
}

function toNumber(value, fallback = 0) {
  const number = Number(value ?? fallback);
  return Number.isFinite(number) ? number : fallback;
}

function toInt(value, fallback = 0) {
  const number = Number(value ?? fallback);
  return Number.isSafeInteger(number) ? number : fallback;
}

function normalizeDateInput(value) {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().replace('T', ' ').slice(0, 19);
  }

  const text = String(value).trim();
  if (!text) return null;

  const parsedMs = Date.parse(text);
  if (Number.isFinite(parsedMs)) {
    return new Date(parsedMs).toISOString().replace('T', ' ').slice(0, 19);
  }

  const normalized = text.includes('T') ? text.replace('T', ' ') : text;
  return normalized.length === 16 ? `${normalized}:00` : normalized.slice(0, 19);
}

function isActiveWindow(row = {}, now = new Date()) {
  if (String(row.status || '') !== 'active') return false;
  const startsAt = row.starts_at || row.started_at;
  const endsAt = row.ends_at || row.ended_at;
  const startMs = startsAt ? new Date(startsAt).getTime() : 0;
  const endMs = endsAt ? new Date(endsAt).getTime() : Infinity;
  const nowMs = now.getTime();
  return (
    (!Number.isFinite(startMs) || startMs <= nowMs) && (!Number.isFinite(endMs) || endMs > nowMs)
  );
}

function calculateQuotaPercent(used, total) {
  const safeUsed = Math.max(0, Number(used || 0));
  const safeTotal = Math.max(0, Number(total || 0));
  if (!safeTotal) return 0;
  return Math.min(100, Math.round((safeUsed / safeTotal) * 100));
}

function quotaState(requestPercent, tokenPercent) {
  const value = Math.max(Number(requestPercent || 0), Number(tokenPercent || 0));
  if (value >= 90) return 'danger';
  if (value >= 70) return 'warn';
  return 'healthy';
}

function mergeBillingMode(modes = []) {
  const set = new Set(modes.filter(Boolean));
  if (set.has('hybrid')) return 'hybrid';
  if (set.has('per_request') && set.has('per_token')) return 'hybrid';
  if (set.has('per_token')) return 'per_token';
  return 'per_request';
}

function effectiveAccountTotal(account = {}) {
  if (
    String(account.quota_period || '') === 'lifetime' ||
    String(account.reset_policy || '') === 'none'
  ) {
    return toNumber(account.remaining_amount, 0);
  }
  return toNumber(account.total_amount, 0);
}

module.exports = {
  nowSql,
  jsonStringify,
  safeJson,
  toNumber,
  toInt,
  normalizeDateInput,
  isActiveWindow,
  calculateQuotaPercent,
  quotaState,
  mergeBillingMode,
  effectiveAccountTotal,
};
