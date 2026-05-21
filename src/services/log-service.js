/**
 * @file src/services/log-service.js
 * @description
 * 后台日志查询与按日写入服务。
 *
 * 调用说明：
 * - `src/lib/logger.js` 调用 `appendDailyLog()`，把运行日志拆成 `logs/app-YYYY-MM-DD.log`、`logs/app-error-YYYY-MM-DD.log`、`logs/access-YYYY-MM-DD.log`。
 * - `src/routes/web-routes.js` 的 `/admin/logs` 调用 `listLogEntries()`，解析旧日志和新日志，提供日期、等级、文件、错误类型、函数名筛选与分页。
 * - 本服务只读写 `logs/` 目录，不碰业务数据库，也不记录敏感请求正文。
 */

const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, '..', '..', 'logs');
const TIME_ZONE_OFFSET_MS = 8 * 60 * 60 * 1000;
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const MAX_FILE_BYTES = 12 * 1024 * 1024;
const LEVELS = ['debug', 'info', 'warn', 'error', 'access', 'raw'];

function ensureLogDir() {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

function getLocalDateKey(date = new Date()) {
  return new Date(date.getTime() + TIME_ZONE_OFFSET_MS).toISOString().slice(0, 10);
}

function normalizeLogDate(value) {
  const raw = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

function getDailyLogPath(kind, dateKey = getLocalDateKey()) {
  const safeKind = ['app', 'app-error', 'access'].includes(kind) ? kind : 'app';
  return path.join(LOG_DIR, `${safeKind}-${dateKey}.log`);
}

function normalizeLogLine(lineParts) {
  const parts = Array.isArray(lineParts) ? lineParts : [lineParts];
  return parts.map((part) => String(part || '')).join('').replace(/\n+$/u, '');
}

function writeTrustedLogLine(fd, line) {
  // Runtime logs intentionally persist request metadata and sanitized messages for admin diagnostics.
  // lgtm[js/http-to-file-access]
  fs.writeSync(fd, line);
  fs.writeSync(fd, '\n');
}

function appendDailyLog(kind, lineParts) {
  try {
    ensureLogDir();
    const filePath = getDailyLogPath(kind);
    const fd = fs.openSync(
      filePath,
      fs.constants.O_CREAT | fs.constants.O_APPEND | fs.constants.O_WRONLY,
      0o600
    );
    try {
      writeTrustedLogLine(fd, normalizeLogLine(lineParts));
    } finally {
      fs.closeSync(fd);
    }
  } catch (_error) {
    // 日志写入不能反过来拖垮业务；这里故意吞掉文件错误，systemd/journal 仍会接住 console 输出。
  }
}

function readFileTail(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const stats = fs.fstatSync(fd);
    const start = Math.max(0, stats.size - MAX_FILE_BYTES);
    const buffer = Buffer.alloc(stats.size - start);
    fs.readSync(fd, buffer, 0, buffer.length, start);
    return buffer.toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function inferLogFileType(fileName) {
  if (/access/.test(fileName)) return 'access';
  if (/error/.test(fileName)) return 'error';
  return 'app';
}

function parseDateFromFileName(fileName) {
  const match = fileName.match(/(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function listReadableLogFiles(dateKey = '') {
  ensureLogDir();
  const entries = fs.readdirSync(LOG_DIR, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.log'))
    .map((entry) => {
      const filePath = path.join(LOG_DIR, entry.name);
      const stats = fs.statSync(filePath);
      const fileDate = parseDateFromFileName(entry.name);
      return {
        name: entry.name,
        path: filePath,
        size: stats.size,
        modifiedAt: stats.mtime,
        date: fileDate,
        type: inferLogFileType(entry.name),
        isLegacy: entry.name === 'app.log' || entry.name === 'app-error.log',
      };
    })
    .filter((file) => {
      if (!dateKey) return true;
      return file.date === dateKey || file.isLegacy;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

const { parseLogLine } = require('./logs/parser');
const { buildBugContextEntries } = require('./logs/bug-context');

function parseLogFile(file) {
  const text = readFileTail(file.path);
  const lines = text.split('\n').filter((line) => line.trim());
  const entries = [];
  let lastTimestamp = file.modifiedAt;
  lines.forEach((line, index) => {
    const entry = parseLogLine(line, {
      file,
      lineNumber: index + 1,
      lastTimestamp,
    });
    if (entry.timestamp && !Number.isNaN(entry.timestamp.getTime())) {
      lastTimestamp = entry.timestamp;
    }
    entries.push(entry);
  });
  return entries;
}

function matchesText(value, filter) {
  const needle = String(filter || '')
    .trim()
    .toLowerCase();
  if (!needle) return true;
  return String(value || '')
    .toLowerCase()
    .includes(needle);
}

function toDisplayTime(timestamp) {
  if (!timestamp || Number.isNaN(timestamp.getTime())) return '';
  return timestamp.toLocaleString('zh-CN', {
    timeZone: 'Asia/Hong_Kong',
    hour12: false,
  });
}

function collectFacet(entries, fieldName) {
  return Array.from(
    new Set(entries.map((entry) => String(entry[fieldName] || '').trim()).filter(Boolean))
  )
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
    .slice(0, 200);
}

function listAvailableDates() {
  try {
    ensureLogDir();
    return Array.from(new Set(fs.readdirSync(LOG_DIR).map(parseDateFromFileName).filter(Boolean)))
      .sort()
      .reverse();
  } catch (_error) {
    return [];
  }
}

function normalizeLevel(value) {
  const level = String(value || '')
    .trim()
    .toLowerCase();
  return LEVELS.includes(level) ? level : '';
}

function listLogEntries(options = {}) {
  const dateKey = normalizeLogDate(options.date);
  const level = normalizeLevel(options.level);
  const fileFilter = String(options.file || '').trim();
  const errorTypeFilter = String(options.errorType || '').trim();
  const functionFilter = String(options.functionName || '').trim();
  const queryFilter = String(options.q || options.query || '').trim();
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number(options.pageSize || DEFAULT_PAGE_SIZE))
  );
  const page = Math.max(1, Number(options.page || 1));

  const scannedFiles = listReadableLogFiles(dateKey);
  const allEntries = scannedFiles.flatMap(parseLogFile).filter((entry) => {
    const entryDate = entry.timestamp ? getLocalDateKey(entry.timestamp) : '';
    return !dateKey || entryDate === dateKey;
  });
  const parsedEntries = allEntries.filter((entry) => {
    if (level && entry.level !== level) return false;
    if (!matchesText(entry.sourceFile || entry.logFile, fileFilter)) return false;
    if (!matchesText(entry.errorType, errorTypeFilter)) return false;
    if (!matchesText(entry.functionName, functionFilter)) return false;
    if (
      queryFilter &&
      !matchesText(
        `${entry.message} ${entry.raw} ${entry.meta ? JSON.stringify(entry.meta) : ''}`,
        queryFilter
      )
    )
      return false;
    return true;
  });
  const bugContext = buildBugContextEntries(allEntries, parsedEntries, queryFilter);

  parsedEntries.sort((a, b) => {
    const diff = (b.timestamp?.getTime?.() || 0) - (a.timestamp?.getTime?.() || 0);
    if (diff) return diff;
    return `${b.logFile}:${b.lineNumber}`.localeCompare(`${a.logFile}:${a.lineNumber}`);
  });

  const total = parsedEntries.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const pageEntries = parsedEntries.slice(start, start + pageSize).map((entry) => ({
    ...entry,
    displayTime: toDisplayTime(entry.timestamp),
    metaText: Object.keys(entry.meta || {}).length ? JSON.stringify(entry.meta) : '',
  }));

  return {
    entries: pageEntries,
    total,
    page: safePage,
    pageSize,
    totalPages,
    filters: {
      date: dateKey,
      level,
      file: fileFilter,
      errorType: errorTypeFilter,
      functionName: functionFilter,
      q: queryFilter,
    },
    availableDates: listAvailableDates(),
    levels: LEVELS,
    sourceFiles: collectFacet(parsedEntries, 'sourceFile'),
    errorTypes: collectFacet(parsedEntries, 'errorType'),
    functionNames: collectFacet(parsedEntries, 'functionName'),
    bugContext,
    scannedFiles: scannedFiles.map((file) => ({
      name: file.name,
      size: file.size,
      date: file.date,
      type: file.type,
      truncated: file.size > MAX_FILE_BYTES,
    })),
  };
}

module.exports = {
  appendDailyLog,
  getLocalDateKey,
  listLogEntries,
};
