/**
 * @file src/services/character/schema-service.js
 * @description 角色相关表结构的启动期自修复。
 */

const { getDbType } = require('../../lib/db');
const { ensureMysqlCharacterSchema } = require('./mysql-schema');
const { ensureSqliteCharacterSchema } = require('./sqlite-schema');



async function ensureCharacterImageColumns() {
  if (getDbType() === 'mysql') {
    await ensureMysqlCharacterSchema();
    return;
  }
  await ensureSqliteCharacterSchema();
}

module.exports = {
  ensureCharacterImageColumns,
};
