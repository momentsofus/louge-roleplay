# Code Review Quality Gate

楼阁项目使用 GitHub Actions + Biome + 静态脚本作为代码审查与风险管理门禁。本轮门禁只覆盖静态检查，不做服务器部署、不 SSH、不访问生产服务，也不调用 AI Provider 上游。

## 本地命令

- `npm run lint` / `npm run check`：运行 Biome lint。
- `npm run format:check`：检查格式，不写文件。
- `npm run format`：写入格式化结果。不要在无明确需要时对全项目批量执行，避免无意义大 diff。
- `npm run build`：生成 CSS/JS 静态产物。
- `node scripts/ci/check-biome-presence.js`：确认 Biome 配置、依赖和脚本存在。
- `node scripts/ci/check-static-assets.js`：检查楼阁关键静态资源和 `assetUrl()` 缓存策略。
- `node scripts/ci/check-pack-static.js`：使用 `npm pack --dry-run --json` 静态检查包内容。
- `node scripts/ci/risk-report.js`：基于变更路径生成 PR 风险报告。

## GitHub Actions

- `PR Quality`：Biome 变更文件门禁、i18n/version/render 静态检查、静态构建。
- `Security`：项目安全审计报告、npm critical audit、dependency review、gitleaks、CodeQL。
- `Static Asset Cache Check`：检查静态资源入口、`assetUrl()` 使用和构建结果存在。
- `Static Package Check`：纯静态 pack dry-run 检查，不启动服务、不访问上游。
- `Risk Report`：生成并评论 PR 风险报告。
- `Scheduled Static Audit`：每周静态审计报告。

## 重要约束

- 不在 Action 中部署服务器。
- 不在 Action 中执行 SSH、systemd、Nginx 或线上 health/smoke。
- 不在 Action 中调用真实 AI Provider、短信、支付或其他外部业务上游。
- `pack` 检查只做 dry-run 和文件清单审查。
- Biome 门禁先检查 Biome 是否存在，再只检查相对 `origin/master` 的变更文件，避免历史基线一次性压垮 PR。
- 项目自定义 `security:audit` 当前作为报告型步骤运行；`npm audit --audit-level=critical` 仍是硬阻断。

## 后续收敛建议

1. 逐步清理历史 Biome warning/error 后，再把 Biome 从变更文件门禁提升为全量门禁。
2. 清理 `security:audit` 历史误报后，再将项目安全审计从报告型步骤提升为硬阻断。
3. 如需上线部署类 Actions，应单独设计，且必须先确认生产环境、密钥、备份、回滚策略。
