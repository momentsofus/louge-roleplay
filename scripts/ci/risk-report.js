#!/usr/bin/env node
/**
 * @file scripts/ci/risk-report.js
 * @description Generate a static PR/revision risk report from changed file paths.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..', '..');
const outputPath = process.env.RISK_REPORT_PATH || path.join(root, 'risk-report.md');

function git(args) {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch (_) {
    return '';
  }
}

const baseRef = process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : '';
let changed = '';
if (baseRef) changed = git(['diff', '--name-only', `${baseRef}...HEAD`]);
if (!changed) changed = git(['diff', '--name-only', 'HEAD~1...HEAD']);
if (!changed) changed = git(['diff', '--name-only']);

const files = changed
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean);
const categories = [
  ['Database', /^(scripts\/init-db|src\/db|db\/|migrations\/)/],
  [
    'Authentication / Authorization',
    /^(src\/middleware\/auth|src\/routes\/.*auth|src\/services\/.*auth|src\/routes\/admin)/,
  ],
  [
    'Provider / AI Gateway',
    /^(src\/services\/ai|src\/services\/llm|src\/routes\/.*model|src\/routes\/.*provider)/,
  ],
  [
    'Admin',
    /^(src\/routes\/admin|src\/views\/admin|public\/js\/admin|public\/js\/generated\/admin\.bundle\.js)/,
  ],
  ['Frontend JS', /^(public\/js|src\/views)/],
  ['Styles / Theme', /^(public\/styles)/],
  ['Config / Environment', /(^|\/)\.env\.example$|^src\/config|^package(?:-lock)?\.json$/],
  ['CI / Tooling', /^(\.github\/|scripts\/ci\/|biome\.jsonc?$)/],
  ['Docs / Release', /^(CHANGELOG\.md|docs\/|README)/],
];

const matched = new Map(categories.map(([name]) => [name, []]));
for (const file of files) {
  for (const [name, pattern] of categories) {
    if (pattern.test(file)) matched.get(name).push(file);
  }
}

let score = 0;
if (matched.get('Database').length) score += 4;
if (matched.get('Authentication / Authorization').length) score += 4;
if (matched.get('Provider / AI Gateway').length) score += 3;
if (matched.get('Admin').length) score += 2;
if (matched.get('Config / Environment').length) score += 2;
if (matched.get('Frontend JS').length) score += 1;
if (matched.get('Styles / Theme').length) score += 1;
if (files.length > 25) score += 2;
if (files.length > 60) score += 2;

const level = score >= 7 ? 'Critical' : score >= 4 ? 'High' : score >= 2 ? 'Medium' : 'Low';
const recommendations = [];
if (matched.get('Database').length)
  recommendations.push('数据库相关变更：上线前必须确认备份、migration 可重复执行、rollback 方案。');
if (matched.get('Authentication / Authorization').length)
  recommendations.push('登录/权限相关变更：需要人工 review，并覆盖管理员与普通用户路径。');
if (matched.get('Provider / AI Gateway').length)
  recommendations.push(
    'Provider/AI 网关变更：需要验证模型路由、额度扣减、错误回退，不允许在 CI 调真实上游。'
  );
if (matched.get('Styles / Theme').length || matched.get('Frontend JS').length)
  recommendations.push('前端静态资源变更：必须通过 build 与 static asset cache check。');
if (matched.get('Config / Environment').length)
  recommendations.push('配置/依赖变更：检查 .env.example、package-lock、部署说明是否同步。');
if (!recommendations.length)
  recommendations.push('当前变更风险较低，按常规 PR review 与 CI 门禁合并。');

const lines = [];
lines.push('# 楼阁 PR 风险报告');
lines.push('');
lines.push(`- 风险等级：**${level}**`);
lines.push(`- 风险分：${score}`);
lines.push(`- 改动文件数：${files.length}`);
lines.push('');
lines.push('## 改动范围');
lines.push('');
for (const [name] of categories) {
  const list = matched.get(name);
  if (!list.length) continue;
  lines.push(`### ${name}`);
  list.slice(0, 30).forEach((file) => {
    lines.push(`- ${file}`);
  });
  if (list.length > 30) lines.push(`- ... and ${list.length - 30} more`);
  lines.push('');
}
if (!files.length) {
  lines.push('- 未检测到改动文件。');
  lines.push('');
}
lines.push('## 上线/审查建议');
lines.push('');
recommendations.forEach((item) => {
  lines.push(`- ${item}`);
});
lines.push('');
lines.push('## 全部改动文件');
lines.push('');
(files.length ? files : ['<none>']).forEach((file) => {
  lines.push(`- ${file}`);
});
lines.push('');

fs.writeFileSync(outputPath, `${lines.join('\n')}\n`);
console.log(`Risk report written to ${path.relative(root, outputPath)}`);
console.log(`Risk level: ${level}`);
