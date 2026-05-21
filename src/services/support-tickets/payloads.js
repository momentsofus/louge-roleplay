'use strict';

const { markdownToHtml } = require('../markdown-service');
const {
  SupportTicketValidationError,
  VALID_CATEGORIES,
  VALID_PRIORITIES,
  VALID_STATUSES,
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
} = require('./constants');
const {
  normalizeString,
  normalizeNullableString,
  normalizeBoolean,
  normalizeChoice,
  toNumber,
  normalizeBugId,
  parseBugOccurredAt,
  deriveRelatedUrl,
  buildBugLogUrl,
} = require('./utils');

function hydrateTicket(row = {}) {
  if (!row) return null;
  const latestAt = row.last_message_at || row.updated_at || row.created_at;
  const ageMs = latestAt ? Date.now() - new Date(String(latestAt).replace(' ', 'T')).getTime() : 0;
  const status = row.status || 'open';
  const needsAdmin = status === 'open' || status === 'pending_admin';
  return {
    ...row,
    id: toNumber(row.id),
    user_id: toNumber(row.user_id),
    assigned_admin_user_id: row.assigned_admin_user_id
      ? toNumber(row.assigned_admin_user_id)
      : null,
    unread_for_user: toNumber(row.unread_for_user),
    unread_for_admin: toNumber(row.unread_for_admin),
    reply_count: toNumber(row.reply_count),
    satisfaction_rating: row.satisfaction_rating ? toNumber(row.satisfaction_rating) : null,
    categoryLabel: CATEGORY_LABELS[row.category] || row.category || '其他',
    priorityLabel: PRIORITY_LABELS[row.priority] || row.priority || '普通',
    statusLabel: STATUS_LABELS[status] || status,
    isOpen: !['resolved', 'closed'].includes(status),
    needsAdminAttention: needsAdmin,
    isSlaRisk: needsAdmin && ageMs > 24 * 60 * 60 * 1000,
    bugLogUrl: buildBugLogUrl(row),
  };
}

function hydrateMessage(row = {}) {
  return {
    ...row,
    id: toNumber(row.id),
    ticket_id: toNumber(row.ticket_id),
    sender_user_id: row.sender_user_id ? toNumber(row.sender_user_id) : null,
    body_html: markdownToHtml(row.body || ''),
    isInternal: row.message_type === 'internal_note',
  };
}

function buildCreatePayload(payload = {}, currentUrl = '') {
  const title = normalizeString(payload.title, 160);
  const body = normalizeString(payload.body, 8000);
  if (!title) throw new SupportTicketValidationError('请填写反馈标题。', 'SUPPORT_TITLE_REQUIRED');
  if (!body)
    throw new SupportTicketValidationError(
      '请描述你遇到的问题或想反馈的内容。',
      'SUPPORT_BODY_REQUIRED'
    );
  const bugId = normalizeBugId(
    payload.bugId || payload.bug_id || payload.requestId || payload.request_id
  );
  return {
    title,
    body,
    category: normalizeChoice(payload.category, VALID_CATEGORIES, 'other'),
    priority: normalizeChoice(payload.priority, VALID_PRIORITIES, 'normal'),
    contactMethod: normalizeNullableString(payload.contactMethod || payload.contact_method, 160),
    relatedUrl: deriveRelatedUrl(payload.relatedUrl || payload.related_url || currentUrl),
    requestId: normalizeNullableString(payload.requestId || payload.request_id || bugId, 120),
    bugId,
    bugOccurredAt: parseBugOccurredAt(payload.bugOccurredAt || payload.bug_occurred_at),
    environment: normalizeNullableString(payload.environment, 2000),
  };
}

function buildAdminFilters(filters = {}) {
  const data = {
    status: normalizeString(filters.status, 40),
    priority: normalizeString(filters.priority, 40),
    category: normalizeString(filters.category, 40),
    q: normalizeString(filters.q, 120),
    assigned: normalizeString(filters.assigned, 40),
    unreadOnly: normalizeBoolean(filters.unreadOnly),
  };
  if (data.status && !VALID_STATUSES.has(data.status)) data.status = '';
  if (data.priority && !VALID_PRIORITIES.has(data.priority)) data.priority = '';
  if (data.category && !VALID_CATEGORIES.has(data.category)) data.category = '';
  return data;
}

module.exports = { hydrateTicket, hydrateMessage, buildCreatePayload, buildAdminFilters };
