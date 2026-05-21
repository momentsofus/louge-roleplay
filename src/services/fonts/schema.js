'use strict';

const { query, getDbType, waitReady } = require('../../lib/db');

let fontSchemaPromise = null;

async function mysqlColumnExists(tableName, columnName) {
  const rows = await query(
    `SELECT COUNT(*) AS count
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  return Number(rows[0]?.count || 0) > 0;
}

async function mysqlIndexExists(tableName, indexName) {
  const rows = await query(
    `SELECT COUNT(*) AS count
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [tableName, indexName]
  );
  return Number(rows[0]?.count || 0) > 0;
}

async function ensureMysqlFontSchema() {
  await query(`CREATE TABLE IF NOT EXISTS fonts (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    code VARCHAR(80) NOT NULL,
    name VARCHAR(80) NOT NULL,
    css_stack VARCHAR(500) NOT NULL,
    stylesheet_url VARCHAR(1000) NULL,
    preview_text VARCHAR(200) NULL,
    status ENUM('active','disabled') NOT NULL DEFAULT 'active',
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uniq_fonts_code (code),
    INDEX idx_fonts_status_sort (status, sort_order, name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  if (!(await mysqlColumnExists('users', 'chat_font_id'))) {
    await query('ALTER TABLE `users` ADD COLUMN `chat_font_id` BIGINT NULL');
  }
  if (!(await mysqlIndexExists('users', 'idx_users_chat_font'))) {
    await query('ALTER TABLE `users` ADD INDEX `idx_users_chat_font` (`chat_font_id`)');
  }
}

async function ensureSqliteFontSchema() {
  await query(`CREATE TABLE IF NOT EXISTS fonts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    css_stack TEXT NOT NULL,
    stylesheet_url TEXT NULL,
    preview_text TEXT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await query('CREATE UNIQUE INDEX IF NOT EXISTS uniq_fonts_code ON fonts (code)');
  await query(
    'CREATE INDEX IF NOT EXISTS idx_fonts_status_sort ON fonts (status, sort_order, name)'
  );
  await query('ALTER TABLE users ADD COLUMN chat_font_id INTEGER NULL').catch((error) => {
    if (!/duplicate column|already exists/i.test(String(error?.message || ''))) throw error;
  });
  await query('CREATE INDEX IF NOT EXISTS idx_users_chat_font ON users (chat_font_id)');
}

async function seedDefaultFonts() {
  const defaults = [
    {
      code: 'inter-ui',
      name: 'Inter · 默认界面字体',
      cssStack:
        '"Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Segoe UI", sans-serif',
      stylesheetUrl:
        'https://fonts.xuejourney.xin/css2?family=Inter:wght@400;500;600;700;800&xuejourney=woff2&display=swap',
      previewText: 'Inter 适合清楚、现代的对话阅读。',
      sortOrder: 10,
    },
    {
      code: 'system-sans-cn',
      name: '系统黑体 · 中文优先',
      cssStack: '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Segoe UI", sans-serif',
      stylesheetUrl: null,
      previewText: '系统中文黑体更稳，加载也更轻。',
      sortOrder: 20,
    },
    {
      code: 'system-serif-cn',
      name: '系统宋体 · 叙事阅读',
      cssStack: '"Songti SC", "SimSun", "Noto Serif CJK SC", serif',
      stylesheetUrl: null,
      previewText: '系统宋体更像小说正文，适合慢慢读。',
      sortOrder: 30,
    },
    {
      code: 'jetbrains-mono',
      name: 'JetBrains Mono · 等宽风格',
      cssStack: '"JetBrains Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace',
      stylesheetUrl:
        'https://fonts.xuejourney.xin/css2?family=JetBrains+Mono:wght@400;500;600;700&xuejourney=woff2&display=swap',
      previewText: 'JetBrains Mono 会让对话带一点终端和手稿感。',
      sortOrder: 40,
    },
    {
      code: 'ma-shan-zheng',
      name: 'Ma Shan Zheng · 马善政',
      cssStack: '"Ma Shan Zheng", "STKaiti", "KaiTi", cursive',
      stylesheetUrl:
        'https://fonts.xuejourney.xin/css2?family=Ma+Shan+Zheng&xuejourney=woff2&display=swap',
      previewText: '马善政带着题字和手写感，适合更有江湖气的对白。',
      sortOrder: 50,
    },
    {
      code: 'zcool-xiaowei',
      name: 'ZCOOL XiaoWei · 站酷小薇',
      cssStack: '"ZCOOL XiaoWei", "Songti SC", "SimSun", serif',
      stylesheetUrl:
        'https://fonts.xuejourney.xin/css2?family=ZCOOL+XiaoWei&xuejourney=woff2&display=swap',
      previewText: '站酷小薇像旧书标题，也适合温雅一点的叙事。',
      sortOrder: 60,
    },
    {
      code: 'zhi-mang-xing',
      name: 'Zhi Mang Xing · 志莽行',
      cssStack: '"Zhi Mang Xing", "STKaiti", "KaiTi", cursive',
      stylesheetUrl:
        'https://fonts.xuejourney.xin/css2?family=Zhi+Mang+Xing&xuejourney=woff2&display=swap',
      previewText: '志莽行更潇洒，像把一句话写在风里。',
      sortOrder: 70,
    },
    {
      code: 'zcool-qingke-huangyou',
      name: 'ZCOOL QingKe HuangYou · 站酷庆科黄油体',
      cssStack: '"ZCOOL QingKe HuangYou", "PingFang SC", "Microsoft YaHei", sans-serif',
      stylesheetUrl:
        'https://fonts.xuejourney.xin/css2?family=ZCOOL+QingKe+HuangYou&xuejourney=woff2&display=swap',
      previewText: '庆科黄油体轻快醒目，适合更活泼的聊天氛围。',
      sortOrder: 80,
    },
    {
      code: 'long-cang',
      name: 'Long Cang · 龙藏体',
      cssStack: '"Long Cang", "STKaiti", "KaiTi", cursive',
      stylesheetUrl:
        'https://fonts.xuejourney.xin/css2?family=Long+Cang&xuejourney=woff2&display=swap',
      previewText: '龙藏体笔意更散，适合古风、梦境和带余韵的角色。',
      sortOrder: 90,
    },
  ];

  for (const item of defaults) {
    const rows = await query('SELECT id FROM fonts WHERE code = ? LIMIT 1', [item.code]);
    if (rows.length) continue;
    await query(
      `INSERT INTO fonts (code, name, css_stack, stylesheet_url, preview_text, status, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, NOW(), NOW())`,
      [item.code, item.name, item.cssStack, item.stylesheetUrl, item.previewText, item.sortOrder]
    );
  }
}

async function ensureFontSchema() {
  if (fontSchemaPromise) return fontSchemaPromise;
  fontSchemaPromise = (async () => {
    await waitReady();
    if (getDbType() === 'mysql') {
      await ensureMysqlFontSchema();
    } else {
      await ensureSqliteFontSchema();
    }
    await seedDefaultFonts();
  })().catch((error) => {
    fontSchemaPromise = null;
    throw error;
  });
  return fontSchemaPromise;
}

module.exports = { ensureFontSchema };
