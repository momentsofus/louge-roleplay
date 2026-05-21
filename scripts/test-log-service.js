/**
 * @file scripts/test-log-service.js
 * @description 日志解析服务冒烟测试。调用说明：`npm run logs:test`，用于确认后台日志分页/筛选基础逻辑可用。
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { appendDailyLog, getLocalDateKey, listLogEntries } = require('../src/services/log-service');

function removeSyntheticLogLine(bugId) {
  const logPath = path.join(process.cwd(), 'logs', `app-error-${getLocalDateKey()}.log`);
  let rawLog = '';
  try {
    rawLog = fs.readFileSync(logPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  const lines = rawLog
    .split('\n')
    .filter((line) => line && !line.includes(bugId));
  fs.writeFileSync(logPath, `${lines.join('\n')}${lines.length ? '\n' : ''}`, 'utf8');
}

const result = listLogEntries({ page: 1, pageSize: 5 });
assert.ok(Array.isArray(result.entries), 'entries should be array');
assert.ok(result.page >= 1, 'page should be positive');
assert.ok(result.totalPages >= 1, 'totalPages should be positive');
assert.ok(result.entries.length <= 5, 'pageSize should be respected');
assert.ok(
  Array.isArray(result.levels) && result.levels.includes('error'),
  'levels should include error'
);

const errorResult = listLogEntries({ level: 'error', page: 1, pageSize: 5 });
assert.ok(
  errorResult.entries.every((entry) => entry.level === 'error'),
  'level filter should only return errors'
);

const syntheticBugId = `BUG-${getLocalDateKey().replace(/-/g, '')}-TESTLOG`;
appendDailyLog(
  'app-error',
  `[${new Date().toISOString()}] [ERROR] Chat stream request failed ${JSON.stringify({
    requestId: 'req-test-log-service',
    bugId: syntheticBugId,
    path: '/chat/1/message/stream',
    error: 'Synthetic test error',
  })}`
);
const bugLookupResult = listLogEntries({
  date: getLocalDateKey(),
  level: 'error',
  q: syntheticBugId,
  page: 1,
  pageSize: 20,
});
assert.ok(bugLookupResult.total >= 1, 'BUG ID should find at least one error entry');
assert.ok(
  bugLookupResult.entries.some(
    (entry) =>
      entry.level === 'error' &&
      entry.logFile.startsWith('app-error-') &&
      entry.meta?.bugId === syntheticBugId
  ),
  'BUG ID should locate the matching app-error entry'
);
removeSyntheticLogLine(syntheticBugId);

console.log('Log service test passed.');
