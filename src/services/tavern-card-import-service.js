/**
 * @file src/services/tavern-card-import-service.js
 * @description Public facade for SillyTavern/TavernAI character card import.
 */

'use strict';

const crypto = require('node:crypto');
const multer = require('multer');
const { query } = require('../lib/db');
const { MAX_IMPORT_FILES, MAX_IMPORT_FILE_BYTES } = require('./tavern-import/constants');
const { MAX_CHARACTER_FIELD_LENGTH } = require('../constants/character-limits');
const { safeJsonParse, normalizeTavernTemplateText } = require('./tavern-import/text-utils');
const { extractCardJsonFromPng } = require('./tavern-import/png-parser');
const { normalizeCardPayload } = require('./tavern-import/card-payload');
const {
  saveImportPreview,
  loadImportPreview,
  deleteImportPreview,
  importPreviewExists,
} = require('./tavern-import/preview-store');
const {
  parseConfirmPayload,
  buildConfirmItemsFromPreview,
} = require('./tavern-import/confirm-payload');
const { confirmTavernImport } = require('./tavern-import/confirm-import');

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMPORT_FILE_BYTES, files: MAX_IMPORT_FILES },
  fileFilter(_req, file, cb) {
    const originalName = String(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if (
      originalName.endsWith('.json') ||
      originalName.endsWith('.png') ||
      mime === 'application/json' ||
      mime === 'image/png'
    ) {
      cb(null, true);
      return;
    }
    const error = new Error('TAVERN_IMPORT_FILE_TYPE_UNSUPPORTED');
    error.code = 'TAVERN_IMPORT_FILE_TYPE_UNSUPPORTED';
    cb(error);
  },
});

function mapImportUploadError(error) {
  if (!error) return error;
  if (error.code === 'LIMIT_FILE_SIZE') {
    error.message = '单个酒馆卡文件不能超过 10MB。';
    error.statusCode = 400;
  } else if (error.code === 'LIMIT_FILE_COUNT') {
    error.message = '一次最多上传 30 个酒馆卡文件。';
    error.statusCode = 400;
  } else if (error.code === 'TAVERN_IMPORT_FILE_TYPE_UNSUPPORTED') {
    error.message = '只支持 SillyTavern/TavernAI 导出的 PNG 或 JSON 文件。';
    error.statusCode = 400;
  }
  return error;
}

function uploadTavernCards(req, res, next) {
  importUpload.array('cards', MAX_IMPORT_FILES)(req, res, (error) => {
    if (error) return next(mapImportUploadError(error));
    return next();
  });
}

function parseTavernFile(file) {
  const originalName = String(file.originalname || 'unknown').trim();
  const buffer = file.buffer || Buffer.alloc(0);
  const ext = originalName.toLowerCase().split('.').pop();
  let cardJson = null;
  if (ext === 'png' || String(file.mimetype || '').toLowerCase() === 'image/png') {
    cardJson = extractCardJsonFromPng(buffer);
    if (!cardJson) {
      const error = new Error('无法从 PNG 中读取角色数据，可能不是有效的 SillyTavern 角色卡。');
      error.code = 'PNG_CARD_DATA_NOT_FOUND';
      throw error;
    }
  } else {
    cardJson = safeJsonParse(buffer.toString('utf8').replace(/^\uFEFF/, ''));
    if (!cardJson) {
      const error = new Error('JSON 解析失败');
      error.code = 'JSON_PARSE_FAILED';
      throw error;
    }
  }
  const parsed = normalizeCardPayload(cardJson);
  if (!parsed.name) {
    parsed.name =
      originalName.replace(/\.[^.]+$/, '').slice(0, MAX_CHARACTER_FIELD_LENGTH) || '未命名角色';
    parsed.warnings.push('缺少角色名称，已先使用文件名');
  }
  return parsed;
}

async function findPossibleDuplicate(name, adminUserId, fileHash = '') {
  const hash = String(fileHash || '').trim();
  if (hash) {
    const byHash = await query(
      'SELECT id, name FROM characters WHERE user_id = ? AND source_file_hash = ? ORDER BY id DESC LIMIT 1',
      [adminUserId, hash]
    ).catch(() => []);
    if (byHash[0]) return { ...byHash[0], reason: 'file_hash' };
  }
  const rows = await query(
    'SELECT id, name FROM characters WHERE user_id = ? AND name = ? ORDER BY id DESC LIMIT 1',
    [adminUserId, name]
  );
  return rows[0] ? { ...rows[0], reason: 'name' } : null;
}

async function previewTavernImport(files = [], adminUserId) {
  const list = Array.isArray(files) ? files : [];
  const items = [];
  for (const [index, file] of list.entries()) {
    const fileHash = crypto
      .createHash('sha256')
      .update(file.buffer || Buffer.alloc(0))
      .digest('hex');
    const base = {
      index,
      fileName: String(file.originalname || `file-${index + 1}`),
      fileHash,
      ok: false,
      errorMessage: '',
    };
    try {
      // eslint-disable-next-line no-await-in-loop
      const parsed = parseTavernFile(file);
      // eslint-disable-next-line no-await-in-loop
      const duplicate = await findPossibleDuplicate(parsed.name, adminUserId, fileHash);
      items.push({
        ...base,
        ok: true,
        parsed,
        avatarPreviewDataUrl: '',
        duplicate,
        warnings: [...parsed.warnings, duplicate ? '检测到可能重复的角色' : ''].filter(Boolean),
      });
    } catch (error) {
      items.push({ ...base, errorMessage: error.message || '未检测到 SillyTavern 角色数据' });
    }
  }
  return items;
}

async function listImportBatches(limit = 20) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit || 20)));
  const batches = await query(
    `SELECT b.*, u.username AS admin_username
     FROM import_batches b
     LEFT JOIN users u ON u.id = b.admin_user_id
     ORDER BY b.id DESC
     LIMIT ${safeLimit}`
  );
  if (!batches.length) return [];
  const ids = batches.map((batch) => Number(batch.id));
  const rows = await query(
    `SELECT * FROM import_items WHERE batch_id IN (${ids.map(() => '?').join(',')}) ORDER BY id ASC`,
    ids
  );
  const byBatch = new Map(ids.map((id) => [id, []]));
  rows.forEach((row) => {
    byBatch.get(Number(row.batch_id))?.push(row);
  });
  return batches.map((batch) => ({ ...batch, items: byBatch.get(Number(batch.id)) || [] }));
}

module.exports = {
  uploadTavernCards,
  parseTavernFile,
  normalizeTavernTemplateText,
  previewTavernImport,
  saveImportPreview,
  loadImportPreview,
  deleteImportPreview,
  parseConfirmPayload,
  importPreviewExists,
  buildConfirmItemsFromPreview,
  confirmTavernImport,
  listImportBatches,
};
