'use strict';

const MONTH_INDEX = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};


function parseApacheDate(raw) {
  const match = String(raw || '').match(/^(\d{1,2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/);
  if (!match) return null;
  const [, day, monthName, year, hour, minute, second, sign, offsetHour, offsetMinute] = match;
  if (!Object.prototype.hasOwnProperty.call(MONTH_INDEX, monthName)) return null;
  const utc = Date.UTC(Number(year), MONTH_INDEX[monthName], Number(day), Number(hour), Number(minute), Number(second));
  const offsetMs = (Number(offsetHour) * 60 + Number(offsetMinute)) * 60 * 1000;
  return new Date(sign === '+' ? utc - offsetMs : utc + offsetMs);
}

function parseJsonMeta(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    return {};
  }
}

function compactProjectPath(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const srcIndex = raw.lastIndexOf('/src/');
  if (srcIndex >= 0) return raw.slice(srcIndex + 1);
  const publicIndex = raw.lastIndexOf('/public/');
  if (publicIndex >= 0) return raw.slice(publicIndex + 1);
  const scriptIndex = raw.lastIndexOf('/scripts/');
  if (scriptIndex >= 0) return raw.slice(scriptIndex + 1);
  return raw.replace(/^file:\/\//, '');
}

function parseStackFrame(text = '') {
  const raw = String(text || '');
  const stackMatch = raw.match(/\bat\s+([^\n(]+?)\s+\(([^\n)]+?):(\d+):(\d+)\)/)
    || raw.match(/\bat\s+([^\n ]+)\s+([^\n]+?):(\d+):(\d+)/);
  if (stackMatch) {
    return {
      functionName: stackMatch[1].trim(),
      sourceFile: compactProjectPath(stackMatch[2]),
      line: Number(stackMatch[3]),
      column: Number(stackMatch[4]),
    };
  }

  const fileOnlyMatch = raw.match(/((?:\/|[A-Za-z]:\\)[^\n:]+?\.(?:js|ejs|css|json)):(\d+)(?::(\d+))?/);
  if (fileOnlyMatch) {
    return {
      functionName: '',
      sourceFile: compactProjectPath(fileOnlyMatch[1]),
      line: Number(fileOnlyMatch[2]),
      column: fileOnlyMatch[3] ? Number(fileOnlyMatch[3]) : null,
    };
  }

  return { functionName: '', sourceFile: '', line: null, column: null };
}

function inferErrorType({ message = '', raw = '', meta = {} }) {
  const candidates = [
    meta.errorType,
    meta.name,
    meta.code,
    meta.error,
    message,
    raw,
  ].map((item) => String(item || ''));

  for (const candidate of candidates) {
    const match = candidate.match(/\b([A-Z][A-Za-z]+Error)\b/);
    if (match) return match[1];
  }
  if (/rate limited|429/i.test(candidates.join(' '))) return 'RateLimit';
  if (/timeout|504/i.test(candidates.join(' '))) return 'Timeout';
  return '';
}

function inferFunctionName(message = '', frame = {}, meta = {}) {
  if (frame.functionName) return frame.functionName;
  if (meta.functionName) return String(meta.functionName);
  const bracketMatch = String(message || '').match(/^\[([^\]]+)\]/);
  return bracketMatch ? bracketMatch[1] : '';
}

function buildEntryFields(entry) {
  const metaStack = typeof entry.meta.stack === 'string' ? entry.meta.stack : '';
  const frame = parseStackFrame(metaStack || entry.raw);
  const sourceFile = compactProjectPath(entry.meta.file || entry.meta.sourceFile || entry.meta.view || frame.sourceFile || '');
  return {
    ...entry,
    errorType: inferErrorType(entry),
    sourceFile,
    functionName: inferFunctionName(entry.message, frame, entry.meta),
    line: frame.line,
    column: frame.column,
  };
}

function parseLogLine(rawLine, context) {
  const raw = String(rawLine || '').replace(/\r$/u, '');
  const structuredMatch = raw.match(/^\[([^\]]+)\]\s+\[([A-Z]+)\]\s+(.+)$/);
  if (structuredMatch) {
    const [, timeText, levelText, rest] = structuredMatch;
    const metaMatch = rest.match(/^(.*?)(?:\s+(\{.*\}))?$/);
    const message = metaMatch ? metaMatch[1] : rest;
    const meta = metaMatch && metaMatch[2] ? parseJsonMeta(metaMatch[2]) : {};
    const timestamp = new Date(timeText);
    return buildEntryFields({
      timestamp: Number.isNaN(timestamp.getTime()) ? context.lastTimestamp : timestamp,
      level: levelText.toLowerCase(),
      message,
      meta,
      raw,
      logFile: context.file.name,
      logFileType: context.file.type,
      lineNumber: context.lineNumber,
    });
  }

  const accessMatch = raw.match(/^(\S+)\s+\S+\s+\S+\s+\[([^\]]+)\]\s+"([^"]*)"\s+(\d{3})\s+(\S+)\s+"([^"]*)"\s+"([^"]*)"/);
  if (accessMatch) {
    const [, ip, timeText, requestLine, status, bytes, referer, userAgent] = accessMatch;
    const timestamp = parseApacheDate(timeText) || context.lastTimestamp;
    return buildEntryFields({
      timestamp,
      level: 'access',
      message: `${requestLine} → ${status}`,
      meta: { ip, status: Number(status), bytes, referer, userAgent },
      raw,
      logFile: context.file.name,
      logFileType: context.file.type,
      lineNumber: context.lineNumber,
    });
  }

  const fallbackLevel = context.file.type === 'error' || /\b(?:SyntaxError|TypeError|ReferenceError|RangeError|Error):/u.test(raw)
    ? 'error'
    : 'raw';
  return buildEntryFields({
    timestamp: context.lastTimestamp,
    level: fallbackLevel,
    message: raw.slice(0, 240),
    meta: {},
    raw,
    logFile: context.file.name,
    logFileType: context.file.type,
    lineNumber: context.lineNumber,
  });
}


module.exports = { parseLogLine };
