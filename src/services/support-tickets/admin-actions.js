'use strict';

const { query, withTransaction } = require('../../lib/db');
const {
  SupportTicketValidationError,
  VALID_CATEGORIES,
  VALID_PRIORITIES,
  VALID_STATUSES,
  ADMIN_MESSAGE_TYPES,
} = require('./constants');
const { normalizeString, normalizeChoice, nowSql, toNumber } = require('./utils');
const { hydrateTicket, buildAdminFilters } = require('./payloads');

function createSupportTicketAdminActions({ ensureSupportTicketSchema, getSupportTicketForAdmin }) {
  async function listSupportTicketsForAdmin(filters = {}, options = {}) {
    await ensureSupportTicketSchema();
    const data = buildAdminFilters(filters);
    const limit = Math.min(Math.max(Number(options.limit || 100), 1), 300);
    const params = [];
    let where = 'WHERE 1 = 1';
    if (data.status) {
      where += ' AND st.status = ?';
      params.push(data.status);
    }
    if (data.priority) {
      where += ' AND st.priority = ?';
      params.push(data.priority);
    }
    if (data.category) {
      where += ' AND st.category = ?';
      params.push(data.category);
    }
    if (data.unreadOnly) {
      where += ' AND st.unread_for_admin > 0';
    }
    if (data.assigned === 'me' && options.adminUserId) {
      where += ' AND st.assigned_admin_user_id = ?';
      params.push(Number(options.adminUserId));
    }
    if (data.assigned === 'unassigned') {
      where += ' AND st.assigned_admin_user_id IS NULL';
    }
    if (data.q) {
      where +=
        ' AND (st.ticket_code LIKE ? OR st.title LIKE ? OR st.bug_id LIKE ? OR st.request_id LIKE ? OR u.username LIKE ? OR u.public_id LIKE ?)';
      const like = `%${data.q}%`;
      params.push(like, like, like, like, like, like);
    }
    const rows = await query(
      `SELECT st.*, u.username, u.public_id, u.email, u.phone, au.username AS assigned_admin_username
       FROM support_tickets st
       JOIN users u ON u.id = st.user_id
       LEFT JOIN users au ON au.id = st.assigned_admin_user_id
       ${where}
      ORDER BY
        CASE st.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'normal' THEN 2 ELSE 1 END DESC,
        st.unread_for_admin DESC,
        st.last_message_at DESC,
        st.id DESC
      LIMIT ${limit}`,
      params
    );
    return { filters: data, tickets: rows.map(hydrateTicket) };
  }

  async function getSupportTicketStats() {
    await ensureSupportTicketSchema();
    const rows = await query(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('open','pending_admin') THEN 1 ELSE 0 END) AS pending_admin,
      SUM(CASE WHEN status = 'pending_user' THEN 1 ELSE 0 END) AS pending_user,
      SUM(CASE WHEN status IN ('resolved','closed') THEN 1 ELSE 0 END) AS finished,
      SUM(CASE WHEN unread_for_admin > 0 THEN 1 ELSE 0 END) AS unread_admin,
      SUM(CASE WHEN DATE(created_at) = DATE(NOW()) THEN 1 ELSE 0 END) AS created_today
    FROM support_tickets
  `);
    const row = rows[0] || {};
    return {
      total: toNumber(row.total),
      pendingAdmin: toNumber(row.pending_admin),
      pendingUser: toNumber(row.pending_user),
      finished: toNumber(row.finished),
      unreadAdmin: toNumber(row.unread_admin),
      createdToday: toNumber(row.created_today),
    };
  }

  async function adminUpdateSupportTicket(ticketId, payload = {}, adminUserId = null) {
    await ensureSupportTicketSchema();
    const status = normalizeChoice(payload.status, VALID_STATUSES, 'pending_user');
    const priority = normalizeChoice(payload.priority, VALID_PRIORITIES, 'normal');
    const category = normalizeChoice(payload.category, VALID_CATEGORIES, 'other');
    const assignedRaw = normalizeString(
      payload.assignedAdminUserId || payload.assigned_admin_user_id,
      40
    );
    const assignedAdminUserId =
      assignedRaw === 'me' ? Number(adminUserId || 0) : assignedRaw ? Number(assignedRaw) : null;
    const finalAssigned =
      Number.isFinite(assignedAdminUserId) && assignedAdminUserId > 0 ? assignedAdminUserId : null;
    await query(
      `UPDATE support_tickets
        SET status = ?, priority = ?, category = ?, assigned_admin_user_id = ?,
            resolved_at = CASE WHEN ? = 'resolved' THEN ${nowSql()} ELSE resolved_at END,
            closed_at = CASE WHEN ? = 'closed' THEN ${nowSql()} ELSE closed_at END,
            updated_at = ${nowSql()}
      WHERE id = ?`,
      [status, priority, category, finalAssigned, status, status, Number(ticketId)]
    );
    return getSupportTicketForAdmin(ticketId);
  }

  async function addAdminSupportTicketMessage(ticketId, adminUserId, payload = {}) {
    await ensureSupportTicketSchema();
    const messageType = normalizeChoice(
      payload.messageType || payload.message_type,
      ADMIN_MESSAGE_TYPES,
      'admin_reply'
    );
    const body = normalizeString(payload.body, 8000);
    if (!body)
      throw new SupportTicketValidationError('回复内容不能为空。', 'SUPPORT_ADMIN_REPLY_REQUIRED');
    const nextStatus = normalizeChoice(
      payload.nextStatus || payload.status,
      VALID_STATUSES,
      messageType === 'internal_note' ? 'pending_admin' : 'pending_user'
    );
    await withTransaction(async (conn) => {
      await conn.execute(
        `INSERT INTO support_ticket_messages (ticket_id, sender_user_id, message_type, body, metadata_json, created_at)
       VALUES (?, ?, ?, ?, NULL, ${nowSql()})`,
        [Number(ticketId), Number(adminUserId || 0) || null, messageType, body]
      );
      if (messageType === 'internal_note') {
        await conn.execute(`UPDATE support_tickets SET updated_at = ${nowSql()} WHERE id = ?`, [
          Number(ticketId),
        ]);
      } else {
        await conn.execute(
          `UPDATE support_tickets
            SET status = ?, assigned_admin_user_id = COALESCE(assigned_admin_user_id, ?),
                last_message_at = ${nowSql()}, last_admin_message_at = ${nowSql()}, unread_for_user = unread_for_user + 1,
                unread_for_admin = 0, reply_count = reply_count + 1,
                resolved_at = CASE WHEN ? = 'resolved' THEN ${nowSql()} ELSE resolved_at END,
                closed_at = CASE WHEN ? = 'closed' THEN ${nowSql()} ELSE closed_at END,
                updated_at = ${nowSql()}
          WHERE id = ?`,
          [nextStatus, Number(adminUserId || 0) || null, nextStatus, nextStatus, Number(ticketId)]
        );
      }
    });
    return getSupportTicketForAdmin(ticketId);
  }

  return {
    listSupportTicketsForAdmin,
    getSupportTicketStats,
    adminUpdateSupportTicket,
    addAdminSupportTicketMessage,
  };
}

module.exports = { createSupportTicketAdminActions };
