'use strict';

const { withTransaction } = require('../../lib/db');
const { assignDefaultPlanToUser } = require('../plan-service');
const { generateUniqueUserPublicId } = require('../../lib/user-public-id');

function createUserFactory({ findUserByPublicId }) {
  /**
   * 创建新用户，并在同一事务内为其分配默认套餐。
   *
   * 若当前无默认套餐，事务回滚并抛出错误，避免产生"无套餐"的脏数据。
   *
   * @param {object} options
   * @param {string} options.username        用户名（唯一）
   * @param {string} options.passwordHash    bcrypt 密码哈希
   * @param {string|null} [options.email]    邮箱（可选）
   * @param {string|null} [options.phone]    手机号（可选）
   * @param {string} [options.countryType]   'domestic' | 'international'，默认 'domestic'
   * @param {0|1} [options.emailVerified]    邮箱已验证标记，默认 0
   * @param {0|1} [options.phoneVerified]    手机号已验证标记，默认 0
   * @param {string} [options.role]          初始角色，默认 'user'
   * @param {string} [options.status]        初始状态，默认 'active'
   * @returns {Promise<number>} 新用户 ID
   *
   * @throws {Error} 用户名/邮箱/手机号重复（数据库唯一索引冲突）
   * @throws {Error} 'Default plan is not configured'（无默认套餐）
   */
  async function createUser({
    username,
    passwordHash,
    email = null,
    phone = null,
    countryType = 'domestic',
    emailVerified = 0,
    phoneVerified = 0,
    role = 'user',
    status = 'active',
  }) {
    let createdUserId = null;
    for (let retry = 0; retry < 5; retry += 1) {
      const publicId = await generateUniqueUserPublicId(async (candidate) =>
        Boolean(await findUserByPublicId(candidate))
      );

      try {
        createdUserId = await withTransaction(async (conn) => {
          const [result] = await conn.execute(
            `INSERT INTO users (
            public_id, username, password_hash, email, phone, country_type,
            email_verified, phone_verified, role, status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [
              publicId,
              username,
              passwordHash,
              email,
              phone,
              countryType,
              emailVerified,
              phoneVerified,
              role,
              status,
            ]
          );

          const userId = result.insertId;

          // 在同一事务内分配默认套餐，保证用户创建后一定有可用的配额
          await assignDefaultPlanToUser(conn, userId);

          return userId;
        });
        break;
      } catch (error) {
        if (
          /public_id|uniq_users_public_id|duplicate/i.test(String(error?.message || '')) &&
          retry < 4
        ) {
          continue;
        }
        throw error;
      }
    }

    if (!createdUserId) {
      throw new Error('Unable to allocate unique user ID');
    }

    // 注册主事务已完成后再补发历史全局站内信；失败不回滚注册流程，避免通知异常阻断开户。
    try {
      const { ensureGlobalMessagesForUser } = require('../site-message-service');
      await ensureGlobalMessagesForUser(createdUserId);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn('[user-service] Failed to attach global site messages for new user', {
        userId: createdUserId,
        error: error.message,
      });
    }

    return createdUserId;
  }

  return createUser;
}

module.exports = { createUserFactory };
