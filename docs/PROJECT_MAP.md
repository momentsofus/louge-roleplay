# ai-roleplay-site 项目梳理

> 本文档由 `scripts/update-docs-debug.js` 生成并可手工补充。目标是让后续维护者快速知道“文件在哪、谁调用谁、怎么 DEBUG”。

## 1. 项目定位

`ai-roleplay-site` 是一个 Express + EJS 的多用户 AI 角色对话站点，产品名“楼阁”。核心能力包括注册登录、角色创建、线性对话、重写/编辑、LLM Provider 管理、套餐额度、流式生成和富文本展示。

## 2. 目录职责

| 目录/文件 | 职责 |
|---|---|
| `src/server.js` | 应用启动壳，负责全局中间件和路由挂载。 |
| `src/routes/` | HTTP 路由编排层；`web-routes.js` 只做聚合，具体页面/接口按 domain 拆到 `src/routes/web/`。 |
| `src/services/` | 业务服务层；角色、会话、LLM、套餐、验证码等核心逻辑都在这里。 |
| `src/lib/` | 基础设施：数据库、Redis、日志。 |
| `src/middleware/` | Express 中间件：请求上下文、鉴权、i18n、错误处理。 |
| `src/views/` | EJS 页面和局部模板。 |
| `src/frontend/public/js/` | 浏览器端页面脚本；线上仍通过 `/public/js/*` 加载。 |
| `src/frontend/public/styles/` | 全站样式源码与构建产物；运行时加载 `/public/styles/site-pages.css`，源码入口是 `site-pages.src.css`。 |
| `public` | 指向 `src/frontend/public` 的兼容软链接，保留旧脚本、CI 和上传路径兼容。 |
| `scripts/` | 初始化、健康检查、烟测、临时 E2E/单测脚本。 |
| `docs/` | 架构、风险、调试和维护文档。 |
| `data/` | 本地 SQLite 数据库目录，生产/开发数据，不应提交。 |
| `logs/` | 运行日志目录，不应提交。 |

## 3. 主要调用链

### 页面请求

`browser -> src/server.js -> middleware(requestContext/i18n/session) -> src/routes/web-routes.js -> service -> db/redis -> renderPage(EJS layout)`

### 聊天流式生成

`src/frontend/public/js/generated/chat.bundle.js -> src/frontend/public/js/chat/controller.js -> POST /chat/:id/message/stream -> createNdjsonResponder -> streamChatReplyToNdjson -> llm-gateway-service -> provider SSE -> NDJSON -> 前端 renderRichContent`

### 当前显示链读取

`renderChatPage/load history -> conversation-service.buildConversationPathView -> recursive CTE path query -> EJS/partial`

### 注册验证码

`register-page.js -> /api/send-email-code 或 /api/send-phone-code -> captcha-service.verifyCaptcha -> verification-service -> email/sms service -> Redis code`

## 4. JS 文件地图

| 文件 | 职责 / 调用说明 |
|---|---|
| `src/backend/app.js` | 楼阁单路由应用装配入口：后端 API / 服务端页面 / 前端静态资源都在同一个 Express app 内完成挂载，外层 Nginx 与 systemd 只需要代理并启动这一条 Node 路由。 |
| `src/backend/csp.js` | 后端 HTTP 安全头配置。前端资源来源在这里统一声明，避免散落在启动入口里。 |
| `src/backend/routes/web-routes.js` | 站点路由注册：公开页、认证、角色、线性聊天、重写与编辑。 |
| `src/backend/routes/web/admin-routes.js` | 管理后台路由聚合器。具体页面/表单路由拆分在 `src/routes/web/admin/`，本文件只保持注册顺序。 |
| `src/backend/routes/web/admin/admin-route-utils.js` | 管理后台路由共享小工具：表单校验错误识别和分页 URL 拼装。 |
| `src/backend/routes/web/admin/character-routes.js` | 管理后台全局角色卡列表、禁用、删除与角色卡关联对话入口路由。 |
| `src/backend/routes/web/admin/conversation-routes.js` | 管理后台全局对话审计、软删除恢复与永久删除路由。 |
| `src/backend/routes/web/admin/dashboard-routes.js` | 管理后台首页路由，展示概览、用户与套餐摘要。 |
| `src/backend/routes/web/admin/font-routes.js` | 管理中心字体管理路由，维护聊天页可选对话显示字体。 |
| `src/backend/routes/web/admin/log-routes.js` | 管理后台日志查询页路由，支持日期、等级、文件、错误类型和函数名筛选。 |
| `src/backend/routes/web/admin/notification-routes.js` | 管理后台通知中心与前台客服通知查询接口。 |
| `src/backend/routes/web/admin/plan-routes.js` | 管理后台套餐列表、新增、更新与删除路由，包含模型权益配置校验。 |
| `src/backend/routes/web/admin/preset-model-routes.js` | Admin preset model catalog routes. |
| `src/backend/routes/web/admin/prompt-routes.js` | 管理后台全局 Prompt 片段预览、创建、排序、更新与删除路由。 |
| `src/backend/routes/web/admin/provider-routes.js` | 管理后台 LLM Provider 列表、新增与更新路由。 |
| `src/backend/routes/web/admin/site-message-routes.js` | 管理后台站内信投递与历史查询路由。 |
| `src/backend/routes/web/admin/support-ticket-routes.js` | 管理后台工单中心路由。 |
| `src/backend/routes/web/admin/user-routes.js` | 管理后台用户角色与套餐调整路由。 |
| `src/backend/routes/web/auth-routes.js` | 认证与个人中心路由聚合器。具体实现拆分在 `src/routes/web/auth/`。 |
| `src/backend/routes/web/auth/client-error-report-routes.js` | 客户端错误诊断上报接口。用于把前端异常与 BUG ID 绑定到 app-error 日志。 |
| `src/backend/routes/web/auth/conversation-management-routes.js` | 用户侧会话管理页：按关键词、角色、状态筛选全部会话，并支持批量归档、恢复、删除。 |
| `src/backend/routes/web/auth/dashboard-routes.js` | 用户控制台路由，汇总角色、会话、套餐和额度快照。 |
| `src/backend/routes/web/auth/profile-routes.js` | 个人资料维护路由，支持用户名、邮箱、手机和密码变更。 |
| `src/backend/routes/web/auth/register-routes.js` | 用户注册提交路由，包含地区、邮箱/手机验证码和默认登录态建立。 |
| `src/backend/routes/web/auth/session-routes.js` | 登录、登出路由，包含 IP 限流和失败原因脱敏日志。 |
| `src/backend/routes/web/auth/site-message-routes.js` | 用户站内信收件箱与实时轮询接口。 |
| `src/backend/routes/web/auth/support-ticket-routes.js` | 用户侧“帮助与反馈”工单路由。 |
| `src/backend/routes/web/auth/verification-routes.js` | 邮箱/手机验证码发送接口，统一在响应后刷新图形验证码以降低重放风险。 |
| `src/backend/routes/web/character-routes.js` | 从 web-routes.js 拆出的路由分组。 |
| `src/backend/routes/web/chat-routes.js` | 聊天路由聚合：页面、发送、重生、编辑、重写、工具。 |
| `src/backend/routes/web/chat-stream-utils.js` | 聊天流式接口的 NDJSON 响应工具：错误文案映射、消息片段渲染、流式行切分与中断兜底。 设计约束： - 只被 web 路由层调用，避免 service 层依赖 Express response。 - `safeWrite` 必须在连接关闭后静默失败，防止客户端断开导致二次异常。 - 用户主动断开但已有部分模型输出时，优先保留已生成内容，避免“写了半天全没了”。 |
| `src/backend/routes/web/chat/edit-routes.js` | 聊天路由子分组。 |
| `src/backend/routes/web/chat/message-routes.js` | 聊天路由子分组。 |
| `src/backend/routes/web/chat/page-routes.js` | 聊天路由子分组。 |
| `src/backend/routes/web/chat/regenerate-routes.js` | 聊天路由子分组。 |
| `src/backend/routes/web/chat/replay-routes.js` | 聊天路由子分组。 |
| `src/backend/routes/web/chat/tool-routes.js` | 聊天路由子分组。 |
| `src/backend/routes/web/public-routes.js` | 从 web-routes.js 拆出的路由分组。 |
| `src/config.js` | 环境变量解析与隐私安全配置摘要。被 server、service、脚本读取。 |
| `src/constants/character-limits.js` | 角色卡字段长度上限与裁剪工具。 |
| `src/frontend/public/js/admin-page.js` | 管理后台页面脚本聚合入口。源码按功能拆在 public/js/admin/，模板仍统一加载本文件。 |
| `src/frontend/public/js/admin/list-filter.js` | Shared client-side filtering for admin list cards. |
| `src/frontend/public/js/admin/model-config.js` | Admin model/provider/plan model selectors and dynamic plan-model rows. |
| `src/frontend/public/js/admin/prompt-blocks.js` | Prompt block ordering, drag/drop and live preview for admin prompts. |
| `src/frontend/public/js/admin/quota-bars.js` | Apply CSS custom-property width values for admin quota bars. |
| `src/frontend/public/js/character-editor-page.js` | 角色编辑页脚本。 实现：额外提示词片段增删拖拽、结构化字段拼接预览。 DEBUG：若预览不刷新，先检查 #prompt-items / #character-prompt-preview 是否存在。 |
| `src/frontend/public/js/chat-page.js` | 兼容占位文件；聊天页实现已拆分到： - /public/js/chat/rich-renderer.js - /public/js/chat/controller.js |
| `src/frontend/public/js/chat/action-stream-submit.js` | 重新生成、从这里重写等消息操作表单的流式提交绑定。 |
| `src/frontend/public/js/chat/bubbles.js` | 聊天页气泡 DOM 创建、临时流式气泡追加与 HTML 替换工具。 |
| `src/frontend/public/js/chat/compose-submit.js` | 主聊天输入框流式提交与 Enter 快捷键绑定。 |
| `src/frontend/public/js/chat/controller.js` | 聊天页轻量入口：装配 DOM 工具、流客户端和各交互子模块。 |
| `src/frontend/public/js/chat/conversation-more-menu.js` | 聊天页顶部“更多”会话操作：页面级居中蒙层。 |
| `src/frontend/public/js/chat/conversation-state.js` | 聊天页 URL leaf、父消息隐藏字段、可见消息计数与旧尾巴清理。 |
| `src/frontend/public/js/chat/dom-utils.js` | 聊天页 DOM 小工具：滚动判断、菜单收起、toast、富文本挂载等。 |
| `src/frontend/public/js/chat/history-loader.js` | 聊天页“查看更早消息”懒加载与滚动位置保持。 |
| `src/frontend/public/js/chat/message-menu.js` | 聊天消息操作菜单：点击消息上的操作按钮后，在页面级居中蒙层中显示菜单。 |
| `src/frontend/public/js/chat/optimize-submit.js` | 润色输入表单的流式提交绑定。 |
| `src/frontend/public/js/chat/rich-renderer.js` | 聊天消息富文本渲染入口。核心实现拆分在 public/js/chat/rich-renderer/。 |
| `src/frontend/public/js/chat/rich-renderer/folds.js` | 聊天富文本折叠块工具。提取 `<think>`/`<thinking>` 以及模型输出中的非富文本自定义标签，转成可折叠详情块。 注意：流式生成阶段默认隐藏折叠内容，最终态再展示，避免未闭合标签导致页面跳动。 |
| `src/frontend/public/js/chat/rich-renderer/formatting.js` | 聊天富文本 Markdown 格式化工具。负责在进入 DOM 净化前，把模型文本转换为受限 HTML：段落、标题、列表、引用、表格、代码块、链接和图片。 注意：本文件只做字符串级 Markdown 转换，不直接写 DOM；输出必须继续交给 sanitizer.js 净化后才能展示。 |
| `src/frontend/public/js/chat/rich-renderer/sanitizer.js` | 聊天富文本 DOM 净化与引用高亮工具。限制模型输出可用标签、属性、URL 协议和自定义 CSS 作用域，避免把未受信内容注入页面。 注意：允许标签白名单见 ALLOWED_TAGS；链接/图片只允许 http(s)，事件属性和行内 style 会被移除，style 标签内容会被作用域化。 |
| `src/frontend/public/js/chat/stream-client.js` | 聊天页 NDJSON 流式请求消费器。 |
| `src/frontend/public/js/chat/streaming-ui.js` | 聊天页流式渲染调度、自动跟随滚动和气泡最终态处理。 |
| `src/frontend/public/js/client-error-reporter.js` | 客户端异常诊断上报。只记录技术排查必要摘要，不采集用户输入正文或聊天内容。 |
| `src/frontend/public/js/conversation-management.js` | 用户会话管理页的批量选择、单条更多菜单与提交保护。 |
| `src/frontend/public/js/csrf.js` | 自动为同源 POST 表单与 fetch 请求附加 CSRF token。 |
| `src/frontend/public/js/error-page.js` | 错误页脚本；当前客服入口由 notification-client 的 data-open-support 委托统一处理。 |
| `src/frontend/public/js/form-guards.js` | CSP 兼容的全局表单保护：替代模板里的 inline onsubmit confirm。 |
| `src/frontend/public/js/generated/admin.bundle.js` | Generated bundle. Do not edit directly; source order is defined in scripts/build-js.js. |
| `src/frontend/public/js/generated/chat.bundle.js` | Generated bundle. Do not edit directly; source order is defined in scripts/build-js.js. |
| `src/frontend/public/js/generated/notification.bundle.js` | Generated bundle. Do not edit directly; source order is defined in scripts/build-js.js. |
| `src/frontend/public/js/i18n-runtime.js` | 浏览器端轻量国际化运行时。 调用说明： - layout.ejs 会把服务端生成的 locale/messages 注入到 window.AI_ROLEPLAY_I18N。 - 页面脚本通过 `window.AI_ROLEPLAY_I18N.t(key, vars)` 获取翻译。 - 若某个 key 没有翻译，直接返回 key；若变量缺失，保留 `{name}` 占位，避免前端崩溃。 |
| `src/frontend/public/js/layout-bootstrap.js` | 全站前端 bootstrap。由 layout 注入 JSON 数据，本文件负责挂到 window。 |
| `src/frontend/public/js/live-reload-client.js` | Development live reload client. CSS changes swap stylesheets; JS/EJS changes reload the page. |
| `src/frontend/public/js/notification-client.js` | 前台站内通知与客服入口展示。调用说明：layout 注入 bootstrap 后自动显示，聊天错误可触发 support 模式。 |
| `src/frontend/public/js/notification/markdown-renderer.js` | 前台通知 Markdown 降级渲染工具；服务端 bodyHtml 优先，本文件只在缺少 bodyHtml 时使用。 |
| `src/frontend/public/js/profile-page.js` | 个人资料页验证码刷新、邮箱验证码和短信验证码发送交互。 |
| `src/frontend/public/js/quota-bars.js` | 将 data-width 百分比应用到额度条，避免 inline style 违反 CSP。 |
| `src/frontend/public/js/register-config.js` | 注册页认证配置 bootstrap，避免 inline script 违反 CSP。 |
| `src/frontend/public/js/register-page.js` | 注册页脚本。 实现：国内/海外注册模式切换、图形验证码刷新、邮箱/短信验证码发送。 DEBUG：若验证码流程异常，优先检查 /api/captcha、/api/send-email-code、/api/send-phone-code 返回体。 |
| `src/frontend/public/js/site-message-client.js` | 站内信与工单未读状态实时轮询与轻量提醒。 |
| `src/frontend/public/js/support-ticket-prefill.js` | 帮助与反馈页 BUG 自动工单草稿增强：提交前补充面向客服排查的设备环境摘要，避免暴露内部技术细节。 |
| `src/frontend/public/js/tag-input.js` | 可复用标签输入增强：逗号/回车生成标签 chip，保留原始 input 提交兼容。 |
| `src/frontend/public/vendor/ct4.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/frontend/public/vendor/numberAuth-web-sdk.js` | ******************Tabs start************************ |
| `src/i18n.js` | 服务端/客户端共用国际化词典与 HTML 文本翻译工具。被 i18n 中间件和渲染层调用。 |
| `src/i18n/messages.en.js` | English UI translations for server-rendered pages and browser scripts. |
| `src/i18n/messages.zh-CN.js` | 中文界面文案词典，供服务端页面和前端脚本共享。 |
| `src/i18n/messages.zh-TW.js` | 繁體中文界面文案詞典，供服務端頁面和前端腳本共享。 |
| `src/lib/db-sqlite-schema.js` | SQLite 初始化 schema 与种子数据，供 db.js 首次创建本地库时调用。 |
| `src/lib/db.js` | 数据库抽象层，MySQL 优先、SQLite 兜底，提供 query/withTransaction。所有 service 的 DB 入口。 |
| `src/lib/logger.js` | 统一结构化日志输出，支持 LOG_LEVEL 过滤和 DEBUG 开关。所有后端模块应通过它写日志。 |
| `src/lib/redis.js` | Redis 客户端与内存降级实现，供 session、验证码、缓存、限流使用。 |
| `src/lib/sqlite-schema/characters-conversations.js` | 角色、互动事件、会话与消息表结构。 |
| `src/lib/sqlite-schema/entitlements.js` | SQLite schema for long-term entitlement ledger tables. |
| `src/lib/sqlite-schema/fonts.js` | SQLite 字体管理表结构。 |
| `src/lib/sqlite-schema/llm.js` | LLM 提供商、任务队列与用量日志 SQLite 结构。 |
| `src/lib/sqlite-schema/plans.js` | 套餐表结构与模型权益字段补列。 |
| `src/lib/sqlite-schema/prompts-notifications.js` | 系统提示词片段、站内通知与客服入口表结构。 |
| `src/lib/sqlite-schema/seed.js` | 默认套餐、默认 LLM provider 与旧套餐模型权益回填。 |
| `src/lib/sqlite-schema/site-messages.js` | 站内信与收件人状态表结构。 |
| `src/lib/sqlite-schema/subscriptions.js` | 用户订阅表结构与用户状态索引。 |
| `src/lib/sqlite-schema/support-tickets.js` | 帮助与反馈工单表结构。 |
| `src/lib/sqlite-schema/users.js` | 用户表结构、public_id 补列与历史用户 public_id 回填。 |
| `src/lib/url-safety.js` | 外部服务 URL 安全校验，避免 Provider Base URL 被用于 SSRF/内网探测。 |
| `src/lib/user-public-id.js` | 用户公开唯一 ID 生成工具。公开 ID 从三位起步，无固定上限。 |
| `src/middleware/auth.js` | 登录/管理员鉴权中间件，保护 dashboard/admin/chat 等页面。 |
| `src/middleware/csrf.js` | 基于 session 的轻量 CSRF 防护。优先校验 token；为避免上线时旧页面脚本瞬断，允许同源 Origin/Referer 兜底。 |
| `src/middleware/error-handler.js` | 全局错误转译与错误页渲染，避免向页面泄露堆栈。 |
| `src/middleware/i18n.js` | 根据 query/cookie/Accept-Language 解析语言，并向 req/res.locals 注入 t()。 |
| `src/middleware/request-context.js` | 为每个请求注入 requestId/currentUser，后续日志和错误页用它串联。 |
| `src/middleware/request-rate-limits.js` | Express rate-limit middleware for sensitive write/auth routes. These guards complement the Redis-backed business limits so static analysis and production traffic both see an explicit per-route throttle before handlers run. |
| `src/server-helpers.js` | 路由公共辅助：页面渲染、参数解析、账号脱敏、聊天页 view model、NDJSON 输出。被 web-routes.js 调用。 |
| `src/server-helpers/assets.js` | 前端静态资源版本与 URL 生成。模板不再手写 ?v=，统一通过 assetUrl/assetVersion 管理缓存失效。 |
| `src/server-helpers/character-prompt-profile.js` | 角色 Prompt Profile 表单与存储格式转换，供角色编辑页和路由层复用。 |
| `src/server-helpers/chat-view.js` | 聊天页 view model、对话标题和会话加载辅助。保持路由层薄一点，避免把页面状态散落到各聊天子路由。 |
| `src/server-helpers/navigation.js` | Central navigation definitions for shared layout/admin pages. |
| `src/server-helpers/ndjson.js` | NDJSON 流响应基础工具。只负责 Express response 头和单包写入，不包含聊天业务语义。 |
| `src/server-helpers/notification-page-scopes.js` | 站内通知“显示页面”范围注册表。新增前台/后台页面时优先在这里登记，避免模板、校验和渲染推断各自写死。 |
| `src/server-helpers/parsing.js` | 路由层参数解析与基础账号格式校验。外部输入必须显式校验，避免 `Number(...) \|\| 0` 把非法值静默吞掉。 |
| `src/server-helpers/rendering.js` | EJS 页面渲染、默认 meta 与通用提示页封装。 |
| `src/server-helpers/request-meta.js` | 请求来源与账号标识脱敏工具。日志只记录可排障信息，不写入完整邮箱/手机号/密码等敏感值。 |
| `src/server-helpers/view-models.js` | Shared view model helpers so pages render dates, numbers, roles, statuses and JSON responses consistently. |
| `src/server.js` | Express 启动入口：等待 DB/Redis、装配全局中间件、注册路由、启动监听。调用链起点。 |
| `src/services/admin-character-service.js` | 管理后台全局角色卡查询、禁用、删除与关联对话入口服务。 |
| `src/services/admin-character/detail.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/admin-character/utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/admin-conversation-service.js` | 管理后台全局对话记录查询服务。 调用说明： - `src/routes/web-routes.js` 的 `/admin/conversations` 调用 `listAdminConversations()` 渲染全局会话列表。 - `src/routes/web-routes.js` 的 `/admin/conversations/:id` 调用 `getAdminConversationDetail()` 查看单条会话完整消息。 - 支持按用户、角色卡、日期和删除状态筛选；后台可以恢复或永久删除软删除数据。 |
| `src/services/admin-conversation/detail.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/admin-conversation/utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/admin-service.js` | 后台首页聚合查询：用户套餐、Provider 列表、概览统计。 |
| `src/services/admin/user-quota-snapshots.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/ai-service.js` | 旧版直连 OpenAI 兼容接口服务；新路径优先使用 llm-gateway-service。 |
| `src/services/ai/provider-client.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/aliyun-sms-service.js` | 阿里云短信验证码发送封装。被 verification-service 调用。 |
| `src/services/captcha-service.js` | 图形验证码生成、刷新、读取与校验。依赖 Redis/内存缓存。 |
| `src/services/character-service.js` | 角色 CRUD 与可见性控制。被首页、dashboard、角色编辑和开聊流程调用。 |
| `src/services/character-social-service.js` | 公开角色点赞、评论、使用量与热度统计服务。 |
| `src/services/character-tag-service.js` | 角色多标签服务：标签归一化、创建、关联、公开筛选辅助。 |
| `src/services/character/mysql-schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/character/public-character-cache.js` | 公开角色页/首页推荐的 Redis 版本化缓存。通过递增版本号批量失效，避免 Redis KEYS/SCAN 依赖。 |
| `src/services/character/public-character-service.js` | 公共角色大厅、首页推荐与公开详情查询。 |
| `src/services/character/schema-service.js` | 角色相关表结构的启动期自修复。 |
| `src/services/character/sqlite-schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/conversation-service.js` | 会话/消息兼容门面：保留原导出 API，内部编排 conversation/cache、validators、message-view、path-repository 等子模块，避免旧调用方改 require 路径。 |
| `src/services/conversation/branch-service.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/conversation/cache.js` | 会话缓存封装：消息列表、消息数量缓存读写和会话显示链缓存失效；由 conversation-service 调用。 |
| `src/services/conversation/clone-service.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/conversation/delete-service.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/conversation/message-repository.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/conversation/message-view.js` | 会话消息视图层纯函数：metadata 解析、think 标签清理和链路构建。 |
| `src/services/conversation/path-repository.js` | 使用递归查询读取当前会话从叶子消息到根消息的显示链。 |
| `src/services/conversation/user-conversation-list.js` | User-facing conversation list, filters, pagination, previews and batch status actions. |
| `src/services/conversation/validators.js` | 会话输入校验工具：规范化 messages.prompt_kind 写库值，兼容旧 chat 值并回落 normal。 |
| `src/services/email-service.js` | Resend 邮件验证码发送封装。被 verification-service 调用。 |
| `src/services/email-template-service.js` | Branded HTML email templates for verification messages. |
| `src/services/entitlement-ledger-service.js` | Long-term entitlement ledger: plan instances, quota accounts, grants, effective snapshots, and usage consumption. |
| `src/services/entitlements/accounts.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/entitlements/consumption.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/entitlements/effective-snapshot.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/entitlements/grants.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/entitlements/snapshot.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/entitlements/utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/font-service.js` | 管理对话显示字体：后台 CRUD、用户偏好选择、布局加载字体样式表。 |
| `src/services/fonts/schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/fonts/utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/live-reload-service.js` | 开发环境热刷新服务。轮询 CSS/JS/EJS 指纹，源码变化时触发构建脚本并通过 SSE 通知浏览器刷新资源。 注意：仅在 LIVE_RELOAD_ENABLED=true 时启动；生产应保持关闭。构建脚本通过 execFile 调用固定本地脚本路径，不接受用户输入。 |
| `src/services/llm-gateway-service.js` | LLM 网关核心：Provider 选择、额度校验、上下文裁剪、队列、流式解析、用量记录。 |
| `src/services/llm-gateway/content-utils.js` | LLM 响应内容、token 粗估和上下文裁剪工具。 |
| `src/services/llm-gateway/job-finalizer.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/llm-gateway/optimize-input.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/llm-gateway/priority-queue.js` | LLM 全局并发与优先级队列。 |
| `src/services/llm-gateway/prompt-builder.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/llm-gateway/provider-client-utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/llm-gateway/provider-client.js` | OpenAI-compatible provider 调用与 SSE 流解析。 |
| `src/services/llm-provider-service.js` | 后台 Provider 管理、模型列表拉取、模型模式配置校验。 |
| `src/services/llm-provider/utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/llm-usage-service.js` | LLM job 与 usage log 写入。被网关成功/失败收尾逻辑调用。 |
| `src/services/log-service.js` | 后台日志查询与按日写入服务。 调用说明： - `src/lib/logger.js` 调用 `appendDailyLog()`，把运行日志拆成 `logs/app-YYYY-MM-DD.log`、`logs/app-error-YYYY-MM-DD.log`、`logs/access-YYYY-MM-DD.log`。 - `src/routes/web-routes.js` 的 `/admin/logs` 调用 `listLogEntries()`，解析旧日志和新日志，提供日期、等级、文件、错误类型、函数名筛选与分页。 - 本服务只读写 `logs/` 目录，不碰业务数据库，也不记录敏感请求正文。 |
| `src/services/logs/bug-context.js` | 为指定 BUG ID 追加同 IP/用户/路径的邻近日志，避免管理员打开 /admin/logs 时只看到二次报错。 这里保持纯函数与本地时间格式化，避免和 log-service 互相 require 造成循环依赖。 |
| `src/services/logs/parser.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/markdown-service.js` | Small safe Markdown renderer for notifications and site messages. It escapes raw HTML and only emits a constrained tag set. |
| `src/services/model-entitlement-service.js` | Plan-specific model entitlement normalization, persistence helpers, and quota multiplier math. |
| `src/services/model-form-service.js` | Parse admin form fields for plan model entitlements. |
| `src/services/notification-service.js` | 站内通知与客服入口配置服务。调用说明：管理后台维护通知规则与客服入口外部资源，布局与聊天页通过公开接口读取当前用户可见通知。 |
| `src/services/notifications/schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/notifications/utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/notifications/visibility.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/password-service.js` | bcrypt 密码 hash/verify。被注册、登录、改密码使用。 |
| `src/services/phone-auth-service.js` | 国内手机号一键认证占位/封装。被注册流程调用。 |
| `src/services/plan-model-validation-service.js` | Server-side validation for plan model entitlements against configured providers. |
| `src/services/plan-service.js` | 套餐、订阅、额度快照与额度断言。被后台和 LLM 网关调用。 |
| `src/services/plan/crud.js` | 套餐 CRUD 与默认套餐切换逻辑，保留原 SQL 行为。 |
| `src/services/plan/hydration.js` | 套餐模型权益 JSON 的解析、默认模型兜底与列表展示字段补齐。 |
| `src/services/plan/normalizer.js` | 套餐载荷归一化与数值字段强校验，避免后台表单脏值进入服务层。 |
| `src/services/plan/subscriptions.js` | 用户套餐订阅、用量统计、配额断言和套餐模型选项。 |
| `src/services/plan/usage-window.js` | 根据数据库类型和套餐周期生成用量统计时间窗口 SQL。 |
| `src/services/preset-model-service.js` | Admin-managed preset model catalog used by plans. |
| `src/services/prompt-engineering-service.js` | 全局提示词片段、角色提示词结构、运行时变量模板和最终 system prompt 拼装。 |
| `src/services/prompt-engineering/prompt-compose.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/rate-limit-service.js` | 基于 Redis/内存 incr+expire 的轻量限流。被登录/注册/验证码调用。 |
| `src/services/site-message-service.js` | 站内信服务：管理员批量投递、用户收件箱、未读轮询与已读状态。 |
| `src/services/site-messages/schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/site-messages/utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/support-ticket-service.js` | 帮助与反馈工单服务：用户提交、追加、关闭、评分；管理员筛选、回复、备注、指派与状态流转。 |
| `src/services/support-tickets/admin-actions.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/support-tickets/constants.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/support-tickets/payloads.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/support-tickets/schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/support-tickets/user-actions.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/support-tickets/utils.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/tavern-card-import-service.js` | Public facade for SillyTavern/TavernAI character card import. |
| `src/services/tavern-import/avatar-storage.js` | Avatar preview and storage helpers for Tavern card imports. |
| `src/services/tavern-import/card-payload.js` | Normalize Tavern card JSON into Louge character fields and prompt items. |
| `src/services/tavern-import/confirm-import.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/tavern-import/confirm-payload.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/tavern-import/constants.js` | Shared limits and constants for Tavern card import. |
| `src/services/tavern-import/png-parser.js` | PNG metadata extraction for SillyTavern/TavernAI cards. |
| `src/services/tavern-import/preview-store.js` | Disk-backed temporary preview storage for Tavern imports. |
| `src/services/tavern-import/text-utils.js` | Text normalization helpers for Tavern card import. |
| `src/services/tavern-import/world-book.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/upload-service.js` | 角色卡头像与对话背景图上传处理。只接受小尺寸常见图片，保存到 public/uploads/characters。 |
| `src/services/user-service.js` | 用户创建、登录查询、资料更新、角色更新。 |
| `src/services/users/create-user.js` | 创建新用户，并在同一事务内为其分配默认套餐。 若当前无默认套餐，事务回滚并抛出错误，避免产生"无套餐"的脏数据。 @param {object} options @param {string} options.username        用户名（唯一） @param {string} options.passwordHash    bcrypt 密码哈希 @param {string\|null} [options.email]    邮箱（可选） @param {string\|null} [options.phone]    手机号（可选） @param {string} [options.countryType]   'domestic' \| 'international'，默认 'domestic' @param {0\|1} [options.emailVerified]    邮箱已验证标记，默认 0 @param {0\|1} [options.phoneVerified]    手机号已验证标记，默认 0 @param {string} [options.role]          初始角色，默认 'user' @param {string} [options.status]        初始状态，默认 'active' @returns {Promise<number>} 新用户 ID @throws {Error} 用户名/邮箱/手机号重复（数据库唯一索引冲突） @throws {Error} 'Default plan is not configured'（无默认套餐） |
| `src/services/users/preferences.js` | 待补充：该文件缺少明确文件头说明。 |
| `src/services/verification-service.js` | 邮箱/手机验证码签发与验证编排。调用 email/sms/rate-limit/captcha。 |
| `public/js/admin-page.js` | 管理后台页面脚本聚合入口。源码按功能拆在 public/js/admin/，模板仍统一加载本文件。 |
| `public/js/admin/list-filter.js` | 后台列表客户端筛选源码。 |
| `public/js/admin/model-config.js` | 后台模型与套餐模型表单交互源码。 |
| `public/js/admin/prompt-blocks.js` | Prompt 片段排序、拖拽和预览源码。 |
| `public/js/admin/quota-bars.js` | 后台额度条宽度源码。 |
| `public/js/character-editor-page.js` | 角色编辑器动态字段：提示词条目增删、排序、预览。 |
| `public/js/chat-page.js` | 聊天页兼容入口：保留历史文件名，实际聊天逻辑已拆到 public/js/chat/ 并由 build-js 生成 chat.bundle.js。 |
| `public/js/chat/action-stream-submit.js` | 重新生成、从这里重写等消息操作表单的流式提交绑定。 |
| `public/js/chat/bubbles.js` | 聊天页气泡 DOM 创建、临时流式气泡追加与 HTML 替换工具。 |
| `public/js/chat/compose-submit.js` | 主聊天输入框流式提交与 Enter 快捷键绑定。 |
| `public/js/chat/controller.js` | 聊天页前端装配入口：初始化 DOM 工具、状态管理、流式 UI、表单提交、历史加载和消息操作。 |
| `public/js/chat/conversation-more-menu.js` | 聊天页顶部“更多”会话操作：页面级居中蒙层。 |
| `public/js/chat/conversation-state.js` | 聊天页 URL leaf、父消息隐藏字段、可见消息计数与旧尾巴清理。 |
| `public/js/chat/dom-utils.js` | 聊天页 DOM 小工具：滚动判断、菜单收起、toast、富文本挂载等。 |
| `public/js/chat/history-loader.js` | 聊天页“查看更早消息”懒加载与滚动位置保持。 |
| `public/js/chat/message-menu.js` | 聊天消息操作菜单：点击消息上的操作按钮后，在页面级居中蒙层中显示菜单。 |
| `public/js/chat/optimize-submit.js` | 润色输入表单的流式提交绑定。 |
| `public/js/chat/rich-renderer.js` | 聊天消息富文本渲染入口。核心实现拆分在 public/js/chat/rich-renderer/。 |
| `public/js/chat/rich-renderer/folds.js` | 聊天富文本折叠块工具：收集 think/thinking/reasoning 等可折叠内容并生成展示 DOM。 |
| `public/js/chat/rich-renderer/formatting.js` | 聊天富文本格式化工具：Markdown 行规整、表格解析、引用高亮和 streaming 分段。 |
| `public/js/chat/rich-renderer/sanitizer.js` | 聊天富文本安全净化工具：限制 HTML 标签、属性、URL 和 CSS，避免消息内容注入危险 DOM。 |
| `public/js/chat/stream-client.js` | 聊天页 NDJSON 流式请求消费器。 |
| `public/js/chat/streaming-ui.js` | 聊天页流式渲染调度、自动跟随滚动和气泡最终态处理。 |
| `public/js/client-error-reporter.js` | 客户端异常诊断上报。只记录技术排查必要摘要，不采集用户输入正文或聊天内容。 |
| `public/js/conversation-management.js` | 用户会话管理页的批量选择、单条更多菜单与提交保护。 |
| `public/js/csrf.js` | 自动为同源 POST 表单与 fetch 请求附加 CSRF token。 |
| `public/js/error-page.js` | 错误页脚本；当前客服入口由 notification-client 的 data-open-support 委托统一处理。 |
| `public/js/form-guards.js` | CSP 兼容的全局表单保护：替代模板里的 inline onsubmit confirm。 |
| `public/js/generated/admin.bundle.js` | 后台交互聚合包：套餐字段切换、Prompt 片段排序/预览、后台列表过滤。 |
| `public/js/generated/chat.bundle.js` | Generated bundle. Do not edit directly; source order is defined in scripts/build-js.js. |
| `public/js/generated/notification.bundle.js` | Generated bundle. Do not edit directly; source order is defined in scripts/build-js.js. |
| `public/js/i18n-runtime.js` | 浏览器端轻量 t() 翻译函数，供页面脚本复用。 |
| `public/js/layout-bootstrap.js` | 全站前端 bootstrap。由 layout 注入 JSON 数据，本文件负责挂到 window。 |
| `public/js/live-reload-client.js` | Development live reload client. CSS changes swap stylesheets; JS/EJS changes reload the page. |
| `public/js/notification-client.js` | 前台站内通知与客服入口控制器：展示 modal/toast/banner、showOnce 记录、客服拉取，并暴露 window.LougeNotifications。 |
| `public/js/notification/markdown-renderer.js` | 前台通知 Markdown 降级渲染工具：服务端 bodyHtml 优先，本模块只在缺少 bodyHtml 时兜底渲染。 |
| `public/js/profile-page.js` | 个人资料页验证码刷新、邮箱验证码和短信验证码发送交互。 |
| `public/js/quota-bars.js` | 将 data-width 百分比应用到额度条，避免 inline style 违反 CSP。 |
| `public/js/register-config.js` | 注册页认证配置 bootstrap，避免 inline script 违反 CSP。 |
| `public/js/register-page.js` | 注册页交互：国家/地区切换、验证码刷新、邮箱/手机验证码发送。 |
| `public/js/site-message-client.js` | 站内信与工单未读状态实时轮询与轻量提醒。 |
| `public/js/support-ticket-prefill.js` | 帮助与反馈页 BUG 自动工单草稿增强：提交前补充面向客服排查的设备环境摘要，避免暴露内部技术细节。 |
| `public/js/tag-input.js` | 可复用标签输入增强：逗号/回车生成标签 chip，保留原始 input 提交兼容。 |
| `scripts/backfill-character-stats.js` | 从明细表回填 characters 上的公开统计缓存字段，供列表/首页快速排序。 |
| `scripts/build-css.js` | 将 public/styles/site-pages.src.css 中的本地 @import 递归内联到 site-pages.css，减少首屏 CSS 串行请求。 |
| `scripts/build-js.js` | 生成前端 JS 合并包，减少关键页面请求瀑布；源码按页面/功能拆分，模板加载 generated bundle。 |
| `scripts/check-i18n-completeness.js` | 检查楼阁项目 i18n 词典是否覆盖已登记 key，并扫描页面/前端脚本残留中文文案，帮助持续补全国际化。 调用说明：npm run i18n:check。脚本只读文件，发现缺失时以非 0 退出。 |
| `scripts/ci/check-biome-presence.js` | CI guard: only run Biome when project config and dependency are present. |
| `scripts/ci/check-pack-static.js` | Validate npm pack contents statically. Does not call servers or upstream services. |
| `scripts/ci/check-static-assets.js` | Static asset CI guard for Louge. Read-only, no server calls. |
| `scripts/ci/risk-report.js` | Generate a static PR/revision risk report from changed file paths. |
| `scripts/cron-entitlement-maintenance.js` | 权益账本定期维护：到期标记、周期重置、自动续费、默认套餐回落。 设计为通过 cron 调用，每日执行一次即可。 |
| `scripts/full-flow-e2e.js` | 全流程 E2E 测试脚本：创建临时用户/角色/会话，验证当前显示链、LLM 流式、后台查询、日志和删除保护，结束后清理测试数据。 |
| `scripts/grant-admin.js` | 手动授予管理员权限。只允许本机显式执行，不走隐式自动提权。 用法：node scripts/grant-admin.js <username> |
| `scripts/health-check.js` | 基础健康检查：配置、数据库、Redis、公开 HTTP 页面。 |
| `scripts/import-curated-tavern-cards-2026-05-02.js` | Curated Louge-ready Tavern-style role cards from the 2026-05-02 request. |
| `scripts/init-db.js` | 数据库初始化脚本。根据当前配置自动选择初始化策略： MySQL 模式（DATABASE_URL 已设置）： - 使用 DATABASE_ADMIN_URL 创建数据库（若不存在） - 创建全部业务表并补全历史缺失字段/索引（幂等，可反复执行） - 写入默认套餐与 LLM 提供商种子数据 SQLite 模式（DATABASE_URL 未设置）： - 表结构由 db.js 在首次连接时自动初始化，此脚本无需额外操作 - 数据库文件路径：<项目根>/data/local.db 使用方式： npm run db:init 或 node scripts/init-db.js |
| `scripts/init-db/character-chat-schema.js` | MySQL 角色、标签、Tavern 导入、会话与消息相关表结构初始化。函数均为幂等补表/补列/补索引工具，由 scripts/init-db.js 调用。 |
| `scripts/init-db/chat-schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `scripts/init-db/core-schema.js` | MySQL 用户、套餐、Provider、通知、站内信等核心表结构初始化。新增核心业务字段时优先同步本文件。 |
| `scripts/init-db/entitlement-schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `scripts/init-db/helpers.js` | MySQL schema 维护辅助函数，封装 ensureColumn/ensureIndex/ensureUniqueIndex 等幂等 ALTER 操作。 |
| `scripts/init-db/messaging-provider-schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `scripts/init-db/migrations.js` | 数据库历史迁移补丁：用户 public_id 回填、套餐模型配置迁移到 preset_models 等。由 db:init 在建表后执行。 |
| `scripts/init-db/provider-schema.js` | 待补充：该文件缺少明确文件头说明。 |
| `scripts/init-db/seeds.js` | 默认种子数据写入：初始套餐、旧 OpenAI-compatible Provider 兜底配置与套餐模型 JSON 回填。 |
| `scripts/init-db/utils.js` | db:init 专用工具函数：数据库名解析、标识符转义、API Key 脱敏、模型 key/label 规整与随机数字生成。 |
| `scripts/security-audit.js` | Lightweight production risk audit for configuration, dependency, and source-level guardrails. |
| `scripts/smoke-test.js` | 生产冒烟检查：只做只读探测，不写业务数据。 |
| `scripts/test-admin-conversations.js` | 后台全局对话记录查询冒烟测试。调用说明：`npm run admin-conversations:test`，验证服务查询、筛选和 EJS 模板渲染。 |
| `scripts/test-admin-logs-route.js` | 管理后台日志页模板冒烟测试。调用说明：`npm run admin-logs:test`，验证日志查询结果能正常渲染为后台 UI。 |
| `scripts/test-admin-users-page.js` | Smoke test for admin user management cards, quota snapshots and page render. |
| `scripts/test-character-delete-service.js` | 回归验证用户侧角色删除：无对话角色可删除，有对话角色受保护，图片清理函数引用可用。 |
| `scripts/test-character-tags.js` | Regression tests for character tag normalization and Simplified/Traditional Chinese search compatibility. |
| `scripts/test-chat-rich-markdown.js` | Smoke test for the browser chat Markdown renderer. |
| `scripts/test-conversation-service.js` | Conversation service regression tests for linear chat refactor behavior. |
| `scripts/test-error-handler.js` | 验证全局错误映射与错误页客服提示渲染，覆盖大文本表单导致的 413 降级场景。 |
| `scripts/test-log-service.js` | 日志解析服务冒烟测试。调用说明：`npm run logs:test`，用于确认后台日志分页/筛选基础逻辑可用。 |
| `scripts/test-markdown-service.js` | Smoke test for safe Markdown rendering in notifications and site mail. |
| `scripts/test-model-entitlements.js` | Focused tests for plan model entitlement normalization and admin form parsing. |
| `scripts/test-prompt-route.js` | Prompt 路由/LLM 网关的轻量单元测试。 调用说明： - `npm run test:prompt-route` 执行。 - 通过 monkey patch Module._load 隔离外部依赖，只验证 prompt 构造与路由调用契约。 |
| `scripts/test-prompt-template.js` | 覆盖楼阁/Tavern 常见运行时占位符解析。 |
| `scripts/test-quote-highlighting.js` | Smoke test for chat quote highlighting match collection. |
| `scripts/test-render-pages.js` | EJS 页面拆分后的渲染冒烟测试，覆盖曾因 include 局部变量丢失而报错的页面。 |
| `scripts/test-site-message-service.js` | Regression checks for global site messages, revoke behavior, and admin history counts. |
| `scripts/test-tavern-import-tags-nsfw.js` | 覆盖酒馆卡解析/导入、标签 AND/OR、NSFW 隐藏、世界书压平与 PNG 图片不导入头像的回归测试。 |
| `scripts/test-think-parser.js` | 最小回归测试：验证 think/reasoning 解析与展示规则的关键正则行为。 |
| `scripts/test-user-conversation-management.js` | Regression tests for user-side conversation management filters and batch actions. |
| `scripts/tmp-stream-e2e.js` | 临时流式聊天 E2E 调试脚本。 调用说明： - 手动运行 `node scripts/tmp-stream-e2e.js`。 - 会使用 .env 中 APP_URL/DATABASE_URL，登录固定测试用户并请求流式接口。 - 这是排查聊天 NDJSON/最终落库问题的临时脚本，不应放进生产定时任务。 |
| `scripts/update-docs-debug.js` | 一次性维护脚本：为 ai-roleplay-site 生成/刷新项目梳理文档、注释索引与调试说明。 使用场景： - 大规模代码梳理时，避免手工复制每个函数/文件说明。 - 新增 JS/EJS/CSS 文件后，可重新运行本脚本同步 docs/PROJECT_MAP.md 与 docs/FUNCTION_REFERENCE.md。 调用方式： node scripts/update-docs-debug.js 注意： - 该脚本只写 Markdown 文档，不改业务代码。 - 不读取 .env，不输出任何密钥。 |
| `scripts/version-check.js` | Validate project version metadata before release/tagging. |

## 5. EJS 模板地图

| 文件 | 职责 / 调用说明 |
|---|---|
| `src/views/admin-character-detail.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-character-import.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-characters.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-conversation-detail.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-conversations.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-fonts.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-logs.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-models.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-notifications.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-plans.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-prompts.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-providers.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-site-messages.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-support-ticket-detail.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-support-tickets.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-user-detail.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin-users.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/admin.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/character-new.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/chat.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/conversations.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/dashboard.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/error.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/home.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/layout.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/login.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/message.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-detail/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-detail/section-2.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-detail/section-3.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-detail/section-4.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-detail/section-5.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-detail/section-6.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-import/header.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-import/preview.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-import/recent-batches.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-import/result.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-import/scripts.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-character-import/upload.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-characters/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-characters/section-2.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-characters/section-3.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-hero.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-logs/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-logs/section-2.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-notifications/create-form.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-notifications/list.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-notifications/notification-item.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-notifications/support-entry.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-plans/create-form.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-plans/hero.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-plans/main.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-plans/plan-item.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-providers/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-providers/section-2.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-subnav.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-support-ticket-detail/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-support-ticket-detail/section-2.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-support-ticket-detail/section-3.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-support-ticket-detail/section-4.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-support-ticket-detail/section-5.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-user-detail/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-user-detail/section-2.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-user-detail/section-3.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-user-detail/section-4.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-user-detail/section-5.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-users/hero.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-users/main.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/admin-users/user-card.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/character-new/basic-fields.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/character-new/header.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/character-new/prompt-fields.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/character-new/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/chat-message.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/chat/compose.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/chat/head.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/chat/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/chat/sidebar.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/chat/transcript.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/conversations/filter-form.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/conversations/hero.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/conversations/list-panel.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/dashboard/commands.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/dashboard/hero.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/dashboard/main-content.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/dashboard/side-content.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/dashboard/stats.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/profile/account.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/profile/contacts.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/profile/font.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/profile/hero.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/profile/preferences.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/profile/security.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/profile/sidebar.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/public-characters/section-1.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/partials/public-characters/section-2.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/profile.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/public-character-detail.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/public-characters.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/register.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/site-messages.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/support-ticket-detail.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |
| `src/views/support-tickets.ejs` | EJS 页面/局部模板；由 `renderPage` 或 `ejs.renderFile` 渲染，具体入口见路由表。 |

## 6. 样式文件地图

| 文件 | 职责 / 调用说明 |
|---|---|
| `public/styles/README.md` | 样式架构与模块拆分说明。 |
| `public/styles/shared-feedback.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages.css` | CSS 构建产物，运行时由 layout 加载；不要直接手工修改。 |
| `public/styles/site-pages.src.css` | CSS 源码入口，维护本地 @import 顺序；修改模块后运行 `npm run build:css`。 |
| `public/styles/site-pages/00-core.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/01-typography.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/02-forms.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/03-surfaces.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/10-home.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/11-home-polish.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/12-public-characters.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/27-tags.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/28-font-management.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/29-support-tickets.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/30-character-editor.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/31-character-polish.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/40-dashboard.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/41-dashboard-polish.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/42-dashboard-sections.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/43-dashboard-responsive.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/44-conversation-management.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/50-chat.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/52-rich-content.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/54-message-action-modal.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/55-chat-branch-switcher.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/60-auth.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/61-register.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/70-shared-utilities.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/90-profile.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/91-profile-polish.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/96-warm-deepspace-ui.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/97-button-system.css` | 样式资源；运行时通过 `public/styles/site-pages.css` 或独立页面样式引入。 |
| `public/styles/site-pages/admin/00-core.css` | 后台样式子模块，由后台入口样式聚合。 |
| `public/styles/site-pages/admin/05-polish.css` | 后台样式子模块，由后台入口样式聚合。 |
| `public/styles/site-pages/admin/10-lists-forms.css` | 后台样式子模块，由后台入口样式聚合。 |
| `public/styles/site-pages/admin/20-config.css` | 后台样式子模块，由后台入口样式聚合。 |
| `public/styles/site-pages/admin/25-import.css` | 后台样式子模块，由后台入口样式聚合。 |
| `public/styles/site-pages/admin/30-audit.css` | 后台样式子模块，由后台入口样式聚合。 |
| `public/styles/site-pages/admin/40-plans-responsive.css` | 后台样式子模块，由后台入口样式聚合。 |
| `public/styles/site-pages/admin/50-users-permissions.css` | 后台样式子模块，由后台入口样式聚合。 |
| `public/styles/site-pages/chat-polish/00-base.css` | 聊天视觉增强子模块，由 chat polish 入口聚合。 |
| `public/styles/site-pages/chat-polish/10-linear-layout.css` | 聊天视觉增强子模块，由 chat polish 入口聚合。 |
| `public/styles/site-pages/chat-polish/20-message-actions.css` | 聊天视觉增强子模块，由 chat polish 入口聚合。 |
| `public/styles/site-pages/chat-polish/30-header-menu-compose.css` | 聊天视觉增强子模块，由 chat polish 入口聚合。 |
| `public/styles/site-pages/chat-polish/40-responsive-toast.css` | 聊天视觉增强子模块，由 chat polish 入口聚合。 |
| `public/styles/site-pages/chat-polish/50-streaming.css` | 聊天视觉增强子模块，由 chat polish 入口聚合。 |
| `public/styles/site-pages/chat-polish/60-background-compat.css` | 聊天视觉增强子模块，由 chat polish 入口聚合。 |
| `public/styles/site-pages/notifications/00-overlay.css` | 通知/客服/站内信样式子模块，由 `25-notifications.css` 聚合。 |
| `public/styles/site-pages/notifications/10-inline.css` | 通知/客服/站内信样式子模块，由 `25-notifications.css` 聚合。 |
| `public/styles/site-pages/notifications/20-admin-notifications.css` | 通知/客服/站内信样式子模块，由 `25-notifications.css` 聚合。 |
| `public/styles/site-pages/notifications/25-responsive.css` | 通知/客服/站内信样式子模块，由 `25-notifications.css` 聚合。 |
| `public/styles/site-pages/notifications/30-support-admin.css` | 通知/客服/站内信样式子模块，由 `25-notifications.css` 聚合。 |
| `public/styles/site-pages/notifications/40-site-messages.css` | 通知/客服/站内信样式子模块，由 `25-notifications.css` 聚合。 |
| `public/styles/site-pages/notifications/50-markdown-body.css` | 通知/客服/站内信样式子模块，由 `25-notifications.css` 聚合。 |

## 7. 路由清单

| 行号 | 路由注册 |
|---:|---|


## 8. DEBUG 入口

- 每个请求都有 `requestId`：错误页会展示，请用它 grep 日志。
- 后端日志统一走 `src/lib/logger.js`，支持 `LOG_LEVEL=debug`。
- 流式聊天优先看：浏览器 Console、Network 的 NDJSON 分包、后端 `LLM provider request start/response received`。
- 当前显示链异常优先看：`fetchPathMessages()` 的递归 CTE、`messages.parent_message_id` 和 `current_message_id`。
- 注册/登录异常优先看：`Register validation failed`、`Login failed`，日志会脱敏 email/phone。
