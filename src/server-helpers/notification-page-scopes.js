/**
 * @file src/server-helpers/notification-page-scopes.js
 * @description 站内通知“显示页面”范围注册表。新增前台/后台页面时优先在这里登记，避免模板、校验和渲染推断各自写死。
 */

'use strict';

const NOTIFICATION_PAGE_SCOPES = [
  { key: 'global', label: '全局显示', views: [] },
  { key: 'home', label: '首页显示', views: ['home'] },
  { key: 'dashboard', label: '控制台显示', views: ['dashboard'] },
  { key: 'chat', label: '聊天页显示', views: ['chat'] },
  {
    key: 'characters',
    label: '角色页显示',
    views: ['public-characters', 'public-character-detail', 'character-new'],
  },
  { key: 'profile', label: '个人资料页显示', views: ['profile'] },
  { key: 'conversations', label: '会话管理显示', views: ['conversations'] },
  { key: 'messages', label: '站内信显示', views: ['site-messages'] },
  { key: 'support', label: '帮助与反馈显示', views: ['support-tickets', 'support-ticket-detail'] },
  { key: 'bug_support', label: '报错反馈页显示', views: [] },
  { key: 'auth', label: '登录注册页显示', views: ['login', 'register'] },
  { key: 'admin', label: '管理后台显示', views: [], viewPrefix: 'admin' },
];

const NOTIFICATION_PAGE_SCOPE_KEYS = new Set(NOTIFICATION_PAGE_SCOPES.map((item) => item.key));

function normalizeNotificationPageScope(value = '') {
  const scope = String(value || '').trim();
  return NOTIFICATION_PAGE_SCOPE_KEYS.has(scope) ? scope : 'global';
}

function isNotificationPageScope(value = '') {
  return NOTIFICATION_PAGE_SCOPE_KEYS.has(String(value || '').trim());
}

function inferNotificationPageScope(view = '') {
  const normalized = String(view || '').trim();
  const matched = NOTIFICATION_PAGE_SCOPES.find((scope) => {
    if (Array.isArray(scope.views) && scope.views.includes(normalized)) return true;
    if (scope.viewPrefix && normalized.startsWith(scope.viewPrefix)) return true;
    return false;
  });
  return matched ? matched.key : 'global';
}

function getNotificationPageScopeOptions(t = (key) => key) {
  return NOTIFICATION_PAGE_SCOPES.map((scope) => [scope.key, t(scope.label)]);
}

module.exports = {
  NOTIFICATION_PAGE_SCOPES,
  NOTIFICATION_PAGE_SCOPE_KEYS,
  getNotificationPageScopeOptions,
  inferNotificationPageScope,
  isNotificationPageScope,
  normalizeNotificationPageScope,
};
