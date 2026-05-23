'use strict';

const { query, withTransaction } = require('../../lib/db');
const { SupportTicketValidationError } = require('./constants');
const { normalizeString, normalizeNullableString, nowSql, buildTicketCode } = require('./utils');
const { buildCreatePayload } = require('./payloads');

function createSupportTicketUserActions({ ensureSupportTicketSchema, getSupportTicketForUser }) {
  async function createSupportTicket(userId, payload = {}, options = {}) {
    await ensureSupportTicketSchema();
    const data = buildCreatePayload(payload, options.currentUrl || '');

    if (data.bugId) {
      const existingRows = await query(
        `SELECT *
           FROM support_tickets
          WHERE user_id = ?
            AND bug_id = ?
            AND status IN ('open', 'pending_admin', 'pending_user')
          ORDER BY updated_at DESC, id DESC
          LIMIT 1`,
        [Number(userId), data.bugId]
      );
      const existingTicket = existingRows[0] || null;
      if (existingTicket) {
        const ticketId = Number(existingTicket.id);
        await withTransaction(async (conn) => {
          await conn.execute(
            `INSERT INTO support_ticket_messages (ticket_id, sender_user_id, message_type, body, metadata_json, created_at)
             VALUES (?, ?, 'user_message', ?, ?, ${nowSql()})`,
            [
              ticketId,
              Number(userId),
              data.body,
              JSON.stringify({
                source: 'bug_auto_prefill_duplicate',
                bugId: data.bugId,
              }),
            ]
          );
          await conn.execute(
            `UPDATE support_tickets
                SET status = 'pending_admin',
                    last_message_at = ${nowSql()},
                    last_user_message_at = ${nowSql()},
                    unread_for_admin = unread_for_admin + 1,
                    reply_count = reply_count + 1,
                    updated_at = ${nowSql()},
                    resolved_at = NULL,
                    closed_at = NULL
              WHERE id = ?`,
            [ticketId]
          );
        });
        return getSupportTicketForUser(userId, ticketId);
      }
    }

    const ticketCode = buildTicketCode();
    const result = await withTransaction(async (conn) => {
      const [ticketResult] = await conn.execute(
        `INSERT INTO support_tickets (
        ticket_code, user_id, title, category, priority, status, contact_method, related_url, request_id, bug_id, bug_occurred_at,
        environment, last_message_at, last_user_message_at, unread_for_admin, reply_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'pending_admin', ?, ?, ?, ?, ?, ?, ${nowSql()}, ${nowSql()}, 1, 1, ${nowSql()}, ${nowSql()})`,
        [
          ticketCode,
          Number(userId),
          data.title,
          data.category,
          data.priority,
          data.contactMethod,
          data.relatedUrl,
          data.requestId,
          data.bugId,
          data.bugOccurredAt,
          data.environment,
        ]
      );
      const ticketId = Number(ticketResult.insertId);
      await conn.execute(
        `INSERT INTO support_ticket_messages (ticket_id, sender_user_id, message_type, body, metadata_json, created_at)
       VALUES (?, ?, 'user_message', ?, ?, ${nowSql()})`,
        [
          ticketId,
          Number(userId),
          data.body,
          JSON.stringify({
            source: data.bugId ? 'bug_auto_prefill' : 'support_form',
            bugId: data.bugId || undefined,
          }),
        ]
      );
      return { ticketId };
    });
    return getSupportTicketForUser(userId, result.ticketId);
  }

  async function addUserSupportTicketMessage(userId, ticketId, bodyValue = '') {
    await ensureSupportTicketSchema();
    const ticket = await getSupportTicketForUser(userId, ticketId);
    if (!ticket)
      throw new SupportTicketValidationError('工单不存在或无权访问。', 'SUPPORT_TICKET_NOT_FOUND');
    if (ticket.status === 'closed')
      throw new SupportTicketValidationError('工单已关闭，不能继续回复。', 'SUPPORT_TICKET_CLOSED');
    const body = normalizeString(bodyValue, 8000);
    if (!body)
      throw new SupportTicketValidationError('回复内容不能为空。', 'SUPPORT_REPLY_REQUIRED');
    await withTransaction(async (conn) => {
      await conn.execute(
        `INSERT INTO support_ticket_messages (ticket_id, sender_user_id, message_type, body, metadata_json, created_at)
         VALUES (?, ?, 'user_message', ?, NULL, ${nowSql()})`,
        [Number(ticketId), Number(userId), body]
      );
      await conn.execute(
        `UPDATE support_tickets
            SET status = 'pending_admin', last_message_at = ${nowSql()}, last_user_message_at = ${nowSql()},
                unread_for_admin = unread_for_admin + 1, reply_count = reply_count + 1,
                updated_at = ${nowSql()}, resolved_at = NULL, closed_at = NULL
          WHERE id = ?`,
        [Number(ticketId)]
      );
    });
    return getSupportTicketForUser(userId, ticketId);
  }

  async function closeSupportTicketByUser(userId, ticketId, payload = {}) {
    await ensureSupportTicketSchema();
    const ticket = await getSupportTicketForUser(userId, ticketId);
    if (!ticket)
      throw new SupportTicketValidationError('工单不存在或无权访问。', 'SUPPORT_TICKET_NOT_FOUND');
    const rating = Number(payload.rating || payload.satisfactionRating || 0);
    const normalizedRating = Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null;
    const comment = normalizeNullableString(payload.comment || payload.satisfactionComment, 500);
    await require('../../lib/db').query(
      `UPDATE support_tickets
          SET status = 'closed', unread_for_user = 0, satisfaction_rating = ?, satisfaction_comment = ?,
              closed_at = ${nowSql()}, updated_at = ${nowSql()}
        WHERE id = ? AND user_id = ?`,
      [normalizedRating, comment, Number(ticketId), Number(userId)]
    );
    return getSupportTicketForUser(userId, ticketId);
  }

  return { createSupportTicket, addUserSupportTicketMessage, closeSupportTicketByUser };
}

module.exports = { createSupportTicketUserActions };
