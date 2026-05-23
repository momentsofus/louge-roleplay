# 前后端拆分与单路由启动说明

楼阁当前采用“目录拆分、单 Node 路由统一承载”的部署方式：

```text
src/server.js                 # 一键启动入口，只负责 bootstrap 与 app.listen
src/backend/app.js            # Express app 装配：中间件、静态资源、业务路由、错误处理
src/backend/csp.js            # CSP / 前端资源来源声明
src/backend/routes/           # 后端页面路由、API 路由、聊天流式 NDJSON 路由
src/frontend/public/          # 前端静态资源源码与构建产物
public -> src/frontend/public # 兼容旧脚本、模板路径与线上 /public URL 的软链接
```

## 统一路由

- 外部只需要访问同一个站点路由：`https://aicafe.momentsofus.cn`。
- Nginx 只代理到一个 Node 端口：`127.0.0.1:3217`。
- Express 内部统一挂载：
  - 页面：`/`、`/login`、`/dashboard`、`/chat/:conversationId` 等。
  - API：`/api/*`。
  - 聊天流式接口：`/chat/:conversationId/*/stream`，保持 NDJSON streaming。
  - 静态资源：`/public/*`，实际读取 `src/frontend/public/`。

## 一键启动

开发/生产都仍通过同一个入口启动：

```bash
npm run start
```

对应：

```bash
node src/server.js
```

systemd 服务也应该只指向这一条入口：

```text
WorkingDirectory=/opt/openclaw/workspace/project/app/louge-roleplay
ExecStart=/root/.nvm/versions/node/v24.15.0/bin/node /opt/openclaw/workspace/project/app/louge-roleplay/src/server.js
```

## 检查清单

拆分或部署后至少跑：

```bash
npm run build
npm run render-pages:test
npm run i18n:check
npm run smoke:test
npm run health:check
```

系统层检查：

```bash
systemctl cat ai-roleplay-site.service
systemctl status ai-roleplay-site.service --no-pager
nginx -t
curl -fsS http://127.0.0.1:3217/healthz
curl -fsS https://aicafe.momentsofus.cn/healthz
```

## 注意

- `/public` 这个 URL 不变，避免破坏浏览器缓存、模板引用、上传图片路径和站内已存图片路径。
- 仓库根目录保留 `public` 软链接，是为了兼容现有构建脚本、CI 检查、文档生成脚本与历史路径；真实前端文件在 `src/frontend/public/`。
- 不使用 Docker；当前生产基线仍是 systemd + Nginx + MySQL + Redis。
