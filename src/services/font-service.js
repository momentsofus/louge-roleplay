/**
 * @file src/services/font-service.js
 * @description 管理对话显示字体：后台 CRUD、用户偏好选择、布局加载字体样式表。
 */

'use strict';

const { query } = require('../lib/db');

const {
  DEFAULT_FONT_PREVIEW,
  DEFAULT_CHAT_FONT_ID,
  validateFontStack,
  normalizeFontPayload,
} = require('./fonts/utils');
const { ensureFontSchema } = require('./fonts/schema');

function normalizeFontRow(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    code: row.code,
    name: row.name,
    css_stack: row.css_stack,
    css_declaration: escapeCssDeclarationValue(row.css_stack),
    stylesheet_url: row.stylesheet_url || null,
    preview_text: row.preview_text || DEFAULT_FONT_PREVIEW,
    status: row.status || 'active',
    sort_order: Number(row.sort_order || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function escapeCssDeclarationValue(value) {
  return validateFontStack(value)
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function listFontsForAdmin() {
  await ensureFontSchema();
  const rows = await query('SELECT * FROM fonts ORDER BY sort_order ASC, name ASC, id ASC');
  return rows.map(normalizeFontRow);
}

async function listActiveFonts() {
  await ensureFontSchema();
  const rows = await query(
    "SELECT * FROM fonts WHERE status = 'active' ORDER BY sort_order ASC, name ASC, id ASC"
  );
  return rows.map(normalizeFontRow);
}

async function getFontById(fontId) {
  await ensureFontSchema();
  const rows = await query('SELECT * FROM fonts WHERE id = ? LIMIT 1', [Number(fontId || 0)]);
  return normalizeFontRow(rows[0] || null);
}

async function getActiveFontById(fontId) {
  const font = await getFontById(fontId);
  return font && font.status === 'active' ? font : null;
}

async function createFont(payload) {
  await ensureFontSchema();
  const font = normalizeFontPayload(payload);
  const result = await query(
    `INSERT INTO fonts (code, name, css_stack, stylesheet_url, preview_text, status, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [
      font.code,
      font.name,
      font.cssStack,
      font.stylesheetUrl,
      font.previewText,
      font.status,
      font.sortOrder,
    ]
  );
  return result.insertId;
}

async function updateFont(fontId, payload) {
  await ensureFontSchema();
  const id = Number(fontId || 0);
  if (!id) {
    const error = new Error('字体 ID 无效。');
    error.statusCode = 400;
    throw error;
  }
  const font = normalizeFontPayload(payload);
  const result = await query(
    `UPDATE fonts
     SET code = ?, name = ?, css_stack = ?, stylesheet_url = ?, preview_text = ?, status = ?, sort_order = ?, updated_at = NOW()
     WHERE id = ?`,
    [
      font.code,
      font.name,
      font.cssStack,
      font.stylesheetUrl,
      font.previewText,
      font.status,
      font.sortOrder,
      id,
    ]
  );
  if (Number(result.affectedRows || 0) === 0) {
    const error = new Error('字体不存在。');
    error.statusCode = 404;
    throw error;
  }
}

async function deleteFont(fontId) {
  await ensureFontSchema();
  const id = Number(fontId || 0);
  if (!id) {
    const error = new Error('字体 ID 无效。');
    error.statusCode = 400;
    throw error;
  }
  await query('UPDATE users SET chat_font_id = NULL, updated_at = NOW() WHERE chat_font_id = ?', [
    id,
  ]);
  await query('DELETE FROM fonts WHERE id = ?', [id]);
}

async function updateUserChatFontPreference(userId, fontId) {
  await ensureFontSchema();
  const normalizedUserId = Number(userId || 0);
  const normalizedFontId = Number(fontId || 0) || null;
  if (normalizedFontId) {
    const font = await getActiveFontById(normalizedFontId);
    if (!font) {
      const error = new Error('请选择有效的字体。');
      error.statusCode = 400;
      throw error;
    }
  }
  await query('UPDATE users SET chat_font_id = ?, updated_at = NOW() WHERE id = ?', [
    normalizedFontId,
    normalizedUserId,
  ]);
}

async function getActiveFontStylesheetUrls() {
  const fonts = await listActiveFonts();
  return [...new Set(fonts.map((font) => font.stylesheet_url).filter(Boolean))];
}

module.exports = {
  DEFAULT_CHAT_FONT_ID,
  DEFAULT_FONT_PREVIEW,
  ensureFontSchema,
  listFontsForAdmin,
  listActiveFonts,
  getFontById,
  getActiveFontById,
  createFont,
  updateFont,
  deleteFont,
  updateUserChatFontPreference,
  getActiveFontStylesheetUrls,
  escapeCssDeclarationValue,
};
