# 帮助与反馈 / 工单系统实施流程记录

## 1. 思考规划

目标：把原有“联系客服”从单纯外部二维码入口升级为站内工单系统，用户前端名称为“帮助与反馈”，管理员可在后台处理、回复、追踪。

基础功能应覆盖同类产品常见能力：
- 用户创建工单：问题分类、优先级、标题、正文、联系方式、关联 URL/请求编号/环境信息。
- 用户查看自己的工单列表和详情。
- 用户继续补充回复、关闭工单、评价满意度。
- 管理员后台查看工单队列、筛选、搜索、查看详情。
- 管理员回复、修改状态/优先级/分类、指派负责人、加内部备注、关闭。
- 未读状态：用户未读管理员回复，管理员未读用户补充。

## 2. 补充规划

额外增强：
- 编号采用 `TK-YYYYMMDD-xxxxxx`，便于用户沟通。
- 管理后台统计：开放/待用户/已解决/今日新增/超时风险。
- SLA 风险字段：最后用户消息超过 24h 未处理标记风险。
- 双时间线：公开回复与内部备注同表存储，内部备注仅管理员可见。
- 安全：所有详情查询都限定 owner/admin；表单字段长度限制；正文 markdown 安全渲染。
- 渐进兼容：保留原 support modal，但导航入口改到 `/support`，帮助页中仍提供外部支持备用入口。

## 3. 实现计划

新增：
- `support_tickets`
- `support_ticket_messages`
- service：`src/services/support-ticket-service.js`
- 用户路由：`src/routes/web/auth/support-ticket-routes.js`
- 管理路由：`src/routes/web/admin/support-ticket-routes.js`
- 用户视图：`src/views/support-tickets.ejs`, `src/views/support-ticket-detail.ejs`
- 管理视图：`src/views/admin-support-tickets.ejs`, `src/views/admin-support-ticket-detail.ejs`
- CSS：`public/styles/site-pages/29-support-tickets.css`
- 导航：前台“帮助与反馈”，后台“工单中心”。

## 4. 当前问题

待实现后记录。

## 5. 现在问题

首次构建通过，但 `npm run i18n:check` 发现新增视图引入 105 个新 `t(...)` 文案未加入三语词典。

## 6. 修复补充

- 为 `messages.zh-CN.js`、`messages.zh-TW.js`、`messages.en.js` 补齐帮助与反馈/工单中心相关文案。
- 重新运行 `npm run i18n:check` 通过。

## 7. 反思检查

已覆盖主闭环：用户提交、用户追加、用户关闭评价、后台列表筛选、后台详情、后台公开回复、后台内部备注、状态/优先级/分类/指派、未读计数、SLA 风险标记。

## 8. 补充更多功能

在主闭环之外追加：
- 顶部导航“帮助与反馈”未读徽标，用户有管理员新回复时可直接看到。
- 服务层新增用户未读工单数、开放工单数统计接口，供布局与后续扩展复用。
- 后台队列已有未读过滤、指派筛选、SLA 风险、高优先级排序。

## 9. 反思检查

检查点：
- 用户只能访问自己的工单详情；后台走 `requireAdmin`。
- 内部备注查询只在后台 `includeInternal=true` 时显示。
- 用户关闭工单时支持满意度和备注，但关闭后不可继续回复，避免无状态漂移。
- 后台公开回复会增加用户未读数，用户打开详情会清零。

## 10. 最后一遍完善

- 避免顶部重复入口：保留导航中的“帮助与反馈”入口和未读徽标，不再额外追加第二个按钮。
- 做了一次真实服务层闭环验证：创建工单 → 管理员回复 → 用户读取清未读 → 用户关闭评价。
- 验证用临时工单已删除，避免污染线上数据。

## 11. 检查代码

通过：
- `node -c` 语法检查：工单服务、用户路由、后台路由、渲染 helper、导航 helper。
- `npm run build`
- `npm run i18n:check`
- `npm run smoke:test`
- 生成 CSS 已确认包含 `support-ticket-shell`。
- `.env` 已更新：`ASSET_VERSION=v1.6.0-20260512-support-tickets`。
