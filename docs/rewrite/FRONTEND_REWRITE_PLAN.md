# 楼阁（aicafe）前端 Next.js 重构落地计划

> 适用对象：将现有 Express 5 + EJS + 原生 JS/CSS 服务端渲染站点逐步迁移到 Next.js（App Router）。
> 接口事实来源：见 `docs/rewrite/API_CONTRACT.md`（约 90 条路由 + NDJSON 7 类 packet + 四大对接风险），本文不重复其全文，按需引用条目。
> 新前端骨架已存在于 `../louge-next`（Next 16 + React 19 + Tailwind v4 + shadcn/base-ui，含 `next.config.ts` 开发期反代）。
> 代码基线：分支 `feature/next-rewrite`，回滚 tag `baseline-pre-next-20260627`。

---

## 1. 现状盘点（按页面分组）

复杂度记号：🟢 低（静态展示/简单表单）｜🟡 中（多区块表单 + 局部 JS）｜🔴 高（强交互/流式/富文本）。
迁移风险记号同色，主要看「是否依赖 302+HTML 重定向」「是否富文本/流式」「是否 SEO 敏感」。

### 1.1 公开展示页（SEO 敏感）
| 页面 | EJS | 交互脚本 | 样式 | 复杂度 | 迁移风险 |
|---|---|---|---|---|---|
| 首页 | `src/views/home.ejs` | `public/js/layout-bootstrap.js` | `site-pages/10-home.css`、`11-home-polish.css` | 🟢 | 🟡 SEO：需保留 SSR + OG meta（`src/views/layout.ejs:20-31` 的 `pageMeta`） |
| 公开角色列表 | `src/views/public-characters.ejs`（+ `partials/public-characters/section-1..2.ejs`） | 筛选基于表单 GET | `site-pages/12-public-characters.css` | 🟡 | 🟡 分页/筛选走 query；bingbot 抓取需 SSR |
| 公开角色详情 | `src/views/public-character-detail.ejs` | 点赞/评论为 `form POST → 302`（`public-routes.js:129/148`） | 同上 + `27-tags.css` | 🟡 | 🔴 SEO 核心页（OG meta、被 bingbot 抓取）；点赞/评论需 JSON 化 |

### 1.2 认证页
| 页面 | EJS | 交互脚本 | 样式 | 复杂度 | 迁移风险 |
|---|---|---|---|---|---|
| 登录 | `src/views/login.ejs` | `form-guards.js`、`csrf.js` | `site-pages/60-auth.css` | 🟢 | 🟡 `POST /login`→302；需 JSON 化登录态 |
| 注册 | `src/views/register.ejs` | `register-page.js`(187 行)、`register-config.js` | `61-register.css` | 🟡 | 🔴 captcha（`/api/captcha`、`/api/captcha/image/:id`）+ 邮箱/手机验证码（已是 JSON）+ 多步校验 |
| 站内信收件箱 | `src/views/site-messages.ejs` | `site-message-client.js`（15s 轮询 `/api/site-messages/status`） | `notifications/40-site-messages.css` | 🟡 | 🟡 轮询可直接复用 JSON 接口 |

### 1.3 用户工作区
| 页面 | EJS | 交互脚本 | 样式 | 复杂度 | 迁移风险 |
|---|---|---|---|---|---|
| Dashboard | `src/views/dashboard.ejs`（+ `partials/dashboard/hero,stats,main-content,side-content,commands.ejs`） | `quota-bars.js`、`admin/quota-bars.js` | `40-dashboard.css`～`43-dashboard-responsive.css` | 🟡 | 🟢 主要为只读展示 + 配额条 |
| Profile | `src/views/profile.ejs`（+ `partials/profile/account,contacts,font,preferences,security,sidebar.ejs`） | `profile-page.js`(129 行) | `90-profile.css`、`91-profile-polish.css` | 🟡 | 🟡 `POST /profile`→302；含字体偏好/安全设置多区块 |
| 角色编辑/新建 | `src/views/character-new.ejs`（+ `partials/character-new/*`） | `character-editor-page.js`(140 行)、`tag-input.js` | `30-character-editor.css`、`31-character-polish.css` | 🟡 | 🔴 multipart 头像/背景上传（≤3MB，`IMAGE_*` 错误码）+ 标签输入 |
| 会话管理 | `src/views/conversations.ejs`（+ `partials/conversations/filter-form,hero,list-panel.ejs`） | `conversation-management.js`(193 行) | `44-conversation-management.css` | 🟡 | 🟡 批量软删/归档/恢复 `POST /conversations/bulk`→302 |
| 工单 | `src/views/support-tickets.ejs`、`support-ticket-detail.ejs` | `support-ticket-prefill.js` | `29-support-tickets.css` | 🟡 | 🟡 创建/回复/关闭均 302 |

### 1.4 聊天（最高复杂度）
| 页面 | EJS | 交互脚本 | 样式 | 复杂度 | 迁移风险 |
|---|---|---|---|---|---|
| 聊天页 | `src/views/chat.ejs`（+ `partials/chat/head,sidebar,transcript,compose,section-1.ejs`、`chat-message.ejs`） | `public/js/chat/**`（约 2600 行：`controller`、`stream-client`、`history-loader`、`rich-renderer/*`、`bubbles`、`message-menu`、`conversation-more-menu`、`conversation-state`、`streaming-ui`、`*-submit`） | `50-chat.css`、`52-rich-content.css`、`55-chat-branch-switcher.css`、`chat-polish/*` | 🔴 | 🔴 NDJSON 流式（7 类 packet）、富文本 sanitizer、折叠块、分支/leaf 切换、历史懒加载 |

聊天关键交互（核实 `public/js/chat/history-loader.js`、`rich-renderer/folds.js`、`stream-client.js`）：
- 历史懒加载：`button.dataset.endpoint` → `/chat/:id/messages/history?beforeId&limit≤30&leaf`，返回 `{html, hasMore, nextBeforeId, leafId}`（服务端渲染好的气泡 HTML 片段）。
- 富文本 sanitizer：`rich-renderer/sanitizer.js` 自实现 `sanitizeNodeTree` + `sanitizeCss`（支持受限 `<style>` 作用域化），非 DOMPurify。
- 折叠块 `bubble-fold`、分支切换 `GET /chat/:id/switch/:messageId`、`data-stream-endpoint`/`data-stream-mode` 驱动多种流式动作。

### 1.5 后台（数量最大，模式统一）
共 18 个顶层 admin 视图 + 大量 partials（`src/views/admin-*.ejs`、`partials/admin-*/**`），脚本集中在 `public/js/admin/*`（`list-filter.js`、`model-config.js`、`prompt-blocks.js`、`quota-bars.js`）+ `admin-page.js`，样式 `site-pages/admin/**`。
| 分组 | 视图 | 复杂度 | 风险 |
|---|---|---|---|
| 仪表盘 | `admin.ejs` + `admin-hero.ejs` | 🟢 | 🟢 只读 |
| 用户管理 | `admin-users.ejs`、`admin-user-detail.ejs`(+section-1..5) | 🟡 | 🟡 role/plan/entitlements/status/delete 均 302；属高危操作 |
| 角色管理 | `admin-characters.ejs`、`admin-character-detail.ejs`、`admin-character-import.ejs` | 🔴 | 🔴 Tavern 卡 multipart 导入预览/确认（仅导入预览偏向 JSON） |
| 会话审计 | `admin-conversations.ejs`、`admin-conversation-detail.ejs` | 🟡 | 🟡 restore/permanent-delete |
| 套餐 | `admin-plans.ejs` | 🟡 | 🟡 嵌套配额字段表单 |
| 模型/供应商/提示词 | `admin-models.ejs`、`admin-providers.ejs`、`admin-prompts.ejs` | 🟡 | 🟡 `prompt-blocks/reorder` 拖拽排序 |
| 字体 | `admin-fonts.ejs` | 🟢 | 🟢 |
| 站内信/通知 | `admin-site-messages.ejs`、`admin-notifications.ejs` | 🟡 | 🟡 群发/撤回 |
| 工单 | `admin-support-tickets.ejs`、`admin-support-ticket-detail.ejs` | 🟡 | 🟡 |
| 日志 | `admin-logs.ejs`（+section-1..2） | 🟢 | 🟢 只读，分页筛选 |

---

## 2. 目标技术栈

- **框架**：Next.js（App Router）+ TypeScript（`../louge-next`：Next 16.2.9 / React 19.2 已就位）。
- **样式**：Tailwind CSS v4（`@tailwindcss/postcss`）+ shadcn/ui（当前骨架基于 base-ui，`components.json` 已生成；按需补 Radix 原语）。
- **组件策略**：
  - 公开页/认证页/工作区表单 → **shadcn Form + Dialog + Toast(sonner) + DataTable** 直接覆盖后台与列表/筛选场景。
  - **聊天 UI 自建**：流式气泡、折叠块、分支切换、富文本渲染保持自研组件（复用现有 `rich-renderer` 算法移植为 TS），不套通用组件库。
  - 后台批量操作、表格、对话框统一用 shadcn **DataTable / Form / Dialog / Toast**，减少手写。
- **架构策略**：**Next 前端 + 保留 Express 作 API/BFF + 反代同站**。
  - Express 继续承载所有业务逻辑、session、CSRF、NDJSON、上传校验、i18n。
  - Next 负责渲染与交互；通过同源反代（nginx 或 Next rewrites）落到同一 origin，规避 CSRF/Cookie/CSP 三重同源约束（见 `API_CONTRACT.md` §4.1）。
  - 开发期已配置 `../louge-next/next.config.ts` rewrites 代理到 `http://127.0.0.1:3217`（`/api`、`/healthz`、`/chat`、`/characters`）。**注意**：生产 rewrites 当前为空数组，上线前需改为显式生产路由或交给 nginx。
- **SSR 边界**：公开页（首页/角色列表/角色详情）用 Server Components + `generateMetadata` 输出 OG/description（对齐 `layout.ejs:20-31` 的 `pageMeta`），保障 bingbot 抓取。

---

## 3. 分阶段迁移路线

总原则：**逐页切流、按 path 反代分流**（nginx `location` 命中已迁移路径走 Next，未迁移走 Express），任何一批可独立回滚到 Express 版本。

### 第一批 · 低风险展示 + 认证页
- **页面**：首页、公开角色列表、公开角色详情、登录、注册、站内信收件箱。
- **后端改造**：
  - 新增 `GET /api/csrf` 返回 `{ csrfToken }`（当前无专用端点，`API_CONTRACT.md` §4.2）。
  - 登录/注册/点赞/评论：增加 `Accept: application/json` 协商分支，成功返回 `apiOk`、失败返回 `apiError`（替代 302+HTML）。
  - 未登录受保护场景返回 **401 JSON** 而非 `302 /login`（`API_CONTRACT.md` §4.3）。
  - captcha / 验证码 / `site-messages/status` 已是 JSON，可直接复用。
- **验收标准**：bingbot UA 抓取角色详情页可见 SSR HTML + 正确 OG meta；登录后 `louge.sid` 同源生效；i18n `?lang=` 三语切换正常；点赞/评论无整页刷新。
- **回滚**：nginx 对应 `location` 改回指向 Express；前端 tag 回退到 `baseline-pre-next-20260627`。

### 第二批 · Dashboard / Profile / Conversations / 角色编辑
- **页面**：dashboard、profile、会话管理、角色新建/编辑、工单。
- **后端改造**：
  - `POST /profile`、`/conversations/bulk`、工单系列、角色 CRUD 增加 JSON 协商分支与正确状态码（422 校验失败）。
  - 角色上传保持 `multipart/form-data`，前端用 `FormData`；错误码 `IMAGE_TYPE_NOT_SUPPORTED`/`IMAGE_FILE_TOO_LARGE` 映射为 Toast。
- **验收标准**：表单校验错误以字段级 Toast/inline 呈现；上传成功/失败路径正确；批量操作幂等且带 notice 提示；配额条数据正确。
- **回滚**：按 path 分流回退，session 与 Express 共享，无数据迁移风险。

### 第三批 · 后台全套
- **页面**：`/admin/**` 全部（用户/角色/会话审计/套餐/模型/供应商/提示词/字体/站内信/通知/工单/日志/导入）。
- **后端改造**：admin POST 统一 JSON 化（当前全为 302）；导入预览复用既有偏 JSON 返回；`prompt-blocks/reorder` 接收 JSON 顺序数组。
- **组件**：shadcn DataTable（列表+筛选+分页）、Dialog（高危确认，替代 `data-confirm-message`）、Form（嵌套配额字段）。
- **验收标准**：`requireAdmin` 403 行为保留；高危操作（删除用户/会话永久删除/套餐删除）二次确认弹窗；审计日志可筛选分页。
- **回滚**：后台独立子路径，整体回退影响面可控（仅管理员可见）。

### 第四批 · 聊天页（最后，保持 NDJSON 协议）
- **页面**：`/chat/:conversationId` 及全部消息/工具/编辑/重放/分支动作。
- **要点**：
  - **完整保留 NDJSON 协议**（`API_CONTRACT.md` §3）：`fetch` + `ReadableStream` 按 `\n` 解析，处理 `ping/user-message/assistant-start/delta/line/done/error` 7 类 packet，含中断兜底与 `delta`/`line` 双轨渲染。
  - 历史懒加载沿用 `/chat/:id/messages/history`（服务端返回 HTML 片段）——迁移期可先 `dangerouslySetInnerHTML` 渲染，后续再改为返回结构化 JSON + 客户端渲染。
  - 富文本 sanitizer 移植 `rich-renderer/sanitizer.js` 的 `sanitizeNodeTree`/`sanitizeCss` 为 TS（保留作用域化 `<style>` 能力），分支切换/leaf/折叠块逻辑同步移植。
- **验收标准**：流式实时无缓冲（反代关闭 ndjson 缓冲/压缩）；中断保留已生成内容；分支切换、历史加载、富文本/折叠渲染与现版本一致；CSP `connectSrc` 命中同源。
- **回滚**：聊天为最后切流，保留 Express 聊天页可一键回切。

---

## 4. 兼容与风险清单

1. **CSRF + Session + CSP 三重同源约束**：`louge.sid` 为 `sameSite=lax`，CSRF 依赖 `Origin/Referer` 兜底，CSP `connectSrc/formAction` 仅 `'self'+appUrl`。**必须同源反代**，否则需同时放开 CORS+credentials、改 cookie `sameSite=none; secure`、扩 CSP 白名单（`API_CONTRACT.md` §1.2/1.6/4.1）。
2. **HTML-redirect 接口 JSON 化**：登录/注册/profile/角色/会话/聊天非流式/全部 admin POST 现为 302+HTML；未登录返回 `302 /login` 而非 401。需按 `Accept` 增加 JSON 协商分支与正确状态码（401/403/422/429）。
3. **i18n 三语**：`zh-TW/zh-CN/en`，由 `?lang=`→session→`Accept-Language` 决定且写 session。SPA 切换需带 `?lang=` 或新增 JSON 语言接口；注意切换会改 session 状态。
4. **富文本 sanitizer**：自研 `sanitizeNodeTree`/`sanitizeCss`（非 DOMPurify），含 `<style>` 作用域化；移植时须保持等价过滤规则，避免 XSS 回归。
5. **聊天分支 / leaf / 历史懒加载**：`leaf` query 贯穿多接口；历史接口返回**渲染好的 HTML 片段**，迁移期需兼容（先注入 HTML，后续结构化）。
6. **CSP `connectSrc`**：fetch/NDJSON 目标必须落在 `'self'+appUrl`；Next 独立域名会被拦截，强制走同源。
7. **SEO / SSR**：公开角色详情页被 bingbot 抓取，必须保留 SSR + `generateMetadata` 输出 OG/description（对齐 `layout.ejs:20-31`）。可补 `robots.txt`/`sitemap`（当前仓库未见）。
8. **NDJSON 反代**：后端已设 `X-Accel-Buffering:no` 且对 `application/x-ndjson` 关闭压缩；nginx/Next 中间层勿再缓冲或压缩，否则流式卡顿。
9. **上传与体积限制**：角色头像/背景 `multipart`（≤3MB，类型校验），JSON 体上限 256KB（超限 413）。
10. **限流多形态**：429 按 `Accept` 协商，业务级限流可能返回纯文本 `too many requests`，前端需兼容多种 429 体。

---

## 5. 工程化建议

### 5.1 目录结构（`../louge-next/src`）
```
src/
  app/
    (public)/            # 首页、角色列表/详情（SSR + generateMetadata）
    (auth)/login,register
    (workspace)/dashboard,profile,conversations,characters
    chat/[conversationId]/  # 自建流式 UI（最后迁移）
    admin/**             # shadcn DataTable/Form/Dialog
    layout.tsx, globals.css
  components/
    ui/                  # shadcn 原语（已有 button/card/input/table/dialog/sonner）
    chat/                # 自建：stream-client、rich-renderer、bubble、branch-switcher
    backend-health-card.tsx
  lib/
    api/                 # fetch 封装：credentials、CSRF 头、apiOk/apiError 解包
    ndjson/              # NDJSON 解析器（移植 stream-client）
    i18n/                # 三语字典与 ?lang 同步
    utils.ts
```

### 5.2 健康检查与部署衔接
- 复用 `GET /healthz`（裸 JSON，含 `dbType/redisMode/services`，不健康 503）做存活探针；`src/components/backend-health-card.tsx` 已示范消费。
- **systemd**：Express 保持现有服务单元不动；Next 以独立单元运行 `next start`（默认 3000）。两者并存，nginx 在前。
- **nginx 同源反代**（关键）：单一 server_name 下，按 `location` 把已迁移路径转发到 Next，未迁移与所有 `/api`、`/chat/*/stream`、`multipart` 上传仍转发到 Express（127.0.0.1:3217）。对 NDJSON location 设 `proxy_buffering off; gzip off;`。
- 上线前修正 `next.config.ts`：生产 rewrites 当前返回空数组，需改为显式生产路由或完全交由 nginx 分流（二选一，避免双层代理）。

### 5.3 灰度切流
- **按 path 灰度**：nginx 逐批把 `location` 指向 Next；出问题改回 Express，分钟级回滚。
- 可选 cookie/header 灰度：对内测用户加 `X-Use-Next: 1` 命中 Next upstream。
- 切流顺序严格对齐第 3 节四批，聊天页最后。

### 5.4 分支 / tag 策略
- 现状：新前端在独立目录 `../louge-next`；后端基线 tag `baseline-pre-next-20260627`，迁移分支 `feature/next-rewrite`。
- 建议：每批迁移合并前打 tag（如 `next-batch1-public`、`next-batch2-workspace`…）；后端 JSON 协商改造在 `feature/next-rewrite` 上小步提交，保证任意 tag 可独立部署回滚。
- `../louge-next` 可作为独立仓库或 monorepo 子目录；CI 分别 `next build` 与 Express 测试，互不阻塞。

---

完成：本文覆盖五大章节（现状盘点 / 目标技术栈 / 分阶段路线 / 兼容风险 / 工程化），迁移分为 **4 批**——第一批公开展示+认证页、第二批 dashboard/profile/会话/角色编辑、第三批后台全套、第四批聊天页（保持 NDJSON）。
