'use strict';

const DEFAULT_FONT_PREVIEW = '楼阁里的一段对话，应该读起来安静、清楚，也有一点余温。';
const DEFAULT_CHAT_FONT_ID = null;
const FONT_STATUS_VALUES = new Set(['active', 'disabled']);

const _fontSchemaPromise = null;

function normalizeSortOrder(value) {
  const parsed = Number.parseInt(String(value ?? '0'), 10);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(-9999, Math.min(9999, parsed));
}

function normalizeFontStatus(value) {
  const normalized = String(value || 'active').trim();
  return FONT_STATUS_VALUES.has(normalized) ? normalized : 'active';
}

function normalizeFontCode(value, fallback = '') {
  const source = String(value || fallback || '')
    .trim()
    .toLowerCase()
    .replace(/['"]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return source || 'font';
}

function validateFontStack(value) {
  const stack = String(value || '')
    .trim()
    .slice(0, 500);
  if (!stack) {
    const error = new Error('字体 CSS 栈不能为空。');
    error.statusCode = 400;
    throw error;
  }
  if (
    /[;{}<>]/.test(stack) ||
    /\b(?:url|expression|import)\s*\(/i.test(stack) ||
    /@import/i.test(stack)
  ) {
    const error = new Error('字体 CSS 栈包含不安全内容。');
    error.statusCode = 400;
    throw error;
  }
  return stack;
}

function normalizeStylesheetUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (raw.length > 1000) {
    const error = new Error('字体样式地址过长。');
    error.statusCode = 400;
    throw error;
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (_) {
    const error = new Error('字体样式地址必须是完整 URL。');
    error.statusCode = 400;
    throw error;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'fonts.xuejourney.xin') {
    const error = new Error('字体样式地址只能使用 https://fonts.xuejourney.xin。');
    error.statusCode = 400;
    throw error;
  }
  if (!parsed.pathname.startsWith('/css')) {
    const error = new Error('字体样式地址必须指向字体代理的 CSS 接口。');
    error.statusCode = 400;
    throw error;
  }
  return parsed.toString();
}

function normalizeFontPayload(payload = {}) {
  const name = String(payload.name || '')
    .trim()
    .slice(0, 80);
  if (!name) {
    const error = new Error('字体名称不能为空。');
    error.statusCode = 400;
    throw error;
  }
  const code = normalizeFontCode(payload.code, name);
  const cssStack = validateFontStack(
    payload.cssStack || payload.css_stack || payload.fontStack || payload.font_stack
  );
  return {
    code,
    name,
    cssStack,
    stylesheetUrl: normalizeStylesheetUrl(
      payload.stylesheetUrl || payload.stylesheet_url || payload.importUrl || payload.import_url
    ),
    previewText:
      String(payload.previewText || payload.preview_text || DEFAULT_FONT_PREVIEW)
        .trim()
        .slice(0, 200) || DEFAULT_FONT_PREVIEW,
    status: normalizeFontStatus(payload.status),
    sortOrder: normalizeSortOrder(payload.sortOrder || payload.sort_order),
  };
}

module.exports = {
  DEFAULT_FONT_PREVIEW,
  DEFAULT_CHAT_FONT_ID,
  FONT_STATUS_VALUES,
  normalizeSortOrder,
  normalizeFontStatus,
  normalizeFontCode,
  validateFontStack,
  normalizeStylesheetUrl,
  normalizeFontPayload,
};
