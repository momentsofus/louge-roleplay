#!/usr/bin/env node
/**
 * @file scripts/test-render-pages.js
 * @description EJS 页面拆分后的渲染冒烟测试，覆盖曾因 include 局部变量丢失而报错的页面。
 */

'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const ejs = require('ejs');
const viewModel = require('../src/server-helpers/view-models');
const { translate } = require('../src/i18n');

const viewsDir = path.join(process.cwd(), 'src/views');
const t = (key, vars) => translate('zh-CN', key, vars);
const common = {
  t,
  locale: 'zh-CN',
  viewModel,
  locals: {},
  cspNonce: 'test-nonce',
  assetUrl: (value) => value,
  escapeHtml: (value) =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;'),
  currentUser: { id: 1, username: 'tester', role: 'admin' },
};

async function renderView(view, data) {
  return ejs.renderFile(path.join(viewsDir, view), {
    ...common,
    ...data,
    locals: { ...common.locals, ...(data.locals || {}) },
  });
}

async function testDashboard() {
  const html = await renderView('dashboard.ejs', {
    title: '控制台',
    user: { id: 1, username: 'tester', role: 'admin', status: 'active', public_id: 'L0001' },
    characters: [
      { id: 2, name: '角色', summary: '简介', visibility: 'public', created_at: '2026-05-21' },
    ],
    conversations: [
      {
        id: 3,
        title: '对话',
        character_name: '角色',
        updated_at: '2026-05-21',
        display_updated_at: '2026-05-21 17:00',
      },
    ],
    subscription: {
      plan_name: '基础权益',
      plan_description: '测试',
      billing_mode: 'hybrid',
      priority_weight: 1,
      concurrency_limit: 1,
      request_quota: 100,
      token_quota: 1000,
      max_output_tokens: 2048,
    },
    quota: {
      usage: { usedRequests: 2, usedTokens: 20 },
      remainingRequests: 98,
      remainingTokens: 980,
      activeInstances: [{ instance_type: 'base', title: '基础权益' }],
      accounts: [],
      models: [{ modelKey: 'standard', isDefault: true, requestMultiplier: 1, tokenMultiplier: 1 }],
    },
    entitlements: {
      instances: [{ instance_type: 'base', title: '基础权益' }],
      accounts: [],
      models: [{ modelKey: 'standard', isDefault: true, requestMultiplier: 1, tokenMultiplier: 1 }],
    },
    unreadSiteMessages: 1,
    unreadSupportTickets: 0,
  });
  assert.match(html, /欢迎回来/);
  assert.match(html, /最近会话/);
}

async function testPublicCharacters() {
  const html = await renderView('public-characters.ejs', {
    characters: [
      {
        id: 4,
        name: '公开角色',
        summary: '公开简介',
        tags: [{ name: '治愈' }],
        heat_score: 10,
        created_at: '2026-05-21',
      },
    ],
    pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1, hasPrev: false, hasNext: false },
    filters: { keyword: '', sort: 'heat', tags: [], tagMode: 'or' },
    availableTags: [{ name: '治愈', usage_count: 1 }],
    showNsfw: false,
  });
  assert.match(html, /公开角色/);
  assert.match(html, /公开简介/);
}

async function testCharacterNewCreateMode() {
  const html = await renderView('character-new.ejs', {
    mode: 'new',
    character: {},
    form: {},
    extraPromptItems: [],
  });
  assert.match(html, /创建角色/);
  assert.doesNotMatch(html, /删除这个角色/);
}

async function testCharacterNewEditMode() {
  const html = await renderView('character-new.ejs', {
    mode: 'edit',
    character: { id: 42 },
    form: { name: '角色', visibility: 'public' },
    extraPromptItems: [],
  });
  assert.match(html, /保存角色/);
  assert.match(html, /开启新对话/);
}

async function testAdminSupportTicketDetail() {
  const html = await renderView('admin-support-ticket-detail.ejs', {
    ticket: {
      id: 5,
      ticket_code: 'T-1',
      title: '测试工单',
      status: 'open',
      statusLabel: '新建',
      priority: 'normal',
      priorityLabel: '普通',
      category: 'bug',
      categoryLabel: '故障/报错',
      user_id: 1,
      username: 'tester',
      public_id: 'L0001',
      created_at: '2026-05-21T17:00:00',
    },
    messages: [
      {
        message_type: 'user',
        sender_username: 'tester',
        body: '报错',
        created_at: '2026-05-21T17:00:00',
      },
    ],
    users: [{ id: 9, username: 'admin', role: 'admin' }],
  });
  assert.match(html, /测试工单/);
  assert.match(html, /更新工单属性/);
}

async function main() {
  await testDashboard();
  await testPublicCharacters();
  await testCharacterNewCreateMode();
  await testCharacterNewEditMode();
  await testAdminSupportTicketDetail();
  console.log('Render pages test passed.');
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
