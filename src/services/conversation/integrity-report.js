'use strict';

const { query } = require('../../lib/db');

function normalizeLimit(limit) {
  const value = Number(limit || 100);
  if (!Number.isFinite(value) || value < 1) return 100;
  return Math.min(Math.floor(value), 1000);
}

async function listCurrentLeafProblems({ limit = 100 } = {}) {
  const safeLimit = normalizeLimit(limit);
  return query(
    `SELECT c.id AS conversation_id,
            c.user_id,
            c.status,
            c.current_message_id,
            m.deleted_at AS current_deleted_at,
            (SELECT COUNT(*)
               FROM messages active
              WHERE active.conversation_id = c.id
                AND active.deleted_at IS NULL) AS active_messages,
            (SELECT MAX(id)
               FROM messages active
              WHERE active.conversation_id = c.id
                AND active.deleted_at IS NULL) AS max_active_id
       FROM conversations c
       LEFT JOIN messages m
         ON m.id = c.current_message_id
        AND m.conversation_id = c.id
      WHERE c.current_message_id IS NOT NULL
        AND (m.id IS NULL OR m.deleted_at IS NOT NULL)
      ORDER BY c.updated_at DESC
      LIMIT ${safeLimit}`
  );
}

async function listActiveChildDeletedParentProblems({ limit = 100 } = {}) {
  const safeLimit = normalizeLimit(limit);
  return query(
    `SELECT child.conversation_id,
            COUNT(*) AS count,
            MIN(child.id) AS min_child_id,
            MAX(child.id) AS max_child_id
       FROM messages child
       JOIN messages parent
         ON parent.id = child.parent_message_id
        AND parent.conversation_id = child.conversation_id
      WHERE child.deleted_at IS NULL
        AND parent.deleted_at IS NOT NULL
      GROUP BY child.conversation_id
      ORDER BY count DESC, child.conversation_id ASC
      LIMIT ${safeLimit}`
  );
}

async function getConversationIntegritySummary(options = {}) {
  const limit = Number(options.limit || 100);
  const currentLeafProblems = await listCurrentLeafProblems({ limit });
  const activeChildDeletedParentProblems = await listActiveChildDeletedParentProblems({ limit });
  return {
    currentLeafProblemCount: currentLeafProblems.length,
    activeChildDeletedParentProblemCount: activeChildDeletedParentProblems.length,
    currentLeafProblems,
    activeChildDeletedParentProblems,
  };
}

module.exports = {
  listCurrentLeafProblems,
  listActiveChildDeletedParentProblems,
  getConversationIntegritySummary,
};
