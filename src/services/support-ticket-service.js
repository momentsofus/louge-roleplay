/**
 * @file src/services/support-ticket-service.js
 * @description 帮助与反馈工单服务：用户提交、追加、关闭、评分；管理员筛选、回复、备注、指派与状态流转。
 */

'use strict';

const { query } = require('../lib/db');
const {
  SupportTicketValidationError,
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
} = require('./support-tickets/constants');
const { nowSql, toNumber, buildBugLogUrl } = require('./support-tickets/utils');
const { ensureSupportTicketSchema } = require('./support-tickets/schema');
const { hydrateTicket, hydrateMessage } = require('./support-tickets/payloads');
const { createSupportTicketAdminActions } = require('./support-tickets/admin-actions');
const { createSupportTicketUserActions } = require('./support-tickets/user-actions');

async function listSupportTicketsForUser(userId, options = {}) {
  await ensureSupportTicketSchema();
  const limit = Math.min(Math.max(Number(options.limit || 100), 1), 200);
  const rows = await query(
    `SELECT * FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT ${limit}`,
    [Number(userId)]
  );
  return rows.map(hydrateTicket);
}

async function getSupportTicketForUser(userId, ticketId) {
  await ensureSupportTicketSchema();
  const rows = await query('SELECT * FROM support_tickets WHERE id = ? AND user_id = ? LIMIT 1', [
    Number(ticketId),
    Number(userId),
  ]);
  return hydrateTicket(rows[0] || null);
}

async function getSupportTicketForAdmin(ticketId) {
  await ensureSupportTicketSchema();
  const rows = await query(
    `SELECT st.*, u.username, u.public_id, u.email, u.phone, u.role, u.status AS user_status,
            au.username AS assigned_admin_username
       FROM support_tickets st
       JOIN users u ON u.id = st.user_id
       LEFT JOIN users au ON au.id = st.assigned_admin_user_id
      WHERE st.id = ?
      LIMIT 1`,
    [Number(ticketId)]
  );
  return hydrateTicket(rows[0] || null);
}

const { createSupportTicket, addUserSupportTicketMessage, closeSupportTicketByUser } =
  createSupportTicketUserActions({ ensureSupportTicketSchema, getSupportTicketForUser });

const {
  listSupportTicketsForAdmin,
  getSupportTicketStats,
  adminUpdateSupportTicket,
  addAdminSupportTicketMessage,
} = createSupportTicketAdminActions({ ensureSupportTicketSchema, getSupportTicketForAdmin });

async function listSupportTicketMessages(ticketId, options = {}) {
  await ensureSupportTicketSchema();
  const includeInternal = Boolean(options.includeInternal);
  const params = [Number(ticketId)];
  let sql = `SELECT stm.*, u.username AS sender_username, u.role AS sender_role
               FROM support_ticket_messages stm
               LEFT JOIN users u ON u.id = stm.sender_user_id
              WHERE stm.ticket_id = ?`;
  if (!includeInternal) {
    sql += " AND stm.message_type <> 'internal_note'";
  }
  sql += ' ORDER BY stm.created_at ASC, stm.id ASC';
  const rows = await query(sql, params);
  return rows.map(hydrateMessage);
}

async function markSupportTicketReadForUser(userId, ticketId) {
  const ticket = await getSupportTicketForUser(userId, ticketId);
  if (!ticket) return false;
  await query(
    `UPDATE support_tickets SET unread_for_user = 0, updated_at = ${nowSql()} WHERE id = ?`,
    [Number(ticketId)]
  );
  return true;
}

async function markSupportTicketReadForAdmin(ticketId) {
  await ensureSupportTicketSchema();
  await query(
    `UPDATE support_tickets SET unread_for_admin = 0, updated_at = ${nowSql()} WHERE id = ?`,
    [Number(ticketId)]
  );
}

async function getSupportTicketDetailForUser(userId, ticketId) {
  const ticket = await getSupportTicketForUser(userId, ticketId);
  if (!ticket) return null;
  await markSupportTicketReadForUser(userId, ticketId);
  const messages = await listSupportTicketMessages(ticketId, { includeInternal: false });
  return { ticket: { ...ticket, unread_for_user: 0 }, messages };
}

async function getSupportTicketDetailForAdmin(ticketId) {
  const ticket = await getSupportTicketForAdmin(ticketId);
  if (!ticket) return null;
  await markSupportTicketReadForAdmin(ticketId);
  const messages = await listSupportTicketMessages(ticketId, { includeInternal: true });
  return { ticket: { ...ticket, unread_for_admin: 0 }, messages };
}

async function getUnreadSupportTicketCountForUser(userId) {
  await ensureSupportTicketSchema();
  const rows = await query(
    'SELECT COALESCE(SUM(unread_for_user), 0) AS count FROM support_tickets WHERE user_id = ? AND unread_for_user > 0',
    [Number(userId)]
  );
  return toNumber(rows[0]?.count);
}

async function getOpenSupportTicketCountForUser(userId) {
  await ensureSupportTicketSchema();
  const rows = await query(
    "SELECT COUNT(*) AS count FROM support_tickets WHERE user_id = ? AND status NOT IN ('resolved','closed')",
    [Number(userId)]
  );
  return toNumber(rows[0]?.count);
}

async function getSupportTicketRealtimeSnapshot(userId) {
  await ensureSupportTicketSchema();
  const [count, latestRows] = await Promise.all([
    getUnreadSupportTicketCountForUser(userId),
    query(
      `SELECT id, ticket_code, title, status, priority, unread_for_user, updated_at, last_admin_message_at
         FROM support_tickets
        WHERE user_id = ? AND unread_for_user > 0
        ORDER BY last_admin_message_at DESC, updated_at DESC, id DESC
        LIMIT 5`,
      [Number(userId)]
    ),
  ]);
  return { unreadCount: count, latest: latestRows.map(hydrateTicket) };
}

module.exports = {
  SupportTicketValidationError,
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  ensureSupportTicketSchema,
  createSupportTicket,
  listSupportTicketsForUser,
  getSupportTicketForUser,
  getSupportTicketDetailForUser,
  addUserSupportTicketMessage,
  closeSupportTicketByUser,
  listSupportTicketsForAdmin,
  getSupportTicketForAdmin,
  getSupportTicketDetailForAdmin,
  getSupportTicketStats,
  getUnreadSupportTicketCountForUser,
  getSupportTicketRealtimeSnapshot,
  getOpenSupportTicketCountForUser,
  buildBugLogUrl,
  adminUpdateSupportTicket,
  addAdminSupportTicketMessage,
};
