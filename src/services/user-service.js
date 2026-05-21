/**
 * @file src/services/user-service.js
 * @description
 * 用户账户服务：注册、登录查询、用户信息读取、角色变更。
 *
 * 所有写操作（createUser）通过 withTransaction() 保证原子性，
 * 兼容 MySQL 真实事务与 SQLite 的 BEGIN/COMMIT 模拟事务。
 *
 * 公共函数：
 *   createUser(options)              创建新用户并自动分配默认套餐，返回新用户 ID
 *   findUserByUsername(username)     按用户名查询
 *   findUserByEmail(email)           按邮箱查询
 *   findUserByPhone(phone)           按手机号查询
 *   findUserByLogin(login)           按用户名/邮箱/手机号任一查询（用于登录）
 *   findUserById(id)                 按 ID 查询（返回脱敏字段，不含密码哈希）
 *   findUserAuthById(id)             按 ID 查询用户完整认证字段（含密码哈希）
 *   updateUserRole(userId, role)     变更用户角色
 *   updateUsername(userId, username) 更新用户名
 *   updatePasswordHash(userId, hash) 更新密码哈希
 *   updateUserReplyLengthPreference(userId, preference) 更新回复长度偏好
 *   updateUserChatVisibleMessageCount(userId, count) 更新聊天页默认渲染消息数
 *   updateUserChatFontPreference(userId, fontId) 更新聊天页对话显示字体
 */

'use strict';

const { query } = require('../lib/db');
const {
  updateUserChatFontPreference: updateUserChatFontPreferenceInFontService,
} = require('./font-service');

const {
  ensureUserPreferenceColumns,
  normalizeReplyLengthPreference,
  normalizeChatVisibleMessageCount,
  DEFAULT_CHAT_VISIBLE_MESSAGE_COUNT,
  MIN_CHAT_VISIBLE_MESSAGE_COUNT,
  MAX_CHAT_VISIBLE_MESSAGE_COUNT,
} = require('./users/preferences');
const { createUserFactory } = require('./users/create-user');

async function findUserByPublicId(publicId) {
  const rows = await query('SELECT * FROM users WHERE public_id = ? LIMIT 1', [
    String(publicId || '').trim(),
  ]);
  return rows[0] || null;
}

const createUser = createUserFactory({ findUserByPublicId });

/**
 * 按用户名精确查询用户（包含全部字段，用于登录密码验证）。
 *
 * @param {string} username
 * @returns {Promise<object | null>}
 */
async function findUserByUsername(username) {
  const rows = await query('SELECT * FROM users WHERE username = ? LIMIT 1', [username]);
  return rows[0] || null;
}

/**
 * 按邮箱精确查询用户。
 *
 * @param {string} email 小写邮箱
 * @returns {Promise<object | null>}
 */
async function findUserByEmail(email) {
  const rows = await query('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
  return rows[0] || null;
}

/**
 * 按手机号精确查询用户。
 *
 * @param {string} phone
 * @returns {Promise<object | null>}
 */
async function findUserByPhone(phone) {
  const rows = await query('SELECT * FROM users WHERE phone = ? LIMIT 1', [phone]);
  return rows[0] || null;
}

/**
 * 多字段模糊登录查询：依次匹配 username / email / phone。
 * 用于登录接口，支持用户以任意已绑定字段作为登录账号。
 *
 * @param {string} login 用户输入的登录账号
 * @returns {Promise<object | null>}
 */
async function findUserByLogin(login) {
  const loginLower = String(login || '').toLowerCase();
  const rows = await query(
    'SELECT * FROM users WHERE username = ? OR email = ? OR phone = ? LIMIT 1',
    [login, loginLower, login]
  );
  return rows[0] || null;
}

/**
 * 按 ID 查询用户基础信息（不含密码哈希，用于页面展示）。
 *
 * @param {number} id 用户 ID
 * @returns {Promise<object | null>}
 */
async function findUserById(id) {
  await ensureUserPreferenceColumns();
  const rows = await query(
    `SELECT
       id, public_id, username, nickname, email, phone, country_type,
       email_verified, phone_verified, role, status, show_nsfw, reply_length_preference, chat_visible_message_count, chat_font_id, created_at
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

/**
 * 按 ID 查询用户认证信息（包含密码哈希，用于资料页改密校验）。
 *
 * @param {number} id 用户 ID
 * @returns {Promise<object | null>}
 */
async function findUserAuthById(id) {
  await ensureUserPreferenceColumns();
  const rows = await query(
    `SELECT
       id, public_id, username, password_hash, email, phone, role, status, show_nsfw, reply_length_preference, chat_visible_message_count, chat_font_id, created_at, updated_at
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

/**
 * 更新用户名。
 *
 * @param {number} userId
 * @param {string} username
 * @returns {Promise<void>}
 */
async function updateUsername(userId, username) {
  await query('UPDATE users SET username = ?, updated_at = NOW() WHERE id = ?', [username, userId]);
}

/**
 * 更新密码哈希。
 *
 * @param {number} userId
 * @param {string} passwordHash
 * @returns {Promise<void>}
 */
async function updatePasswordHash(userId, passwordHash) {
  await query('UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?', [
    passwordHash,
    userId,
  ]);
}

async function updateUserEmail(userId, email, verified = 1) {
  await query('UPDATE users SET email = ?, email_verified = ?, updated_at = NOW() WHERE id = ?', [
    email,
    verified ? 1 : 0,
    userId,
  ]);
}

async function unbindUserEmail(userId) {
  await query(
    'UPDATE users SET email = NULL, email_verified = 0, updated_at = NOW() WHERE id = ?',
    [userId]
  );
}

async function updateUserPhone(userId, phone, verified = 1) {
  await query('UPDATE users SET phone = ?, phone_verified = ?, updated_at = NOW() WHERE id = ?', [
    phone,
    verified ? 1 : 0,
    userId,
  ]);
}

async function updateUserNsfwPreference(userId, showNsfw = false) {
  await query('UPDATE users SET show_nsfw = ?, updated_at = NOW() WHERE id = ?', [
    showNsfw ? 1 : 0,
    userId,
  ]);
}

async function updateUserReplyLengthPreference(userId, preference = 'medium') {
  await ensureUserPreferenceColumns();
  await query('UPDATE users SET reply_length_preference = ?, updated_at = NOW() WHERE id = ?', [
    normalizeReplyLengthPreference(preference),
    userId,
  ]);
}

async function updateUserChatVisibleMessageCount(
  userId,
  count = DEFAULT_CHAT_VISIBLE_MESSAGE_COUNT
) {
  await ensureUserPreferenceColumns();
  await query('UPDATE users SET chat_visible_message_count = ?, updated_at = NOW() WHERE id = ?', [
    normalizeChatVisibleMessageCount(count),
    userId,
  ]);
}

async function updateUserChatFontPreference(userId, fontId) {
  await updateUserChatFontPreferenceInFontService(userId, fontId);
}

async function unbindUserPhone(userId) {
  await query(
    'UPDATE users SET phone = NULL, phone_verified = 0, updated_at = NOW() WHERE id = ?',
    [userId]
  );
}

/**
 * 更新用户角色（仅管理员操作）。
 *
 * @param {number} userId
 * @param {'user' | 'admin'} role
 * @returns {Promise<void>}
 */
async function updateUserRole(userId, role) {
  await query('UPDATE users SET role = ?, updated_at = NOW() WHERE id = ?', [role, userId]);
}

async function updateUserStatus(userId, status) {
  const normalizedStatus = String(status || '').trim();
  if (!['active', 'blocked'].includes(normalizedStatus)) {
    throw new Error('User status is not supported');
  }
  await query('UPDATE users SET status = ?, updated_at = NOW() WHERE id = ?', [
    normalizedStatus,
    userId,
  ]);
}

module.exports = {
  createUser,
  findUserByPublicId,
  findUserByUsername,
  findUserByEmail,
  findUserByPhone,
  findUserByLogin,
  findUserById,
  findUserAuthById,
  updateUserRole,
  updateUserStatus,
  updateUsername,
  updatePasswordHash,
  updateUserEmail,
  unbindUserEmail,
  updateUserPhone,
  updateUserNsfwPreference,
  updateUserReplyLengthPreference,
  updateUserChatVisibleMessageCount,
  updateUserChatFontPreference,
  ensureUserPreferenceColumns,
  normalizeReplyLengthPreference,
  normalizeChatVisibleMessageCount,
  DEFAULT_CHAT_VISIBLE_MESSAGE_COUNT,
  MIN_CHAT_VISIBLE_MESSAGE_COUNT,
  MAX_CHAT_VISIBLE_MESSAGE_COUNT,
  unbindUserPhone,
};
