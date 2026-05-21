'use strict';

function toDisplayTime(timestamp) {
  if (!timestamp || Number.isNaN(timestamp.getTime())) return '';
  return timestamp.toLocaleString('zh-CN', {
    timeZone: 'Asia/Hong_Kong',
    hour12: false,
  });
}


function extractRequestPathFromMessage(message = '') {
  const match = String(message || '').match(/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)/i);
  return match ? match[1] : '';
}

function safeParseUrl(raw = '') {
  const value = String(raw || '').trim();
  if (!value || value === '-') return null;
  try {
    return new URL(value, 'https://aicafe.momentsofus.cn');
  } catch (_) {
    return null;
  }
}

function normalizePathForContext(raw = '') {
  const parsed = safeParseUrl(raw);
  if (!parsed) return '';
  return `${parsed.pathname}${parsed.search || ''}`;
}

function isLowSignalContextEntry(entry) {
  const requestPath = extractRequestPathFromMessage(entry.message);
  const refererPath = normalizePathForContext(entry.meta?.referer || '');
  const haystack = `${requestPath} ${refererPath}`;
  if (/\/admin\/logs(?:\?|\s|$)/.test(haystack)) return true;
  if (/\/api\/site-messages\/status(?:\?|\s|$)/.test(requestPath)) return true;
  return false;
}

function extractBugContextHints(matchedEntries, bugId) {
  const ips = new Set();
  const userIds = new Set();
  const relatedPaths = new Set();
  const timestamps = [];
  const normalizedBugId = String(bugId || '').trim();

  matchedEntries.forEach((entry) => {
    const lowSignal = isLowSignalContextEntry(entry);
    const requestPathForHint = extractRequestPathFromMessage(entry.message);
    if (!lowSignal && entry.meta?.ip) ips.add(String(entry.meta.ip));
    if (entry.meta?.userId) userIds.add(String(entry.meta.userId));
    if (entry.timestamp && !Number.isNaN(entry.timestamp.getTime())) timestamps.push(entry.timestamp.getTime());

    const candidates = [
      entry.meta?.relatedUrl,
      entry.meta?.url,
      entry.meta?.path,
      entry.meta?.endpoint,
      entry.meta?.referer,
    ];

    const referer = safeParseUrl(entry.meta?.referer || '');
    if (referer) {
      const from = referer.searchParams.get('from');
      const occurredAt = referer.searchParams.get('occurredAt');
      if (from) candidates.push(from);
      if (occurredAt) {
        const occurredTs = new Date(occurredAt).getTime();
        if (!Number.isNaN(occurredTs)) timestamps.push(occurredTs);
      }
    }

    const occurredAtMeta = entry.meta?.occurredAt;
    if (occurredAtMeta) {
      const occurredTs = new Date(occurredAtMeta).getTime();
      if (!Number.isNaN(occurredTs)) timestamps.push(occurredTs);
    }

    candidates.forEach((candidate) => {
      const pathValue = normalizePathForContext(candidate || '');
      if (!pathValue) return;
      if (/^\/(?:admin\/logs|api\/site-messages\/status|support)(?:\?|$)/.test(pathValue)) return;
      relatedPaths.add(pathValue);
      const basePath = pathValue.split('?')[0];
      if (basePath) relatedPaths.add(basePath);
    });

    const requestPath = extractRequestPathFromMessage(entry.message);
    if (requestPath && !requestPath.includes('/admin/logs') && !requestPath.includes('/support') && !requestPath.includes('/api/site-messages/status')) {
      relatedPaths.add(requestPath);
      relatedPaths.add(requestPath.split('?')[0]);
    }
  });

  return {
    bugId: normalizedBugId,
    ips: Array.from(ips),
    userIds: Array.from(userIds),
    relatedPaths: Array.from(relatedPaths).filter(Boolean),
    occurredAtMs: timestamps.length ? Math.min(...timestamps) : null,
  };
}

/**
 * 为指定 BUG ID 追加同 IP/用户/路径的邻近日志，避免管理员打开 /admin/logs 时只看到二次报错。
 * 这里保持纯函数与本地时间格式化，避免和 log-service 互相 require 造成循环依赖。
 */
function buildBugContextEntries(allEntries, matchedEntries, queryFilter) {
  const bugMatch = String(queryFilter || '').match(/\bBUG-\d{8}-[A-Z0-9_-]+\b/i);
  if (!bugMatch || !matchedEntries.length) {
    return { bugId: '', entries: [], hints: null };
  }

  const hints = extractBugContextHints(matchedEntries, bugMatch[0].toUpperCase());
  const anchorMs = hints.occurredAtMs || Math.min(...matchedEntries
    .map((entry) => entry.timestamp?.getTime?.() || 0)
    .filter(Boolean));
  if (!anchorMs || Number.isNaN(anchorMs)) {
    return { bugId: hints.bugId, entries: [], hints };
  }

  const beforeMs = 12 * 60 * 1000;
  const afterMs = 3 * 60 * 1000;
  const relatedBasePaths = hints.relatedPaths.map((item) => String(item || '').split('?')[0]).filter(Boolean);

  const contextEntries = allEntries.filter((entry) => {
    const ts = entry.timestamp?.getTime?.() || 0;
    if (!ts || ts < anchorMs - beforeMs || ts > anchorMs + afterMs) return false;
    if (String(entry.raw || '').includes(hints.bugId)) return false;
    if (isLowSignalContextEntry(entry)) return false;

    const entryIp = String(entry.meta?.ip || '');
    const requestPath = extractRequestPathFromMessage(entry.message);
    const refererPath = normalizePathForContext(entry.meta?.referer || '');
    const pathHaystack = `${requestPath} ${refererPath}`;
    const sameIp = entryIp && hints.ips.includes(entryIp);
    const sameUser = entry.meta?.userId && hints.userIds && hints.userIds.includes(String(entry.meta.userId));
    const relatedPath = relatedBasePaths.some((pathValue) => pathValue && pathHaystack.includes(pathValue));
    if (entry.level === 'error' || entry.logFileType === 'error') return sameUser || relatedPath || sameIp;
    return sameIp || relatedPath;
  });

  contextEntries.sort((a, b) => {
    const diff = (a.timestamp?.getTime?.() || 0) - (b.timestamp?.getTime?.() || 0);
    if (diff) return diff;
    return `${a.logFile}:${a.lineNumber}`.localeCompare(`${b.logFile}:${b.lineNumber}`);
  });

  return {
    bugId: hints.bugId,
    hints,
    entries: contextEntries.slice(-80).map((entry) => ({
      ...entry,
      displayTime: toDisplayTime(entry.timestamp),
      metaText: Object.keys(entry.meta || {}).length ? JSON.stringify(entry.meta) : '',
    })),
  };
}


module.exports = { buildBugContextEntries, extractRequestPathFromMessage };
