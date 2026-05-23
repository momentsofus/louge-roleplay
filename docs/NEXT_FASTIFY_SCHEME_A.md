# 楼阁 Next.js + Fastify 方案 A 部署说明

方案 A 将前端和后端拆成两个独立进程，由 Nginx 分流：

```text
Browser
  -> Nginx :443
      /                 -> Next.js :3218
      /_next/*          -> Next.js :3218
      /api/*            -> Fastify :3217
      /chat/*           -> Fastify :3217
      /healthz          -> Fastify :3217
      /public/uploads/* -> Fastify :3217 或 Nginx static
```

## 进程

### Fastify 后端

```bash
cd /opt/openclaw/workspace/project/app/louge-roleplay
npm run start
```

默认端口：`3217`。

职责：

- `/api/*`
- `/chat/*` 流式 NDJSON
- `/healthz`
- auth/session/csrf
- MySQL / Redis / Provider / 上传

### Next.js 前端

```bash
cd /opt/openclaw/workspace/project/app/louge-roleplay
NEXT_PUBLIC_API_BASE=http://127.0.0.1:3217 NEXT_PORT=3218 npm run frontend:start
```

默认端口：`3218`。

职责：

- 页面路由
- React 组件
- Next SSR/RSC
- 前端静态资源

## systemd 示例

### 后端服务

```ini
[Unit]
Description=Louge Fastify API
After=network.target mysql.service redis-server.service

[Service]
Type=simple
WorkingDirectory=/opt/openclaw/workspace/project/app/louge-roleplay
Environment=NODE_ENV=production
ExecStart=/root/.nvm/versions/node/v24.15.0/bin/node /opt/openclaw/workspace/project/app/louge-roleplay/src/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

### 前端服务

```ini
[Unit]
Description=Louge Next.js Frontend
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/openclaw/workspace/project/app/louge-roleplay/src/frontend/next
Environment=NODE_ENV=production
Environment=NEXT_PUBLIC_API_BASE=http://127.0.0.1:3217
Environment=NEXT_PORT=3218
ExecStart=/root/.nvm/versions/node/v24.15.0/bin/node /opt/openclaw/workspace/project/app/louge-roleplay/src/frontend/next/.next/standalone/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

## Nginx 分流示例

```nginx
location /api/ {
  proxy_pass http://127.0.0.1:3217;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}

location /chat/ {
  proxy_pass http://127.0.0.1:3217;
  proxy_http_version 1.1;
  proxy_buffering off;
  proxy_cache off;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}

location = /healthz {
  proxy_pass http://127.0.0.1:3217;
}

location /public/uploads/ {
  proxy_pass http://127.0.0.1:3217;
}

location / {
  proxy_pass http://127.0.0.1:3218;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

## 验证

```bash
npm run frontend:build
npm run render-pages:test
npm run smoke:test
curl -fsS http://127.0.0.1:3217/healthz
curl -fsS http://127.0.0.1:3218/
```
