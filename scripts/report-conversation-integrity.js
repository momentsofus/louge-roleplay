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
