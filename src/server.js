import http from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import ejs from 'ejs';
import * as data from './data.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const root = normalize(join(__dirname, '..'));
const viewsDir = join(root, 'views');
const publicDir = join(root, 'public');
const port = Number(process.env.PORT || 3217);

const icons = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
  message: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 14a4 4 0 0 1-4 4H8l-5 4V6a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21a8 8 0 1 0-16 0"/><circle cx="12" cy="8" r="4"/></svg>',
  compass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m14.5 9.5-2 5-5 2 2-5z"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7z"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 1v6m0 6v6m11-7h-6m-6 0H1m17-7-4 4m-4 4-4 4m12 0-4-4m-4-4-4-4"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>',
  panel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12h6M9 16h6M9 8h6"/><rect x="3" y="4" width="18" height="16" rx="2"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
};

const routes = {
  '/': { activeNav: 'home', title: '首页', view: 'pages-home.ejs' },
  '/dashboard': { activeNav: 'home', title: '首页', view: 'pages-home.ejs' },
  '/chat': { activeNav: 'chat', title: '对话', view: 'pages-chat.ejs' },
  '/conversations': { activeNav: 'chat', title: '对话', view: 'pages-chat.ejs' },
  '/characters': { activeNav: 'characters', title: '我的角色', view: 'pages-characters.ejs' },
  '/plaza': { activeNav: 'plaza', title: '公共广场', view: 'pages-plaza.ejs' },
  '/memory': { activeNav: 'memory', title: '记忆库', view: 'pages-memory.ejs' },
  '/profile': { activeNav: 'profile', title: '个人资料', view: 'pages-profile.ejs' },
  '/settings': { activeNav: 'prefs', title: '偏好设置', view: 'pages-settings.ejs' },
  '/security': { activeNav: 'security', title: '安全中心', view: 'pages-security.ejs' },
  '/tickets': { activeNav: 'tickets', title: '工单', view: 'pages-tickets.ejs' },
  '/console': { activeNav: 'console', title: '控制台', view: 'pages-console.ejs' },
  '/notifications': { activeNav: 'notify', title: '站内通知', view: 'pages-notifications.ejs' },
  '/plans': { activeNav: 'plans', title: '模型与套餐', view: 'pages-plans.ejs' },
};

function renderView(view, locals) {
  const template = readFileSync(join(viewsDir, view), 'utf8');
  return ejs.render(template, locals, { filename: join(viewsDir, view) });
}

function renderPage(route, extra = {}) {
  const locals = { ...data, icons, activeNav: route.activeNav, pageTitle: route.title, ...extra };
  const body = renderView(route.view, locals);
  return renderView('layout.ejs', { ...locals, body });
}

function renderGeneric(pathname) {
  const map = {
    '/security': ['security', '安全中心', 'SECURITY · 安全中心', '管理登录状态、设备与关键操作确认。', '安全中心已准备', '这里展示设备记录与安全状态，不做后端请求。'],
    '/tickets': ['tickets', '工单', 'TICKETS · 工单', '查看来信、反馈与处理进度。', '工单页面已准备', '这里展示工单列表与状态，不做后端请求。'],
    '/console': ['console', '控制台', 'CONSOLE · 控制台', '集中查看站内状态与内容管理入口。', '控制台页面已准备', '这里展示内容概览与快捷入口。'],
    '/notifications': ['notify', '站内通知', 'NOTIFICATIONS · 站内通知', '查看与你相关的提示和更新。', '通知页面已准备', '这里展示通知与偏好。'],
    '/plans': ['plans', '模型与套餐', 'PLANS · 模型与套餐', '查看当前权益与可用档位。', '套餐页面已准备', '这里仅展示套餐档位，不接支付或跳转。'],
  };
  const item = map[pathname] || ['home', '页面', 'LOUGE · 楼阁', '页面已经准备。', '页面已创建', '这里是后续内容入口。'];
  const [activeNav, pageTitleOnly, pageKicker, pageDesc, emptyTitle, emptyDesc] = item;
  const locals = { ...data, icons, activeNav, pageTitle: pageTitleOnly, pageTitleOnly, pageKicker, pageDesc, emptyTitle, emptyDesc };
  const body = renderView('pages-generic.ejs', locals);
  return renderView('layout.ejs', { ...locals, body });
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'not_found' }));
      return;
    }
    const staticPath = normalize(join(publicDir, decodeURIComponent(url.pathname)));
    if (url.pathname !== '/' && staticPath.startsWith(publicDir) && existsSync(staticPath) && statSync(staticPath).isFile()) {
      const ext = extname(staticPath);
      const type = ext === '.css' ? 'text/css; charset=utf-8' : ext === '.js' ? 'text/javascript; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' });
      createReadStream(staticPath).pipe(res);
      return;
    }
    const route = routes[url.pathname];
    const html = route ? renderPage(route) : renderGeneric(url.pathname);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache, no-store, must-revalidate' });
    res.end(html);
  } catch (error) {
    console.error(error);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(port, '0.0.0.0', () => console.log(`Louge enterprise EJS listening on ${port}`));
