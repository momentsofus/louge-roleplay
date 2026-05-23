# ai-roleplay-site server 架构说明

这份文档说明 `src/server.js` 已经拆成哪些模块，以及各自负责什么。

## 总体结构

### `src/server.js`
一键启动入口，职责很小：
- 生产配置校验
- 等待数据库初始化
- 初始化 Redis
- 恢复进程中断遗留的 LLM 队列任务
- 调用 `src/backend/app.js` 创建 Express app
- 启动 `app.listen(...)`

### `src/server-helpers.js`
兼容导出门面，继续对旧调用方暴露同一批 helper；具体实现已按职责拆到 `src/server-helpers/`：
- `rendering.js`：`renderPage`、`renderRegisterPage`、`renderValidationMessage`、默认 meta、HTML escape
- `request-meta.js`：`getClientIp`、`maskEmail`、`maskPhone`、注册/登录日志 meta
- `ndjson.js`：`writeNdjson`、`initNdjsonStream`
- `parsing.js`：`parseIntegerField`、`parseNumberField`、`parseIdParam`、邮箱/手机号格式校验
- `character-prompt-profile.js`：角色 prompt profile 表单与存储格式转换
- `chat-view.js`：`buildChatRequestContext`、`buildConversationTitle`、`buildNextConversationTitle`、`renderChatPage`、`loadConversationForUserOrFail`

### `src/backend/app.js`
Express 应用装配入口，负责全局中间件、Session、CSP、静态资源 `/public` 挂载、业务路由、404 和错误处理。

### `src/backend/routes/web-routes.js`
路由聚合与依赖注入入口，负责组装 `routeContext` 并注册公开页、认证、后台、角色、聊天等子路由。聊天流式响应的细节已下沉到 `src/backend/routes/web/chat-stream-utils.js`。

## 当前映射

### 仍在 `src/server.js`
- 生产配置 fail-fast
- DB/Redis bootstrap
- 遗留 LLM 任务恢复
- 进程信号处理
- `app.listen(...)`

### 已搬到 `src/server-helpers/` 并由 `src/server-helpers.js` 统一导出
- `rendering.js`
  - `renderPage`
  - `renderRegisterPage`
  - `renderValidationMessage`
- `request-meta.js`
  - `getClientIp`
  - `maskEmail`
  - `maskPhone`
  - `buildRegisterLogMeta`
  - `buildLoginLogMeta`
- `ndjson.js`
  - `writeNdjson`
  - `initNdjsonStream`
- `parsing.js`
  - `parseIntegerField`
  - `parseNumberField`
  - `parseIdParam`
  - `isEmail`
  - `isAllowedInternationalEmail`
  - `isDomesticPhone`
- `character-prompt-profile.js`
  - `splitCharacterPromptProfile`
  - `buildCharacterPromptProfileFromForm`
- `chat-view.js`
  - `buildChatRequestContext`
  - `buildConversationTitle`
  - `buildNextConversationTitle`
  - `renderChatPage`
  - `loadConversationForUserOrFail`

### 已搬到 `src/routes/web/chat-stream-utils.js`
- `mapLlmErrorToUserMessage`
- `buildConversationCharacterPayload`
- `renderChatMessageHtml`
- `buildChatMessagePacket`
- `createNdjsonResponder`
- `createStreamingLineWriter`
- `streamChatReplyToNdjson`
- `streamOptimizedInputToNdjson`

### 已搬到 `src/backend/routes/web-routes.js`
- 所有 `app.get(...)`
- 所有 `app.post(...)`
- 跟具体页面/业务流相关的编排逻辑

## 这么拆的原因

原版 `server.js` 太重，混了三类东西：
1. 启动壳
2. 纯工具函数
3. 所有路由逻辑

拆完之后：
- `server.js` 更容易维护
- 路由更容易继续分文件
- 工具函数更容易复用
- 后面要再拆聊天/管理/认证，只需要继续从 `web-routes.js` 往下拆

## 进一步拆分完成项

本轮继续采用“兼容门面 + 搬迁式拆分”：

- `src/routes/web/admin-routes.js` 已拆为后台聚合器，具体实现位于 `src/routes/web/admin/`。
- `src/routes/web/auth-routes.js` 已拆为认证聚合器，具体实现位于 `src/routes/web/auth/`。
- `src/frontend/public/js/chat/controller.js` 已改为聊天页前端装配入口，conversation state / streaming UI / compose submit / optimize submit / action stream submit / history loader 已拆成独立脚本。
- `src/services/plan-service.js` 已改为兼容门面，CRUD、订阅/配额、normalizer、hydration、usage-window 已拆入 `src/services/plan/`。
- `src/services/conversation-service.js` 已继续拆出 `src/services/conversation/cache.js`、`validators.js`、`message-view.js` 与 `path-repository.js`，原文件保留兼容门面。
- `scripts/init-db.js` 已拆成轻量入口，MySQL 表结构、迁移、种子与工具函数位于 `scripts/init-db/`。
- `src/frontend/public/styles/site-pages.src.css` 是 CSS 源码入口，`src/frontend/public/styles/site-pages.css` 是构建产物；后台、聊天 polish 与通知样式已继续拆入子目录。
- 前台通知脚本已新增 `src/frontend/public/js/generated/notification.bundle.js`，由 Markdown 降级渲染模块和通知客户端构建而来。

后续如继续瘦身，建议只在新增业务时顺手拆对应领域，避免为了“更小”而打散已有稳定边界。
