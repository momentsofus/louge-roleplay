# Chat Leaf Integrity Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent 楼阁 chat pages/history APIs from rendering empty when `current_message_id` or requested `leaf` points to a deleted/broken message, and add diagnostics for existing broken message chains.

**Architecture:** Add a small conversation leaf integrity helper in the conversation service layer, then use it from page rendering, history API, and delete fallback paths. Keep historical parent/child data unchanged by default; the first release only makes runtime behavior safe and adds read-only diagnostics so branch semantics are not silently rewritten.

**Tech Stack:** Node.js 24, Express 5, EJS, MySQL via `src/lib/db.js`, Redis cache invalidation via existing conversation cache utilities, script-style regression tests under `scripts/`.

---

## Current Findings To Preserve

- After migrating back to the integrated frontend/backend version, conversation `623` no longer reproduces the blank page because `current_message_id = 7506` and the path for leaf `7506` has 462 messages.
- The root bug still exists in code: page/history code trusts `conversation.current_message_id`; delete fallback can set `current_message_id` to a deleted parent/leaf.
- Existing data still has active children under deleted parents in conversations `147`, `623`, `305`, `24`, and `333`. Do not auto-reparent these in this implementation.
- Do not inspect or log concrete conversation message content during diagnostics. Use only ids, counts, sequence numbers, timestamps, and deleted flags.

## File Structure

- Modify: `src/services/conversation/message-repository.js`
  - Add helpers for retrieving active messages and validating/resetting `current_message_id`.
- Modify: `src/services/conversation/delete-service.js`
  - Ensure deletion fallback never points to a deleted/missing message.
- Modify: `src/services/conversation-service.js`
  - Export the new integrity helpers.
- Modify: `src/server-helpers/chat-view.js`
  - Resolve safe leaf before building chat page view and prompt context.
- Modify: `src/routes/web/chat/page-routes.js`
  - Resolve safe leaf before `/messages/history` builds HTML.
- Create: `src/services/conversation/integrity-report.js`
  - Read-only diagnostics for broken current leaves and active-child/deleted-parent edges.
- Create: `scripts/report-conversation-integrity.js`
  - CLI report for production diagnostics with no message content output.
- Modify: `scripts/test-conversation-service.js`
  - Add regression coverage for deleted current leaf, deleted requested leaf, and delete fallback safety.
- Modify: `package.json`
  - Add `conversation-integrity:report` script.

---

### Task 1: Add Active Leaf Lookup Helpers

**Files:**
- Modify: `src/services/conversation/message-repository.js`
- Modify: `src/services/conversation-service.js`
- Test: `scripts/test-conversation-service.js`

- [ ] **Step 1: Add repository helpers**

In `src/services/conversation/message-repository.js`, after `getLatestMessage()` add:

```js
async function getMessageByIdIncludingDeleted(conversationId, messageId) {
  const rows = await fetchMessagesFromDatabase(conversationId, {
    includeDeleted: true,
    extraWhere: ' AND id = ?',
    extraParams: [messageId],
  });
  return rows[0] || null;
}

async function getLatestActiveMessage(conversationId) {
  return getLatestMessage(conversationId);
}

async function getLatestActiveLeafMessage(conversationId) {
  const rows = await query(
    `SELECT m.id,
            m.conversation_id,
            m.sender_type,
            m.content,
            m.sequence_no,
            m.status,
            m.created_at,
            m.parent_message_id,
            m.branch_from_message_id,
            m.edited_from_message_id,
            m.prompt_kind,
            m.metadata_json,
            m.deleted_at
       FROM messages m
       WHERE m.conversation_id = ?
         AND m.deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1
             FROM messages child
            WHERE child.conversation_id = m.conversation_id
              AND child.parent_message_id = m.id
              AND child.deleted_at IS NULL
         )
       ORDER BY m.sequence_no DESC, m.id DESC
       LIMIT 1`,
    [conversationId]
  );
  return rows[0] || null;
}

async function isActiveMessage(conversationId, messageId) {
  if (!messageId) return false;
  const rows = await query(
    'SELECT id FROM messages WHERE conversation_id = ? AND id = ? AND deleted_at IS NULL LIMIT 1',
    [conversationId, messageId]
  );
  return Boolean(rows[0]?.id);
}
```

- [ ] **Step 2: Export repository helpers**

In the `module.exports` object in `src/services/conversation/message-repository.js`, add:

```js
  getMessageByIdIncludingDeleted,
  getLatestActiveMessage,
  getLatestActiveLeafMessage,
  isActiveMessage,
```

- [ ] **Step 3: Export through conversation service**

In `src/services/conversation-service.js`, add the new imports from `message-repository` alongside existing message repository imports:

```js
  getMessageByIdIncludingDeleted,
  getLatestActiveMessage,
  getLatestActiveLeafMessage,
  isActiveMessage,
```

Then add them to the final `module.exports` object:

```js
  getMessageByIdIncludingDeleted,
  getLatestActiveMessage,
  getLatestActiveLeafMessage,
  isActiveMessage,
```

- [ ] **Step 4: Run existing conversation regression**

Run:

```bash
npm run conversation-service:test
```

Expected: PASS with `Conversation service regression test passed.`

- [ ] **Step 5: Commit**

```bash
git add src/services/conversation/message-repository.js src/services/conversation-service.js
git commit -m "fix: add active chat leaf lookup helpers"
```

---

### Task 2: Add Safe Leaf Resolution

**Files:**
- Modify: `src/services/conversation/message-repository.js`
- Modify: `src/services/conversation-service.js`
- Test: `scripts/test-conversation-service.js`

- [ ] **Step 1: Add safe leaf resolver**

In `src/services/conversation/message-repository.js`, after `isActiveMessage()` add:

```js
async function resolveSafeConversationLeafId(conversationId, candidateMessageId = null) {
  const normalizedConversationId = Number(conversationId || 0);
  const normalizedCandidateId = Number(candidateMessageId || 0) || null;
  if (!normalizedConversationId) return null;

  if (normalizedCandidateId && (await isActiveMessage(normalizedConversationId, normalizedCandidateId))) {
    return normalizedCandidateId;
  }

  const latestLeaf = await getLatestActiveLeafMessage(normalizedConversationId);
  if (latestLeaf?.id) return Number(latestLeaf.id);

  const latestActive = await getLatestActiveMessage(normalizedConversationId);
  return latestActive?.id ? Number(latestActive.id) : null;
}

async function repairConversationCurrentMessageIfInvalid(conversationId) {
  const normalizedConversationId = Number(conversationId || 0);
  if (!normalizedConversationId) return null;

  const rows = await query(
    `SELECT c.current_message_id,
            m.id AS message_id,
            m.deleted_at AS message_deleted_at
       FROM conversations c
       LEFT JOIN messages m
         ON m.id = c.current_message_id
        AND m.conversation_id = c.id
      WHERE c.id = ?
      LIMIT 1`,
    [normalizedConversationId]
  );
  const row = rows[0];
  if (!row) return null;

  const currentId = Number(row.current_message_id || 0) || null;
  const currentIsValid =
    !currentId || (row.message_id && row.message_deleted_at === null);
  if (currentIsValid) return currentId;

  const safeLeafId = await resolveSafeConversationLeafId(normalizedConversationId, null);
  await setConversationCurrentMessage(normalizedConversationId, safeLeafId);
  await invalidateConversationCache(normalizedConversationId);
  return safeLeafId;
}
```

- [ ] **Step 2: Export safe leaf helpers**

In `src/services/conversation/message-repository.js`, add to `module.exports`:

```js
  resolveSafeConversationLeafId,
  repairConversationCurrentMessageIfInvalid,
```

In `src/services/conversation-service.js`, import and export:

```js
  resolveSafeConversationLeafId,
  repairConversationCurrentMessageIfInvalid,
```

- [ ] **Step 3: Add failing test for deleted current leaf**

In `scripts/test-conversation-service.js`, add `resolveSafeConversationLeafId` and `repairConversationCurrentMessageIfInvalid` to the imported service list:

```js
  resolveSafeConversationLeafId,
  repairConversationCurrentMessageIfInvalid,
```

After the existing delete fallback assertions, add:

```js
    const invalidCurrentConversationId = await createConversation(userId, characterId, {
      title: 'invalid current leaf conversation',
      selectedModelMode: 'standard',
    });
    conversationIds.push(invalidCurrentConversationId);
    const invalidRootId = await addMessage({
      conversationId: invalidCurrentConversationId,
      senderType: 'user',
      content: 'invalid current root',
      promptKind: 'normal',
    });
    const invalidReplyId = await addMessage({
      conversationId: invalidCurrentConversationId,
      senderType: 'character',
      content: 'invalid current reply',
      parentMessageId: invalidRootId,
      promptKind: 'normal',
    });
    const validSiblingId = await addMessage({
      conversationId: invalidCurrentConversationId,
      senderType: 'character',
      content: 'valid sibling reply',
      parentMessageId: invalidRootId,
      branchFromMessageId: invalidReplyId,
      promptKind: 'regenerate',
    });
    await query('UPDATE messages SET deleted_at = NOW() WHERE id = ?', [invalidReplyId]);
    await query('UPDATE conversations SET current_message_id = ? WHERE id = ?', [
      invalidReplyId,
      invalidCurrentConversationId,
    ]);

    assert.equal(
      await resolveSafeConversationLeafId(invalidCurrentConversationId, invalidReplyId),
      validSiblingId,
      'safe leaf resolver should replace deleted candidate with latest active leaf'
    );
    assert.equal(
      await repairConversationCurrentMessageIfInvalid(invalidCurrentConversationId),
      validSiblingId,
      'repair should move deleted current leaf to active leaf'
    );
    const repairedConversation = await getConversationById(invalidCurrentConversationId, userId);
    assert.equal(
      Number(repairedConversation.current_message_id),
      Number(validSiblingId),
      'conversation current leaf should be persisted after repair'
    );
```

- [ ] **Step 4: Run test to verify current implementation fails before implementation is complete**

Run before Step 1 if using strict TDD, or run now if Step 1 was already added:

```bash
npm run conversation-service:test
```

Expected after Step 1/2/3: PASS. Expected before Step 1/2: FAIL with missing function/import.

- [ ] **Step 5: Commit**

```bash
git add src/services/conversation/message-repository.js src/services/conversation-service.js scripts/test-conversation-service.js
git commit -m "fix: resolve safe active chat leaf"
```

---

### Task 3: Use Safe Leaf In Chat Page Rendering

**Files:**
- Modify: `src/server-helpers/chat-view.js`
- Test: `scripts/test-conversation-service.js`

- [ ] **Step 1: Import safe leaf helper**

In `src/server-helpers/chat-view.js`, add `resolveSafeConversationLeafId` to the destructuring import from `../services/conversation-service`:

```js
  resolveSafeConversationLeafId,
```

- [ ] **Step 2: Make prompt context use safe fallback**

Replace this block in `buildChatRequestContext()`:

```js
  let fallbackLeafId = conversation.current_message_id || options.fallbackLeafId || null;
  if (!fallbackLeafId && !isFirstTurn) {
    const latestMessage = await getLatestMessage(conversation.id);
    fallbackLeafId = latestMessage?.id || null;
  }
```

with:

```js
  let fallbackLeafId = conversation.current_message_id || options.fallbackLeafId || null;
  if (!isFirstTurn) {
    fallbackLeafId = await resolveSafeConversationLeafId(conversation.id, fallbackLeafId);
    if (!fallbackLeafId) {
      const latestMessage = await getLatestMessage(conversation.id);
      fallbackLeafId = latestMessage?.id || null;
    }
  }
```

- [ ] **Step 3: Make renderChatPage use safe active leaf**

Replace this block in `renderChatPage()`:

```js
  const latestMessage = conversation.current_message_id
    ? null
    : await getLatestMessage(conversation.id);
  const fallbackLeafId = conversation.current_message_id || latestMessage?.id || null;
  const requestedLeafId = Number(options.leafId || req.query.leaf || fallbackLeafId || 0) || null;
  const activeLeafId = requestedLeafId || fallbackLeafId || null;
```

with:

```js
  const rawFallbackLeafId = conversation.current_message_id || null;
  const safeFallbackLeafId = await resolveSafeConversationLeafId(
    conversation.id,
    rawFallbackLeafId
  );
  const requestedLeafId = Number(options.leafId || req.query.leaf || safeFallbackLeafId || 0) || null;
  const activeLeafId = requestedLeafId
    ? await resolveSafeConversationLeafId(conversation.id, requestedLeafId)
    : safeFallbackLeafId;
```

- [ ] **Step 4: Persist repaired current leaf when rendering default page**

After the `activeLeafId` declaration in `renderChatPage()`, add:

```js
  const shouldRepairCurrentLeaf =
    activeLeafId &&
    !options.leafId &&
    !req.query.leaf &&
    Number(conversation.current_message_id || 0) !== Number(activeLeafId);
  if (shouldRepairCurrentLeaf) {
    await setConversationCurrentMessage(conversation.id, activeLeafId);
    conversation.current_message_id = activeLeafId;
  }
```

- [ ] **Step 5: Add render regression test**

In `scripts/test-conversation-service.js`, after the repair test from Task 2, add:

```js
    await query('UPDATE conversations SET current_message_id = ? WHERE id = ?', [
      invalidReplyId,
      invalidCurrentConversationId,
    ]);
    const invalidRenderConversation = await getConversationById(invalidCurrentConversationId, userId);
    const invalidRenderPayload = await new Promise((resolve, reject) => {
      const req = {
        query: {},
        session: {
          user: {
            id: userId,
            username: 'conversation-service-test',
            chat_visible_message_count: 8,
          },
        },
        t: (key) => key,
      };
      const res = { locals: {} };
      renderChatPage(req, res, invalidRenderConversation, {
        getChatModelSelector: async () => ({ options: [] }),
        renderPage: (_res, view, params) => resolve({ view, params }),
      }).catch(reject);
    });
    assert.equal(
      invalidRenderPayload.params.view.pathMessages.length,
      2,
      'renderChatPage should recover from deleted current leaf and render active path'
    );
    assert.equal(
      Number(invalidRenderPayload.params.view.activeLeafId),
      Number(validSiblingId),
      'renderChatPage should use active sibling leaf instead of deleted current leaf'
    );
```

- [ ] **Step 6: Run regression test**

Run:

```bash
npm run conversation-service:test
```

Expected: PASS with `Conversation service regression test passed.`

- [ ] **Step 7: Commit**

```bash
git add src/server-helpers/chat-view.js scripts/test-conversation-service.js
git commit -m "fix: render chat pages with safe active leaf"
```

---

### Task 4: Use Safe Leaf In History API

**Files:**
- Modify: `src/routes/web/chat/page-routes.js`
- Test: `scripts/test-conversation-service.js`

- [ ] **Step 1: Add dependency to chat page routes context**

In `src/routes/web/chat/page-routes.js`, add `resolveSafeConversationLeafId` to the `ctx` destructuring:

```js
    resolveSafeConversationLeafId,
```

In `src/backend/routes/web-routes.js`, add `resolveSafeConversationLeafId` to the object passed to chat route registration, next to `buildConversationPathView`.

If `src/routes/web-routes.js` is the active route aggregator in this integrated version, make the same addition there as well.

- [ ] **Step 2: Resolve safe leaf before history path build**

Replace this block in `src/routes/web/chat/page-routes.js`:

```js
      const latestMessage = conversation.current_message_id
        ? null
        : await getLatestMessage(conversationId);
      const fallbackLeafId = conversation.current_message_id || latestMessage?.id || null;
      const leafId =
        parseIntegerField(req.query.leaf || fallbackLeafId || '', {
          fieldLabel: '当前消息 ID',
          min: 1,
          allowEmpty: true,
        }) || fallbackLeafId;
      const view = await buildConversationPathView(conversationId, leafId);
```

with:

```js
      const requestedLeafId = parseIntegerField(req.query.leaf || '', {
        fieldLabel: '当前消息 ID',
        min: 1,
        allowEmpty: true,
      });
      const fallbackLeafId = await resolveSafeConversationLeafId(
        conversationId,
        conversation.current_message_id || null
      );
      const leafId = requestedLeafId
        ? await resolveSafeConversationLeafId(conversationId, requestedLeafId)
        : fallbackLeafId;
      const view = await buildConversationPathView(conversationId, leafId);
```

- [ ] **Step 3: Return safe metadata when path is empty**

After `const view = await buildConversationPathView(conversationId, leafId);`, add:

```js
      if (!view.pathMessages.length) {
        return res.json({
          ok: true,
          html: '',
          count: 0,
          hasMore: false,
          nextBeforeId: beforeId || null,
          leafId: leafId || null,
        });
      }
```

This keeps API behavior stable while making the resolved `leafId` visible for diagnostics.

- [ ] **Step 4: Ensure route context exports helper**

In `src/backend/routes/web-routes.js` and `src/routes/web-routes.js`, verify the route context includes:

```js
    resolveSafeConversationLeafId,
```

near the existing conversation service functions.

- [ ] **Step 5: Run route smoke and conversation test**

Run:

```bash
npm run conversation-service:test
npm run smoke:test
```

Expected:

- `conversation-service:test` passes.
- `smoke:test` passes existing public/private route expectations.

- [ ] **Step 6: Commit**

```bash
git add src/routes/web/chat/page-routes.js src/backend/routes/web-routes.js src/routes/web-routes.js scripts/test-conversation-service.js
git commit -m "fix: resolve safe leaf for chat history api"
```

---

### Task 5: Harden Delete Fallback

**Files:**
- Modify: `src/services/conversation/delete-service.js`
- Test: `scripts/test-conversation-service.js`

- [ ] **Step 1: Pass safe helper into delete service**

In `src/services/conversation/delete-service.js`, change the factory signature from:

```js
function createConversationDeleteService({ getConversationById }) {
```

to:

```js
function createConversationDeleteService({ getConversationById, resolveSafeConversationLeafId }) {
```

In `src/services/conversation-service.js`, where `createConversationDeleteService(...)` is called, pass:

```js
  resolveSafeConversationLeafId,
```

- [ ] **Step 2: Ensure fallback is active**

In `deleteMessageSafely()`, replace:

```js
    const fallbackMessageId = siblingFallbackMessageId
      ? await resolveConversationLeafId(conversationId, siblingFallbackMessageId)
      : targetMessage.parent_message_id
        ? Number(targetMessage.parent_message_id)
        : null;
```

with:

```js
    const rawFallbackMessageId = siblingFallbackMessageId
      ? await resolveConversationLeafId(conversationId, siblingFallbackMessageId)
      : targetMessage.parent_message_id
        ? Number(targetMessage.parent_message_id)
        : null;
    const fallbackMessageId = await resolveSafeConversationLeafId(
      conversationId,
      rawFallbackMessageId
    );
```

- [ ] **Step 3: Repair current leaf after every delete**

Replace:

```js
    if (Number(conversation.current_message_id || 0) === Number(messageId)) {
      await setConversationCurrentMessage(conversationId, fallbackMessageId);
    }
```

with:

```js
    const currentLeafWasDeleted = Number(conversation.current_message_id || 0) === Number(messageId);
    if (currentLeafWasDeleted) {
      await setConversationCurrentMessage(conversationId, fallbackMessageId);
    } else if (conversation.current_message_id) {
      const safeCurrentLeafId = await resolveSafeConversationLeafId(
        conversationId,
        conversation.current_message_id
      );
      if (Number(safeCurrentLeafId || 0) !== Number(conversation.current_message_id || 0)) {
        await setConversationCurrentMessage(conversationId, safeCurrentLeafId);
      }
    }
```

- [ ] **Step 4: Add regression test for fallback to deleted parent**

In `scripts/test-conversation-service.js`, after the invalid current leaf tests, add:

```js
    const deletedParentFallbackConversationId = await createConversation(userId, characterId, {
      title: 'deleted parent fallback conversation',
      selectedModelMode: 'standard',
    });
    conversationIds.push(deletedParentFallbackConversationId);
    const fallbackRootId = await addMessage({
      conversationId: deletedParentFallbackConversationId,
      senderType: 'user',
      content: 'fallback root',
      promptKind: 'normal',
    });
    const deletedParentId = await addMessage({
      conversationId: deletedParentFallbackConversationId,
      senderType: 'character',
      content: 'deleted parent',
      parentMessageId: fallbackRootId,
      promptKind: 'normal',
    });
    const doomedCurrentId = await addMessage({
      conversationId: deletedParentFallbackConversationId,
      senderType: 'user',
      content: 'doomed current',
      parentMessageId: deletedParentId,
      promptKind: 'normal',
    });
    await query('UPDATE messages SET deleted_at = NOW() WHERE id = ?', [deletedParentId]);
    await query('UPDATE conversations SET current_message_id = ? WHERE id = ?', [
      doomedCurrentId,
      deletedParentFallbackConversationId,
    ]);
    const deletedParentDeleteResult = await deleteMessageSafely(
      deletedParentFallbackConversationId,
      doomedCurrentId,
      userId
    );
    assert.equal(
      Number(deletedParentDeleteResult.fallbackMessageId),
      Number(fallbackRootId),
      'delete fallback should skip deleted parent and use active root leaf'
    );
    const deletedParentFallbackConversation = await getConversationById(
      deletedParentFallbackConversationId,
      userId
    );
    assert.equal(
      Number(deletedParentFallbackConversation.current_message_id),
      Number(fallbackRootId),
      'current leaf should not point to deleted parent after deleting current message'
    );
```

- [ ] **Step 5: Run regression test**

Run:

```bash
npm run conversation-service:test
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/services/conversation/delete-service.js src/services/conversation-service.js scripts/test-conversation-service.js
git commit -m "fix: keep chat delete fallback on active leaf"
```

---

### Task 6: Add Read-Only Integrity Report

**Files:**
- Create: `src/services/conversation/integrity-report.js`
- Create: `scripts/report-conversation-integrity.js`
- Modify: `package.json`

- [ ] **Step 1: Create report service**

Create `src/services/conversation/integrity-report.js`:

```js
'use strict';

const { query } = require('../../lib/db');

async function listCurrentLeafProblems({ limit = 100 } = {}) {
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
      LIMIT ?`,
    [Number(limit || 100)]
  );
}

async function listActiveChildDeletedParentProblems({ limit = 100 } = {}) {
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
      LIMIT ?`,
    [Number(limit || 100)]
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
```

- [ ] **Step 2: Create CLI script**

Create `scripts/report-conversation-integrity.js`:

```js
#!/usr/bin/env node
/**
 * @file scripts/report-conversation-integrity.js
 * @description Read-only report for chat leaf integrity. Does not print message content.
 */

'use strict';

const { waitReady } = require('../src/lib/db');
const {
  getConversationIntegritySummary,
} = require('../src/services/conversation/integrity-report');

async function main() {
  await waitReady();
  const summary = await getConversationIntegritySummary({ limit: 200 });
  console.log(JSON.stringify(summary, null, 2));
  if (summary.currentLeafProblemCount > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
```

- [ ] **Step 3: Add npm script**

In `package.json`, add this entry under `scripts`:

```json
    "conversation-integrity:report": "node scripts/report-conversation-integrity.js",
```

Place it near `conversation-service:test`.

- [ ] **Step 4: Run report**

Run:

```bash
npm run conversation-integrity:report
```

Expected on current production data:

- `currentLeafProblemCount` is `0`.
- `activeChildDeletedParentProblems` includes existing historical conversations such as `623` unless data has changed.
- Command exits `0` if only historical active-child/deleted-parent problems remain.

- [ ] **Step 5: Commit**

```bash
git add src/services/conversation/integrity-report.js scripts/report-conversation-integrity.js package.json
git commit -m "chore: add chat integrity diagnostics"
```

---

### Task 7: Verification And Deployment

**Files:**
- No source changes unless verification reveals failures.

- [ ] **Step 1: Run targeted regression**

```bash
npm run conversation-service:test
```

Expected: PASS with `Conversation service regression test passed.`

- [ ] **Step 2: Run build**

```bash
npm run build
```

Expected: CSS and JS bundles rebuild without errors.

- [ ] **Step 3: Run i18n check**

```bash
npm run i18n:check
```

Expected: no missing i18n keys.

- [ ] **Step 4: Run smoke test**

```bash
npm run smoke:test
```

Expected: public pages 200, protected routes redirect as expected, `/healthz` 200.

- [ ] **Step 5: Run integrity report**

```bash
npm run conversation-integrity:report
```

Expected:

- `currentLeafProblemCount: 0`
- historical `activeChildDeletedParentProblems` may remain and should be reported, not auto-fixed.

- [ ] **Step 6: Restart service**

```bash
systemctl restart ai-roleplay-site.service
systemctl status ai-roleplay-site.service --no-pager -l
```

Expected: service is `active (running)` and points to `src/server.js`.

- [ ] **Step 7: Verify production health**

```bash
npm run health:check
```

Expected: database, redis, `/`, `/login`, `/register`, `/healthz` all OK.

- [ ] **Step 8: Verify 623 metadata without reading content**

Run:

```bash
node - <<'NODE'
require('dotenv').config({ quiet: true });
const { waitReady, query } = require('./src/lib/db');
const { buildConversationPathView } = require('./src/services/conversation-service');
(async () => {
  await waitReady();
  const [conversation] = await query(
    'SELECT id, current_message_id FROM conversations WHERE id = ?',
    [623]
  );
  const view = await buildConversationPathView(623, conversation.current_message_id);
  console.log(JSON.stringify({
    conversationId: 623,
    currentMessageId: conversation.current_message_id,
    pathCount: view.pathMessages.length,
    empty: view.pathMessages.length === 0,
  }, null, 2));
  process.exit(view.pathMessages.length > 0 ? 0 : 1);
})().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
NODE
```

Expected: `empty: false` and nonzero `pathCount`.

- [ ] **Step 9: Commit verification artifacts only if files changed**

If build outputs changed and are tracked:

```bash
git status --short
git add public/js/generated src/frontend/public/js/generated public/styles src/frontend/public/styles
git commit -m "build: refresh frontend assets"
```

If no files changed, skip this commit.

---

## Historical Data Follow-Up, Not In This Plan

Do not automatically reparent active messages whose parent is deleted. That changes branch semantics and could surface content in unexpected places.

Recommended separate plan if needed:

1. Build admin-only read-only detail page for broken chain diagnostics.
2. For each affected conversation, choose one repair strategy manually:
   - restore deleted parent;
   - reparent active child to deleted parent’s active ancestor;
   - leave data unchanged and rely on runtime fallback.
3. Add an audit table before any mutation:
   - `conversation_id`
   - `message_id`
   - old parent id
   - new parent id
   - operator id
   - timestamp
   - reason

---

## Self-Review

- Spec coverage: Covers current 623 blank page, deleted current leaf fallback, history API behavior, delete fallback hardening, and read-only diagnostics for remaining broken chains.
- Placeholder scan: No TBD/TODO/fill-later placeholders. Historical repair is explicitly out of scope and documented as a separate plan.
- Type consistency: New helper names are consistent across repository, service export, chat view, route, and tests.
- Safety: No plan step reads or prints message content except existing regression tests’ synthetic test content. Production diagnostics output ids/counts/timestamps only.
