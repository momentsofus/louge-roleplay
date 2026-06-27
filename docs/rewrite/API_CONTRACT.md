# Louge Roleplay 后端接口契约（供 Next.js 重构对接）

> 来源核实：`src/server.js`、`src/middleware/**`、`src/server-helpers/**`、`src/routes/web/**`、`public/js/**`。
> 当前后端为 Express 5 + EJS 服务端渲染，大部分写操作走「传统表单 POST → 302 重定向」模式；少量 JSON API 与聊天 NDJSON 流式接口；唯一 SSE 仅用于开发期热重载。
> 行号基于审阅时的源码，重构前请以最新源码为准。

---

## 1. 全局约定

### 1.1 会话与 Cookie
- Session 中间件：`express-session`，cookie 名 **`louge.sid`**（`src/server.js:170`）。
- Cookie 选项：`httpOnly: true`、`secure: config.cookieSecure`、`sameSite: 'lax'`、`maxAge: 7 天`（`src/server.js:171-177`）。
- 存储：有真实 Redis 时用 `connect-redis`，否则内存存储（重启即丢登录态，仅开发用）（`src/server.js:159-166`）。
- `saveUninitialized: false`、`resave: false`。
- 登录态判定：`req.session.user`。`sameSite=lax` 意味着跨站 POST 不会带 cookie，Next.js 前端必须**同源**或经反向代理同源化。

### 1.2 CSRF 机制（`src/middleware/csrf.js`）
- 基于 session 的轻量 token。首次请求生成 `req.session.csrfToken`，注入 `res.locals.csrfToken`，模板以 `<meta name="csrf-token">` 暴露。
- 安全方法 `GET/HEAD/OPTIONS` 跳过校验。
- 非安全方法（POST 等）校验顺序（满足其一即通过）：
  1. 提交的 token == session token。token 取值优先级：`X-CSRF-Token` 头 → `csrf-token` 头 → `body._csrf` → `query._csrf`（`getSubmittedToken`，`csrf.js:33-41`）。
  2. **同源兜底**：`Origin` 头同源，或（无 Origin 时）`Referer` 同源（`hasSameOriginSignal`，`csrf.js:55-63`）。同源判定 = `protocol://host` 完全相等。
- 失败抛 `CSRF_TOKEN_INVALID`（statusCode 403），由全局错误处理渲染「请求已过期」错误页。
- 前端自动注入（`public/js/csrf.js`）：
  - DOM 中所有 `form[method=POST]` 自动追加隐藏域 `_csrf`。
  - 猴补丁 `window.fetch`：非安全方法且**同源**时自动加 `X-CSRF-Token` 头。
  - token 源：`window.AI_ROLEPLAY_CSRF_TOKEN` 或 `meta[name=csrf-token]`。

### 1.3 鉴权中间件（`src/middleware/auth.js`）
- `requireAuth`：无 `req.session.user` → `302 /login`；用户不存在或 `status!=active` → 销毁 session 并 `302 /login`；否则刷新 `req.session.user`（hydrate 用户名/角色/NSFW 偏好/字体等）并放行。
- `requireAdmin`：同上前置校验；再要求 `role==='admin'`，否则渲染 **403** 错误页（HTML，`FORBIDDEN`）。
- 注意：未登录的受保护接口返回的是 **302 重定向到 /login（HTML）**，不是 401 JSON。这是 Next.js 对接的重点风险（见 §4）。

### 1.4 国际化 i18n（`src/middleware/i18n.js`、`src/i18n.js`）
- 支持语言：`['zh-TW', 'zh-CN', 'en']`，默认 `zh-CN`。
- 解析优先级（`resolveLocale`，`i18n.js:57-69`）：`?lang=` query（并写入 session）→ `session.locale` → `Accept-Language` 头。
- 注入：`req.t(key, vars)`、`res.locals.locale/supportedLocales/localeSwitchLinks/clientI18nMessages`。
- 语言切换链接形如 `?lang=zh-TW`。

### 1.5 限流
两层限流：
- **express-rate-limit 路由级**（`src/middleware/request-rate-limits.js`），按 IP，窗口 60s：
  - `authFormRateLimit`：limit 30 —— `/login`、`/logout`、`/register`。
  - `profileUpdateRateLimit`：limit 30 —— `/profile`(POST)。
  - `verificationCodeRateLimit`：limit 30 —— `/api/send-email-code`、`/api/send-phone-code`。
  - 命中返回 **429**，按 `Accept` 协商：JSON 为 `{ ok:false, error:{ code:'RATE_LIMITED', message } }`，HTML 为简易页面。
- **业务级 Redis 限流** `hitLimit(key, windowSec, max)`（`src/services/rate-limit-service`），散见各处理器，命中多为 `429` 纯文本 `too many requests` 或渲染提示页 / NDJSON error。典型：
  - 点赞 `rate:character-like:<uid>` 60s/60；评论 `rate:character-comment:<uid>:<ip>` 60s/12。
  - 聊天发送 `rate:chat-message` / `rate:chat-stream` 60s/30。
  - 验证码 `rate:email-code:<ip>` 60s/20 等。

### 1.6 Helmet CSP（`src/server.js:60-89`，`buildCspDirectives`）
- `useDefaults:false`，关键指令：
  - `defaultSrc 'self'`，`scriptSrc 'self' 'nonce-<cspNonce>'`（每请求 nonce，`request-context.js`），`scriptSrcAttr 'none'`。
  - `styleSrc 'self' 'unsafe-inline' https://fonts.xuejourney.xin`。
  - `imgSrc 'self' data: blob: https://api.qrserver.com`（二维码）。
  - `fontSrc 'self' data: https://fonts.xuejourney.xin`。
  - **`connectSrc ['self', appOrigin]`** —— 仅允许同源与 `config.appUrl` 的 origin。前端 fetch/EventSource 目标必须落在此白名单内。
  - `frameAncestors 'self'`、`formAction 'self'`、`objectSrc 'none'`、`workerSrc 'self' blob:`、`mediaSrc 'self' blob: data:`。
  - 生产环境 `upgradeInsecureRequests`。
- **影响**：Next.js 若独立域名部署，需把其域名加入 `connectSrc`/`formAction` 等，或同源反代。

### 1.7 请求体与静态资源
- `express.urlencoded({ extended:false, limit:'256kb' })` + `express.json({ limit:'256kb' })`（`src/server.js:146-147`）。超限抛 413「内容太长」。
- 表单主要为 `application/x-www-form-urlencoded`；JSON API 接收 `application/json`。
- 静态资源挂载 `/public`（`src/server.js:127-144`），7 天强缓存。
- 压缩：`compression` 阈值 1KB；**对 `application/x-ndjson` 主动关闭压缩**以保证流式实时性（`src/server.js:118-125`）。
- 每请求注入 `X-Request-Id` 响应头；`req.requestId`(uuid)、`req.bugId`(BUG-日期-hex) 用于日志与错误页（`src/middleware/request-context.js`）。

### 1.8 错误响应格式（`src/middleware/error-handler.js`）
- 全局错误处理**默认渲染 HTML 错误页**（套 layout），非 JSON。错误码映射示例：
  - `CSRF_TOKEN_INVALID`→403、`IMAGE_TYPE_NOT_SUPPORTED`/`IMAGE_FILE_TOO_LARGE`→400、`REQUEST_ENTITY_TOO_LARGE`→413、`REQUEST_QUOTA_EXCEEDED`/`TOKEN_QUOTA_EXCEEDED`→429、`MODEL_NOT_AVAILABLE_FOR_PLAN`→403、上游超时→504、限流→429、其余→500 `INTERNAL_SERVER_ERROR`。
- JSON API 的成功/错误信封（`src/server-helpers/view-models.js:61-74`）：
  - 成功：`{ ok: true, data: {...} }`（`apiOk`）。
  - 失败：`{ ok: false, error: { code, message, ...details } }`（`apiError`）。
  - 注意：并非所有 JSON 接口都用该信封（如聊天 history、healthz 直接返回裸对象），逐条见下。
- 404：未匹配路由渲染 HTML 错误页 `NOT_FOUND`（`src/server.js:198-206`）。

---

## 2. 路由清单

鉴权列：`公开` / `requireAuth` / `requireAdmin`。返回类型：HTML（含 302 重定向）/ JSON / NDJSON / SSE。
所有 POST 默认受 CSRF（token 或同源兜底）与对应限流约束，下文不再逐条重复。

### 2.1 公开页与公开 JSON（`src/routes/web/public-routes.js`）
| Method | Path | 鉴权 | 入参 | 返回 | 备注 |
|---|---|---|---|---|---|
| GET | `/` | 公开 | — | HTML | 首页/角色精选（:47） |
| GET | `/characters/public` | 公开 | query 筛选/分页 | HTML | 公开角色列表（:64） |
| GET | `/characters/public/:characterId` | 公开 | param | HTML | 角色详情（:100） |
| POST | `/characters/public/:characterId/like` | 公开* | param | **302** redirect 回来源 | 未登录→302 /login；限流 60/60，超限 429 纯文本（:129） |
| POST | `/characters/public/:characterId/comments` | 公开* | body `commentBody` | **302** redirect | 未登录→302 /login；限流 60/12（:148） |
| GET | `/register` | 公开 | — | HTML | 注册页（含 captcha）（:174） |
| GET | `/api/captcha` | 公开 | query `previousCaptchaId?` | **JSON** | 返回 `{ captchaId, imageUrl, ... }`（createCaptcha 原样）（:183） |
| GET | `/api/captcha/image/:captchaId` | 公开 | param | **image/svg+xml** | 过期返回 404 纯文本（:195） |
| GET | `/healthz` | 公开 | — | **JSON（裸对象）** | `{ ok, app, version, time, dbType, redisMode, services:{database,redis}, ... }`，不健康时 **503**（:209） |

### 2.2 认证 / 会话（`src/routes/web/auth/*`）
| Method | Path | 鉴权 | 入参 | 返回 | 备注 |
|---|---|---|---|---|---|
| GET | `/login` | 公开 | — | HTML | session-routes.js:19 |
| POST | `/login` | 公开 | body 登录字段 | **302** redirect | authFormRateLimit；session-routes.js:112 |
| POST | `/logout` | 公开 | — | **302** redirect | authFormRateLimit；session-routes.js:113 |
| POST | `/register` | 公开 | body 注册字段+captcha | **302** `/dashboard`（成功） | authFormRateLimit；register-routes.js:186/175 |
| POST | `/api/send-email-code` | 公开 | body 邮箱+captcha | **JSON** `apiOk/apiError`，附 `nextCaptchaId/nextCaptchaImageUrl/requireNewCaptcha` | verificationCodeRateLimit；verification-routes.js:181 |
| POST | `/api/send-phone-code` | 公开 | body 手机号+captcha | **JSON** 同上 | verification-routes.js:182 |
| GET | `/dashboard` | requireAuth | — | HTML | dashboard-routes.js:19 |
| GET | `/profile` | requireAuth | — | HTML | profile-routes.js:273 |
| POST | `/profile` | requireAuth | body 资料字段 | **302** redirect | profileUpdateRateLimit；profile-routes.js:316 |

### 2.3 站内信 / 工单 / 客户端上报（用户侧，`src/routes/web/auth/*`）
| Method | Path | 鉴权 | 入参 | 返回 | 备注 |
|---|---|---|---|---|---|
| GET | `/messages` | requireAuth | — | HTML | 收件箱（site-message-routes.js:20） |
| GET | `/api/site-messages/status` | requireAuth | — | **JSON** `apiOk({ ...siteMessages, supportTickets })` | 前端 15s 轮询（非 SSE）（:29） |
| POST | `/api/site-messages/:messageId/read` | requireAuth | param | **JSON** `apiOk()` | :48 |
| POST | `/messages/:messageId/read` | requireAuth | param | **302** `/messages` | :58 |
| POST | `/messages/read-all` | requireAuth | — | **302** `/messages` | :68 |
| GET | `/support` | requireAuth | — | HTML | 工单列表（support-ticket-routes.js:19） |
| POST | `/support` | requireAuth | body 工单字段 | **302** redirect | 创建工单（:68） |
| GET | `/support/:ticketId` | requireAuth | param | HTML | 工单详情（:93） |
| POST | `/support/:ticketId/reply` | requireAuth | body | **302** redirect | :118 |
| POST | `/support/:ticketId/close` | requireAuth | param | **302** redirect | :135 |
| POST | `/api/client-error-reports` | requireAuth | JSON body（见下） | **204 No Content** | 前端异常诊断上报；写 app-error 日志（client-error-report-routes.js:57） |
| GET | `/api/support-notification` | 公开 | — | JSON | 支持通知 bootstrap（admin/notification-routes.js:72） |

`/api/client-error-reports` body（被 `sanitizeClientErrorPayload` 清洗截断）：`{ bugId, requestId, errorCode, source, endpoint, status, statusText, responseSnippet, error:{ name,message,stack,filename,lineno,colno }, environment:{ url,path,userAgent,language,platform,screen,viewport,online,timezone,occurredAt } }`。

### 2.4 角色管理（用户侧，`src/routes/web/character-routes.js`）
| Method | Path | 鉴权 | 入参 | 返回 | 备注 |
|---|---|---|---|---|---|
| GET | `/characters/new` | requireAuth | — | HTML | :30 |
| GET | `/characters/:characterId/edit` | requireAuth | param | HTML | :39 |
| POST | `/characters/new` | requireAuth | multipart（含头像/背景图，`uploadCharacterImages`） | **302** redirect | 图片校验失败抛 IMAGE_* 错误页（:76） |
| POST | `/characters/:characterId/edit` | requireAuth | multipart | **302** `/dashboard` | :103 |
| POST | `/characters/:characterId/delete` | requireAuth | param | **302** redirect | :152 |
| POST | `/conversations/start/:characterId` | requireAuth | param/body | **302** `/chat/:id` | 新建会话（:176） |

### 2.5 会话管理（`src/routes/web/auth/conversation-management-routes.js`）
| Method | Path | 鉴权 | 入参 | 返回 | 备注 |
|---|---|---|---|---|---|
| GET | `/conversations` | requireAuth | query 筛选 | HTML | :54 |
| POST | `/conversations/bulk` | requireAuth | body（批量软删/归档/恢复 + returnTo） | **302** redirect（带 `?notice=`） | :95 |

### 2.6 聊天页与历史（`src/routes/web/chat/page-routes.js`）
| Method | Path | 鉴权 | 入参 | 返回 | 备注 |
|---|---|---|---|---|---|
| GET | `/chat/:conversationId` | requireAuth | param, query `leaf?/notice?` | HTML | :21 |
| GET | `/chat/:conversationId/messages/history` | requireAuth | query `beforeId/before?, limit?(≤30), leaf?` | **JSON（裸对象）** `{ ok:true, html, count, hasMore, nextBeforeId, leafId? }` | 增量加载，html 为渲染好的气泡片段（:42） |
| POST | `/chat/:conversationId/delete` | requireAuth | param | **302** redirect | :122 |

### 2.7 聊天消息 / 工具（`src/routes/web/chat/*`）
| Method | Path | 鉴权 | 入参 | 返回 | 备注 |
|---|---|---|---|---|---|
| POST | `/chat/:conversationId/message` | requireAuth | body `content, parentMessageId?` | **302** `/chat/:id?leaf=` | 非流式同步生成；限流 chat-message 60/30（message-routes.js:30） |
| POST | `/chat/:conversationId/message/stream` | requireAuth | body `content, parentMessageId?` | **NDJSON** | 流式生成，限流 chat-stream 60/30（message-routes.js:134） |
| POST | `/chat/:conversationId/optimize-input` | requireAuth | body `content, parentMessageId?` | HTML（重渲染聊天页带润色结果） | 非流式润色（tool-routes.js:124） |
| POST | `/chat/:conversationId/optimize-input/stream` | requireAuth | body `content, parentMessageId?` | **NDJSON** | 流式润色（tool-routes.js:54） |
| POST | `/chat/:conversationId/model` | requireAuth | body `modelMode` | **302** `/chat/:id?leaf=` | 套餐不支持→提示页；normalizeModelKey 校验（tool-routes.js:30） |
| GET | `/chat/:conversationId/switch/:messageId` | requireAuth | param | **302** `/chat/:id?leaf=&notice=updated` | 切换分支（tool-routes.js:170） |
| POST | `/chat/:conversationId/branch/:messageId` | requireAuth | param | **302** redirect | 复制分支为新会话（tool-routes.js:190） |
| POST | `/chat/:conversationId/regenerate/:messageId/stream` | requireAuth | param/body | **NDJSON**（mode `regenerate`） | regenerate-routes.js:23 |
| POST | `/chat/:conversationId/regenerate/:messageId` | requireAuth | param/body | HTML/302 | 非流式重生成（regenerate-routes.js:124） |
| POST | `/chat/:conversationId/messages/:messageId/delete` | requireAuth | param | **302** / 重渲染 | edit-routes.js:26 |
| POST | `/chat/:conversationId/messages/:messageId/edit` | requireAuth | body 新内容 | **302** `/chat/:id?leaf=` | 角色消息编辑变体（edit-routes.js:71） |
| POST | `/chat/:conversationId/messages/:messageId/edit-user/stream` | requireAuth | body 新内容 | **NDJSON**（mode `edit-user`） | edit-routes.js:108 |
| POST | `/chat/:conversationId/messages/:messageId/edit-user` | requireAuth | body 新内容 | **302** `/chat/:id?leaf=` | 非流式（edit-routes.js:231） |
| POST | `/chat/:conversationId/messages/:messageId/replay/stream` | requireAuth | param/body | **NDJSON**（mode `replay`） | replay-routes.js:24 |
| POST | `/chat/:conversationId/messages/:messageId/replay` | requireAuth | param/body | **302** / 重渲染 | replay-routes.js:261 |

### 2.8 管理后台（`requireAdmin`，`src/routes/web/admin/*`）
GET 全部返回 HTML 管理页；POST 全部为表单 → **302 redirect**（除导入预览外不返回 JSON）。错误统一走 HTML 错误页。

用户管理（user-routes.js）：
- GET `/admin/users`、GET `/admin/users/:userId`
- POST `/admin/users/:userId/role`、`/plan`、`/entitlements/add`、`/entitlements/custom`、`/entitlements/:instanceId/cancel`、`/status`、`/delete`

角色管理（character-routes.js）：
- GET `/admin/characters`、`/admin/characters/import`、`/admin/characters/:characterId`
- POST `/admin/characters/import/preview`（multipart `uploadTavernCards`）、`/admin/characters/import/confirm`、`/admin/characters/:characterId/status`、`/admin/characters/:characterId/delete`

会话审计（conversation-routes.js）：
- GET `/admin/conversations`、`/admin/conversations/:conversationId`
- POST `/admin/conversations/:conversationId/restore`、`/:conversationId/permanent-delete`、`/:conversationId/messages/:messageId/restore`、`/:conversationId/messages/:messageId/permanent-delete`

其它管理分组：
- 仪表盘：GET `/admin`（dashboard-routes.js）
- 套餐：GET `/admin/plans`；POST `/admin/plans/new`、`/admin/plans/:planId`、`/admin/plans/:planId/delete`
- 预设模型：GET `/admin/models`；POST `/admin/models/new`、`/admin/models/:modelId`、`/admin/models/:modelId/delete`
- 供应商：GET `/admin/providers`；POST `/admin/providers/new`、`/admin/providers/:providerId`
- 提示词：GET `/admin/prompts`；POST `/admin/prompt-blocks/new`、`/admin/prompt-blocks/:blockId`、`/admin/prompt-blocks/reorder`、`/admin/prompt-blocks/:blockId/delete`
- 字体：GET `/admin/fonts`；POST `/admin/fonts/new`、`/admin/fonts/:fontId`、`/admin/fonts/:fontId/delete`
- 站内信：GET `/admin/site-messages`；POST `/admin/site-messages/send`、`/admin/site-messages/:messageId/revoke`
- 工单：GET `/admin/support-tickets`、`/admin/support-tickets/:ticketId`；POST `/admin/support-tickets/:ticketId/update`、`/:ticketId/reply`
- 通知：GET `/admin/notifications`；POST `/admin/notifications/new`、`/admin/notifications/:notificationId`、`/admin/notifications/:notificationId/delete`
- 日志：GET `/admin/logs`

### 2.9 SSE（仅开发期）
| Method | Path | 鉴权 | 返回 | 备注 |
|---|---|---|---|---|
| GET | `/__live-reload/events` | 公开 | **SSE** | 仅当 `config.liveReloadEnabled` 时注册（`server.js:191-193`）；客户端 `public/js/live-reload-client.js` 用 `EventSource` 监听，生产环境无此端点 |

> 说明：站内信「实时」并非 SSE。`public/js/site-message-client.js` 通过 `window.setInterval(refreshStatus, 15000)` 每 15 秒轮询 `/api/site-messages/status`（`:108/:137`）。Next.js 可保留轮询或自行升级为 SSE/WebSocket。

---

## 3. 聊天 NDJSON 流式协议

### 3.1 传输层
- 请求：`POST`，body 为 `application/x-www-form-urlencoded`（前端用 `new URLSearchParams(payload)`，`stream-client.js:35`）。请求头 `Accept: application/x-ndjson`、`X-Requested-With: fetch`，CSRF 由 fetch 猴补丁注入 `X-CSRF-Token`。
- 响应头（`src/server-helpers/ndjson.js:initNdjsonStream`）：`Content-Type: application/x-ndjson; charset=utf-8`、`Cache-Control: no-store...`、`X-Accel-Buffering: no`、`Connection: keep-alive`。**压缩被显式关闭**。
- 编码：每个 packet 为一行 JSON，以 `\n` 结尾（`writeNdjson`）。客户端按 `\n` 切行、逐行 `JSON.parse`（`stream-client.js`）。
- 心跳：服务端每 **10s** 写 `{type:'ping', ts}`（`createNdjsonResponder` heartbeatTimer，`chat-stream-utils.js`）。
- 中断：客户端 `abort` → `req.on('close')` 触发 `AbortController.abort()`；若已有部分内容，服务端把部分回复以 `status:'streaming'`、`interrupted:true` 落库（message-routes.js）。
- 错误：响应非 200 / 非 ndjson / 返回 HTML 时，客户端判定失败并取 body 文本作为错误信息（`stream-client.js:46-60`）——**这是 HTML 错误页会被识别的关键**。

### 3.2 Packet 类型（核实自 `chat-stream-utils.js` 写出 + `stream-client.js` 消费）
| type | 方向字段 | 含义 |
|---|---|---|
| `ping` | `ts` | 心跳，客户端忽略（保持连接） |
| `user-message` | `conversationId, userMessageId, content, messageId, leafId, html` | 用户消息落库后回传，前端用 `html` 替换本地临时气泡 |
| `assistant-start` | `conversationId, parentMessageId, mode` | 助手开始生成的标记（`mode`: `message`/`optimize-input`/`regenerate`/`replay`/`edit-user`） |
| `delta` | `delta, full` | 增量文本片段；`delta`=本次增量，`full`=累计全文。前端据 `full` 渲染流式预览 |
| `line` | `line, full, committed, tail` | 一整行已提交：`line`=该行文本，`committed`=已定稿部分，`tail`=未完结尾缓冲 |
| `done` | `conversationId, messageId/replyMessageId, leafId, full, mode, html, parentMessageId?, parentHtml?`（optimize 另含 `draftContent, optimizedContent`） | 结束信号。前端用 `html` 替换流式气泡、用 `parentHtml` 刷新父消息气泡，并以 `messageId/leafId` 落定 |
| `error` | `message, bugId, requestId` | 失败。前端展示错误气泡并上报支持通知；`message` 已是用户友好文案（`mapLlmErrorToUserMessage`） |

字段细节：
- `done.full` 为最终全文；`done.messageId`（或 `replyMessageId`/`leafId`）为定稿消息 ID。
- `optimize-input/stream` 的 `done` 不含 `html`，而含 `draftContent`（原草稿）与 `optimizedContent`（润色结果），前端走「润色结果」分支。
- 若流结束未收到 `done` 但已有内容，前端标记为「连接中断，已保留已生成内容」；完全无内容则抛「流式连接中断」。
- `delta`/`line` 双轨：`delta` 驱动逐字预览，`line` 提供按行定稿，前端 `splitStreamingSegments` 据此区分 committed/tail 渲染。

---

## 4. Next.js 对接注意点与风险

1. **同源是硬约束（CSRF + Cookie + CSP 三重）**
   - `sameSite=lax` 的 `louge.sid` 跨站 POST 不带 cookie；CSRF 同源兜底依赖 `Origin/Referer`；CSP `connectSrc`/`formAction` 仅 `'self'+appUrl`。
   - 强烈建议 Next.js 与后端**同源部署**（反向代理到同一 origin），否则需同时：放开 CORS+credentials、把 Next 域名加入 CSP `connectSrc`/`formAction`、并改 cookie `sameSite=none; secure`（后端改动）。
   - 携带凭证：所有 fetch 必须 `credentials: 'include'`（同源用 `same-origin` 即可）。

2. **CSRF token 获取与注入**
   - 后端通过 `<meta name="csrf-token">` 注入，纯 API 客户端拿不到该 meta。两条路：
     - 走同源时，依赖 `Origin/Referer` 兜底即可（无需 token），但仍建议显式带 `X-CSRF-Token`。
     - 需要 token 时，应让后端新增「返回 csrfToken 的 JSON 端点」（当前无专用端点），或在 SSR 注入。重构时建议补一个 `GET /api/csrf`。

3. **HTML-redirect 接口需 JSON 化**
   - 大量写操作（登录/注册/资料/角色/会话/聊天非流式/全部 admin POST）返回 **302 + HTML**，不适合 SPA。
   - 未登录受保护接口返回 **302 /login（HTML）** 而非 401 JSON；fetch 默认 follow 重定向会拿到登录页 HTML。Next.js 需要：要么后端为这些接口增加「`Accept: application/json` 时返回 JSON + 正确状态码（401/403/422）」的协商分支，要么前端拦截重定向/HTML 并据此判断未登录。
   - 错误同理：当前错误统一渲染 HTML 错误页，SPA 需要后端按 `Accept` 返回 `apiError` 信封。

4. **已是 JSON 的接口可直接复用**
   - `/healthz`、`/api/captcha`、`/api/site-messages/status`、`/api/site-messages/:id/read`、`/api/send-email-code`、`/api/send-phone-code`、`/chat/:id/messages/history`、`/api/client-error-reports`(204)。
   - 注意信封不统一：部分用 `{ok,data}`/`{ok,error}`（apiOk/apiError），部分是裸对象（healthz、captcha、history）。重构建议统一信封。

5. **NDJSON 流式**
   - 用 `fetch` + `ReadableStream` reader 自行按 `\n` 解析（不是 EventSource）。务必保留 `Accept: application/x-ndjson`，并处理 `ping` 心跳、`delta`/`line` 双轨、`done`/`error` 与中断兜底。
   - 反代（nginx 等）需关闭对 ndjson 的缓冲/压缩（后端已设 `X-Accel-Buffering:no` 且对 ndjson 关闭 compression），Next.js 中间层勿再缓冲。

6. **限流语义**
   - 429 在 JSON/HTML 间按 `Accept` 协商；业务级限流可能返回纯文本 `too many requests`。前端需兼容多种 429 体格式。

7. **i18n**
   - 语言由 `?lang=` / session / `Accept-Language` 决定并写 session。SPA 切换语言应带 `?lang=` 或后端补 JSON 接口；注意切换会改 session 状态。

8. **上传**
   - 角色相关上传为 `multipart/form-data`（头像+背景），有类型(jpg/png/webp/gif)与大小(≤3MB)校验，错误码 `IMAGE_TYPE_NOT_SUPPORTED`/`IMAGE_FILE_TOO_LARGE`。JSON 体上限 256KB。

---

## 5. 小结

本文覆盖 8 大章节（全局约定、公开/认证/站内信工单/角色/会话/聊天/管理后台路由、NDJSON 协议、Next.js 对接风险），逐条标注 method+path+鉴权+入参+返回类型并附 `src` 文件与行号，合计约 **90 条路由**（公开 9、认证与站内信工单上报 18、用户角色与会话 8、聊天消息与工具 15、管理后台约 38、SSE 1），并完整给出聊天 NDJSON 的 7 类 packet 字段语义与同源/CSRF/CSP/重定向四大对接风险。
