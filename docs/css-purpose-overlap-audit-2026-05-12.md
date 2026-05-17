# CSS 相同目的样式文件排查报告

时间：2026-05-12 17:54 GMT+8  
范围：`/opt/openclaw/workspace/project` 下 CSS / SCSS / SASS / LESS 文件  
重点项目：`project/app/louge-roleplay`

---

## 1. 总览

本次扫描排除了大部分依赖、构建产物、第三方生成文件后，项目内仍有约 **105 个 CSS/SCSS/LESS 文件**。

其中真正需要重点治理的是：

```text
project/app/louge-roleplay/public/styles/
```

尤其是：

```text
project/app/louge-roleplay/public/styles/site-pages/
```

Louge 当前样式由入口文件：

```text
project/app/louge-roleplay/public/styles/site-pages.src.css
```

按顺序 import 多个模块后，打包生成：

```text
project/app/louge-roleplay/public/styles/site-pages.css
```

当前主要问题不是“CSS 文件数量多”，而是：

1. 基础组件样式和页面样式混在一起。
2. 后期 polish / theme 覆盖层与早期基础文件重复定义同类组件。
3. 按钮已经有系统文件，但旧定义没有完全清理。
4. 表单输入和卡片面板还没有同等级的系统文件。
5. Chat / Admin 已经半模块化，但旧顶层文件仍残留。

---

## 2. Louge 当前 CSS 入口结构

入口文件：

```text
project/app/louge-roleplay/public/styles/site-pages.src.css
```

当前 import 顺序：

```css
@import url("./site-pages/00-core.css");
@import url("./site-pages/01-typography.css");
@import url("./site-pages/10-home.css");
@import url("./site-pages/11-home-polish.css");
@import url("./site-pages/12-public-characters.css");
@import url("./site-pages/20-admin.css");
@import url("./site-pages/21-admin-polish.css");
@import url("./site-pages/25-notifications.css");
@import url("./site-pages/26-admin-import.css");
@import url("./site-pages/27-tags.css");
@import url("./site-pages/28-font-management.css");
@import url("./site-pages/30-character-editor.css");
@import url("./site-pages/31-character-polish.css");
@import url("./site-pages/40-dashboard.css");
@import url("./site-pages/41-dashboard-polish.css");
@import url("./site-pages/42-dashboard-sections.css");
@import url("./site-pages/43-dashboard-responsive.css");
@import url("./site-pages/44-conversation-management.css");
@import url("./site-pages/50-chat.css");
@import url("./site-pages/51-chat-polish.css");
@import url("./site-pages/52-rich-content.css");
@import url("./site-pages/53-mobile-chat.css");
@import url("./site-pages/54-message-action-modal.css");
@import url("./site-pages/55-chat-branch-switcher.css");
@import url("./site-pages/60-auth.css");
@import url("./site-pages/61-register.css");
@import url("./site-pages/70-shared-utilities.css");
@import url("./site-pages/80-chat-polish.css");
@import url("./site-pages/90-profile.css");
@import url("./site-pages/91-profile-polish.css");
@import url("./site-pages/95-polish.css");
@import url("./site-pages/96-warm-deepspace-ui.css");
@import url("./site-pages/97-button-system.css");
@import url("./site-pages/98-chat-background-compat.css");
```

从顺序可以看出，`95/96/97/98` 是后期覆盖层性质较强的文件。它们能快速统一视觉，但也导致与前面的早期页面样式出现大量重叠。

---

## 3. 相同目的样式文件分类

### 3.1 按钮样式

#### 主要相关文件

```text
project/app/louge-roleplay/public/styles/site-pages/97-button-system.css
project/app/louge-roleplay/public/styles/site-pages/00-core.css
project/app/louge-roleplay/public/styles/site-pages/01-typography.css
project/app/louge-roleplay/public/styles/shared-feedback.css
project/app/louge-roleplay/public/styles/site-pages/12-public-characters.css
project/app/louge-roleplay/public/styles/site-pages/43-dashboard-responsive.css
project/app/louge-roleplay/public/styles/site-pages/96-warm-deepspace-ui.css
```

#### 典型重复 / 重叠选择器

```text
.submit-btn
.btn-brand
.btn-secondary
.btn-danger
.inline-btn
.quick-link
.quick-link.is-disabled
.feedback-submit-btn
.dashboard-actions-row
```

#### 文件职责判断

- `97-button-system.css`：已经是按钮系统主文件，应该作为唯一按钮视觉定义来源。
- `00-core.css`：仍保留 `.btn-brand`、`.submit-btn`、`.btn-secondary`、`.btn-danger` 等完整按钮样式。
- `01-typography.css`：包含 `.quick-link`、`.inline-btn` 等按钮/链接类的字体与基础视觉。
- `shared-feedback.css`：单独定义 `.feedback-submit-btn`。
- `12-public-characters.css`：定义 `.quick-link.is-disabled` 等按钮状态。
- `43-dashboard-responsive.css`：定义 dashboard 中按钮响应式布局。
- `96-warm-deepspace-ui.css`：有部分按钮视觉覆盖。

#### 结论

按钮样式已经有中心化文件，但旧样式还留在 core/page/polish 文件中。当前主要依赖 import 顺序覆盖，维护时容易出现“改一个按钮要查多个文件”的情况。

#### 建议

1. 保留 `97-button-system.css` 作为唯一按钮系统。
2. `00-core.css` 只保留按钮 reset 或最低限度结构，不再定义完整外观。
3. 将 `shared-feedback.css` 中 `.feedback-submit-btn` 的视觉部分迁入 `97-button-system.css`。
4. 页面文件只保留布局规则，例如按钮容器的 `gap`、`width: 100%`、对齐方式等。
5. `.quick-link.is-disabled` 等状态应统一放进 `97-button-system.css`。

#### 建议目标结构

```text
site-pages/97-button-system.css     # 统一按钮外观、尺寸、状态、disabled、hover/focus
site-pages/page-specific.css        # 仅保留页面布局，例如按钮所在容器的排布
```

---

### 3.2 输入框 / 表单样式

#### 主要相关文件

```text
project/app/louge-roleplay/public/styles/site-pages/00-core.css
project/app/louge-roleplay/public/styles/site-pages/96-warm-deepspace-ui.css
project/app/louge-roleplay/public/styles/site-pages/27-tags.css
project/app/louge-roleplay/public/styles/site-pages/30-character-editor.css
project/app/louge-roleplay/public/styles/site-pages/61-register.css
project/app/louge-roleplay/public/styles/site-pages/90-profile.css
project/app/louge-roleplay/public/styles/site-pages/admin/00-core.css
project/app/louge-roleplay/public/styles/site-pages/admin/20-config.css
project/app/louge-roleplay/public/styles/site-pages/admin/50-users-permissions.css
project/app/louge-roleplay/public/styles/site-pages/notifications/20-admin-notifications.css
project/app/louge-roleplay/public/styles/site-pages/notifications/30-support-admin.css
```

#### 典型重复 / 重叠选择器与目的

```text
input, textarea, select
input::placeholder, textarea::placeholder
input:focus, textarea:focus, select:focus
.field-group
.field-grid
.admin-form-grid
.search-field
.settings-form
.compact-admin-form
.editor-form
```

#### 文件职责判断

- `00-core.css`：定义基础 `input, textarea, select`。
- `96-warm-deepspace-ui.css`：再次覆盖基础 `input, textarea, select` 的视觉。
- `27-tags.css`：tag input 专用输入控件。
- `30-character-editor.css`：角色编辑页的 field group、textarea 高度、上传 input。
- `61-register.css`：注册页的 field-card/input-stack。
- `90-profile.css`：profile/settings 表单。
- `admin/00-core.css`：后台 search field。
- `admin/20-config.css`：配置表单。
- `admin/50-users-permissions.css`：compact admin form。
- `notifications/*`：通知与客服后台表单。

#### 结论

基础输入控件至少在 `00-core.css` 和 `96-warm-deepspace-ui.css` 中重复定义。其他页面再做特化覆盖，导致表单视觉维护分散。

#### 建议

新增基础表单系统文件：

```text
project/app/louge-roleplay/public/styles/site-pages/02-forms.css
```

建议迁入内容：

```text
input, textarea, select
placeholder
hover/focus/disabled
checkbox/radio 基础样式
.field-group
.field-grid
.form-message
.search-field 的基础结构
```

页面文件只保留：

```text
特定页面 textarea min-height
特定页面 grid columns
特定页面上传控件布局
特定业务表单的局部差异
```

我更推荐文件名 `02-forms.css`，因为表单是基础层，应在页面文件前加载，而不是像 `97-button-system.css` 一样放在很后面作为覆盖层。

---

### 3.3 卡片 / 面板 / Surface 样式

#### 主要相关文件

```text
project/app/louge-roleplay/public/styles/site-pages/00-core.css
project/app/louge-roleplay/public/styles/site-pages/10-home.css
project/app/louge-roleplay/public/styles/site-pages/12-public-characters.css
project/app/louge-roleplay/public/styles/site-pages/30-character-editor.css
project/app/louge-roleplay/public/styles/site-pages/40-dashboard.css
project/app/louge-roleplay/public/styles/site-pages/42-dashboard-sections.css
project/app/louge-roleplay/public/styles/site-pages/50-chat.css
project/app/louge-roleplay/public/styles/site-pages/90-profile.css
project/app/louge-roleplay/public/styles/site-pages/95-polish.css
project/app/louge-roleplay/public/styles/site-pages/96-warm-deepspace-ui.css
project/app/louge-roleplay/public/styles/site-pages/98-chat-background-compat.css
project/app/louge-roleplay/public/styles/site-pages/admin/50-users-permissions.css
```

#### 典型重复 / 重叠选择器

```text
.panel
.section-card
.character-card
.editor-card
.profile-card
.feedback-card
.sidebar-card
.compose-card
.hero-card
.dashboard-hero-card
.character-dashboard-card
.empty-panel
.empty-state
```

#### 文件职责判断

- `96-warm-deepspace-ui.css`：卡片/面板覆盖最多，是当前视觉主题主覆盖层。
- `95-polish.css`：也包含较多通用 polish 面板样式。
- `00-core.css`：有 `.empty-panel`、`.empty-state` 等基础状态。
- `10-home.css`、`12-public-characters.css`、`30-character-editor.css`、`40-dashboard.css`、`50-chat.css`、`90-profile.css`：各页面分别定义自己的 card/panel。
- `98-chat-background-compat.css`：对 chat 区域与卡片背景进行兼容性覆盖。

#### 结论

这不是单纯重复，而是同一视觉语言的 surface/card 被每个页面各写一遍。`95-polish.css` 与 `96-warm-deepspace-ui.css` 像是后期统一提质时加上的覆盖层，与早期页面文件重叠明显。

#### 建议

新增：

```text
project/app/louge-roleplay/public/styles/site-pages/03-surfaces.css
```

建议抽出通用 primitive：

```text
.surface
.surface-card
.surface-panel
.surface-muted
.section-card
.empty-state
.empty-panel
```

页面文件只保留布局和业务差异，例如：

```text
.dashboard-hero-card 的 grid 布局
.character-card 的图片比例
.chat sidebar 的宽度
profile page 的局部间距
```

---

### 3.4 Chat 样式

#### 主要相关文件

```text
project/app/louge-roleplay/public/styles/site-pages/50-chat.css
project/app/louge-roleplay/public/styles/site-pages/51-chat-polish.css
project/app/louge-roleplay/public/styles/site-pages/52-rich-content.css
project/app/louge-roleplay/public/styles/site-pages/53-mobile-chat.css
project/app/louge-roleplay/public/styles/site-pages/54-message-action-modal.css
project/app/louge-roleplay/public/styles/site-pages/55-chat-branch-switcher.css
project/app/louge-roleplay/public/styles/site-pages/80-chat-polish.css
project/app/louge-roleplay/public/styles/site-pages/98-chat-background-compat.css
project/app/louge-roleplay/public/styles/site-pages/chat-polish/00-base.css
project/app/louge-roleplay/public/styles/site-pages/chat-polish/10-linear-layout.css
project/app/louge-roleplay/public/styles/site-pages/chat-polish/20-message-actions.css
project/app/louge-roleplay/public/styles/site-pages/chat-polish/30-header-menu-compose.css
project/app/louge-roleplay/public/styles/site-pages/chat-polish/40-responsive-toast.css
```

#### 典型重复 / 重叠目的

```text
聊天页基础布局
聊天页 polish
移动端聊天修正
消息操作弹窗
消息 action menu
header/menu/compose
toast/responsive
聊天背景兼容
rich content / bubble rich
```

#### 结论

Chat 区域历史层比较重，同时存在：

```text
51-chat-polish.css
80-chat-polish.css
chat-polish/ 子目录
98-chat-background-compat.css
```

这些文件目的接近，都是聊天页提质、布局修补、兼容背景、动作菜单/弹窗等。

#### 建议

推荐保留以下结构：

```text
50-chat.css                            # 聊天基础布局
52-rich-content.css                    # 富文本内容
54-message-action-modal.css            # 消息操作弹窗，后续可并入 chat-polish
55-chat-branch-switcher.css            # 分支切换器，保持独立也可以
site-pages/chat-polish/00-base.css
site-pages/chat-polish/10-linear-layout.css
site-pages/chat-polish/20-message-actions.css
site-pages/chat-polish/30-header-menu-compose.css
site-pages/chat-polish/40-responsive-toast.css
```

逐步迁移 / 合并：

```text
51-chat-polish.css      -> site-pages/chat-polish/*
80-chat-polish.css      -> site-pages/chat-polish/*
98-chat-background-compat.css -> site-pages/chat-polish/* 或 50-chat.css 中的兼容段
```

---

### 3.5 Admin 样式

#### 主要相关文件

```text
project/app/louge-roleplay/public/styles/site-pages/20-admin.css
project/app/louge-roleplay/public/styles/site-pages/21-admin-polish.css
project/app/louge-roleplay/public/styles/site-pages/26-admin-import.css
project/app/louge-roleplay/public/styles/site-pages/admin/00-core.css
project/app/louge-roleplay/public/styles/site-pages/admin/10-lists-forms.css
project/app/louge-roleplay/public/styles/site-pages/admin/20-config.css
project/app/louge-roleplay/public/styles/site-pages/admin/30-audit.css
project/app/louge-roleplay/public/styles/site-pages/admin/40-plans-responsive.css
project/app/louge-roleplay/public/styles/site-pages/admin/50-users-permissions.css
```

#### 结论

Admin 已经开始模块化到：

```text
site-pages/admin/
```

但旧的顶层文件仍在：

```text
20-admin.css
21-admin-polish.css
26-admin-import.css
```

这会让后续维护者不知道 admin 样式到底该改顶层还是子目录。

#### 建议迁移方向

```text
20-admin.css          -> admin/00-core.css
21-admin-polish.css   -> admin/10-lists-forms.css 或 admin/00-core.css
26-admin-import.css   -> 新建 admin/25-import.css
```

最终目标：

```text
site-pages/admin/00-core.css
site-pages/admin/10-lists-forms.css
site-pages/admin/20-config.css
site-pages/admin/25-import.css
site-pages/admin/30-audit.css
site-pages/admin/40-plans-responsive.css
site-pages/admin/50-users-permissions.css
```

顶层 `site-pages/` 不再散落 admin 细节文件。

---

### 3.6 Notifications 样式

#### 主要相关文件

```text
project/app/louge-roleplay/public/styles/site-pages/25-notifications.css
project/app/louge-roleplay/public/styles/site-pages/notifications/00-overlay.css
project/app/louge-roleplay/public/styles/site-pages/notifications/10-inline.css
project/app/louge-roleplay/public/styles/site-pages/notifications/20-admin-notifications.css
project/app/louge-roleplay/public/styles/site-pages/notifications/25-responsive.css
project/app/louge-roleplay/public/styles/site-pages/notifications/30-support-admin.css
project/app/louge-roleplay/public/styles/site-pages/notifications/40-site-messages.css
project/app/louge-roleplay/public/styles/site-pages/notifications/50-markdown-body.css
```

#### 结论

Notifications 这一组结构相对清晰。主要问题是顶层 `25-notifications.css` 和子目录 `notifications/*` 并存。

#### 建议

1. 如果 `25-notifications.css` 内容很少，可以合并进：

```text
notifications/00-overlay.css
```

2. 如果 `50-markdown-body.css` 不只通知系统使用，后续可迁到：

```text
01-typography.css
```

或富文本系统：

```text
52-rich-content.css
```

---

## 4. 其他项目 CSS 情况

除 Louge 外，还存在以下项目 CSS：

```text
project/app/email-relay-web/public/styles.css
project/app/mysql-redis-observatory/public/styles/app.css
project/app/server-monitor-web/public/style.css
project/app/new-api/web/classic/src/index.css
project/app/new-api/web/default/src/styles/index.css
project/app/new-api/web/default/src/styles/theme.css
project/app/new-api/web/default/src/styles/theme-presets.css
project/website/sillytavern-character-parser/styles.css
project/website/tmp-momentsofus/style.css
project/website/tmp-xuejourney-markdown/style.css
project/search/searxng/...
```

这些属于不同项目或第三方项目。虽然也都有按钮、输入框、卡片、动画等样式，但不建议跨项目强行统一。

尤其 `project/search/searxng` 是第三方搜索项目，`project/app/new-api` 也有自己的前端体系。它们不应纳入 Louge 的 CSS 系统治理。

---

## 5. 建议的整理优先级

### 第一优先级：按钮系统

原因：

- 已有 `97-button-system.css`，最容易收口。
- 影响面清晰。
- 风险最低。
- 视觉回归最容易检查。

目标：

```text
所有按钮视觉定义只保留在 97-button-system.css。
页面文件只保留按钮布局规则。
```

---

### 第二优先级：表单输入系统

原因：

- `input, textarea, select` 在 `00-core.css` 和 `96-warm-deepspace-ui.css` 中重复定义。
- 输入框是全站基础组件，统一后后续维护收益很高。

目标：

```text
新增 02-forms.css。
统一 input / textarea / select / field-group / form-message 等基础表单样式。
```

---

### 第三优先级：Surface / Card 系统

原因：

- 视觉统一收益最大。
- 但牵涉页面最多，需要更谨慎。

目标：

```text
新增 03-surfaces.css。
抽出 surface/card/panel/empty-state primitives。
页面文件只保留布局和业务差异。
```

---

### 第四优先级：Chat / Admin 结构治理

原因：

- 这是结构治理，不只是样式去重。
- 适合在按钮、表单、surface 稳定后做。

目标：

```text
Chat 样式统一到 chat-polish/ 子目录。
Admin 样式统一到 admin/ 子目录。
顶层旧 polish / admin 文件逐步清理。
```

---

## 6. 推荐的目标目录结构

建议未来整理成：

```text
public/styles/
  shared-feedback.css
  site-pages.src.css
  site-pages.css
  site-pages/
    00-core.css
    01-typography.css
    02-forms.css
    03-surfaces.css

    10-home.css
    11-home-polish.css
    12-public-characters.css

    27-tags.css
    28-font-management.css
    30-character-editor.css
    31-character-polish.css

    40-dashboard.css
    41-dashboard-polish.css
    42-dashboard-sections.css
    43-dashboard-responsive.css
    44-conversation-management.css

    50-chat.css
    52-rich-content.css
    54-message-action-modal.css
    55-chat-branch-switcher.css

    60-auth.css
    61-register.css
    70-shared-utilities.css
    90-profile.css
    91-profile-polish.css

    96-warm-deepspace-ui.css
    97-button-system.css

    admin/
      00-core.css
      10-lists-forms.css
      20-config.css
      25-import.css
      30-audit.css
      40-plans-responsive.css
      50-users-permissions.css

    chat-polish/
      00-base.css
      10-linear-layout.css
      20-message-actions.css
      30-header-menu-compose.css
      40-responsive-toast.css

    notifications/
      00-overlay.css
      10-inline.css
      20-admin-notifications.css
      25-responsive.css
      30-support-admin.css
      40-site-messages.css
      50-markdown-body.css
```

其中建议逐步移除或合并：

```text
20-admin.css
21-admin-polish.css
25-notifications.css
26-admin-import.css
51-chat-polish.css
53-mobile-chat.css
80-chat-polish.css
95-polish.css
98-chat-background-compat.css
```

注意：这些文件不是马上删除，而是逐步迁移内容、验证无视觉回归后再清理。

---

## 7. 推荐执行方案

### 阶段 1：只整理按钮系统

操作：

1. 梳理 `97-button-system.css` 中已有按钮类。
2. 将 `00-core.css`、`01-typography.css`、`shared-feedback.css`、`12-public-characters.css` 中的按钮视觉定义迁入/合并。
3. 页面文件只保留布局性按钮样式。
4. 重新构建 CSS。
5. 跑构建与 smoke test。
6. 用浏览器检查首页、登录/注册、dashboard、chat、admin。

验证：

```bash
npm run build:css
npm run build
npm run i18n:check
npm run smoke:test
```

如涉及线上发布，还应：

```text
更新静态资源 query version
重启 ai-roleplay-site.service
检查 /healthz
检查线上 CSS 是否已刷新
```

---

### 阶段 2：新增 `02-forms.css`

操作：

1. 将基础 `input, textarea, select` 从 `00-core.css` 与 `96-warm-deepspace-ui.css` 中收敛到 `02-forms.css`。
2. 抽出 `.field-group`、`.field-grid`、`.form-message`。
3. 页面文件保留特定布局。
4. 检查注册、登录、角色编辑、profile、admin config、notification compose。

---

### 阶段 3：新增 `03-surfaces.css`

操作：

1. 抽出基础 card/panel/surface/empty-state。
2. 将 `95-polish.css` 和 `96-warm-deepspace-ui.css` 中的通用 surface 部分逐步迁移。
3. 页面文件只保留布局与业务差异。

风险：

- 页面视觉可能有轻微变化。
- 需要更完整的截图对比。

---

### 阶段 4：Chat/Admin 结构治理

操作：

1. 将 chat polish 相关文件合并到 `chat-polish/`。
2. 将顶层 admin 文件合并到 `admin/`。
3. 清理旧文件 import。
4. 做完整 UI 回归。

---

## 8. 总结

当前 Louge CSS 的重复目的文件主要集中在：

```text
按钮：97-button-system.css 与 00-core.css / 01-typography.css / shared-feedback.css 等重叠
表单：00-core.css 与 96-warm-deepspace-ui.css 以及多个页面表单文件重叠
卡片：95-polish.css / 96-warm-deepspace-ui.css 与多个页面 card/panel 文件重叠
Chat：51-chat-polish.css / 80-chat-polish.css / chat-polish/* / 98-chat-background-compat.css 目的接近
Admin：顶层 admin 文件与 admin/ 子目录并存
Notifications：顶层 25-notifications.css 与 notifications/ 子目录并存
```

最稳妥的下一步是：

```text
先整理按钮系统。
```

因为它已经有中心文件，迁移风险最小，收益最直接。
