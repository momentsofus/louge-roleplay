#!/usr/bin/env node
/**
 * @file scripts/test-next-page-parsers.js
 * @description Guards the Next frontend HTML adapters against legacy EJS class-name drift.
 */

'use strict';

require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ejs = require('ejs');
const viewModel = require('../src/server-helpers/view-models');
const { translate } = require('../src/i18n');

function decodeEntities(value = '') {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x2F;/g, '/')
    .trim();
}

function stripTags(value = '') {
  return decodeEntities(
    value
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
  );
}

function attr(source, name) {
  const re = new RegExp(`${name}=["']([^"']*)["']`, 'i');
  return decodeEntities(source.match(re)?.[1] || '');
}

function blocks(html, className) {
  const out = [];
  const marker = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<([a-z0-9-]+)([^>]*class=["'][^"']*${marker}[^"']*["'][^>]*)>`, 'gi');
  let match = re.exec(html);
  while (match) {
    const tag = match[1];
    const start = match.index;
    const pos = re.lastIndex;
    let depth = 1;
    const tagRe = new RegExp(`</?${tag}\\b[^>]*>`, 'gi');
    tagRe.lastIndex = pos;
    let tagMatch = tagRe.exec(html);
    while (tagMatch) {
      if (tagMatch[0][1] === '/') depth -= 1;
      else depth += 1;
      if (depth === 0) {
        out.push(html.slice(start, tagRe.lastIndex));
        re.lastIndex = tagRe.lastIndex;
        break;
      }
      tagMatch = tagRe.exec(html);
    }
    match = re.exec(html);
  }
  return out;
}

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
  currentUser: { id: 1, username: 'tester', role: 'user' },
};

async function renderView(view, data) {
  return ejs.renderFile(path.join(viewsDir, view), {
    ...common,
    ...data,
    locals: { ...common.locals, ...(data.locals || {}) },
  });
}

function readNextPage(relativePath) {
  return fs.readFileSync(path.join(process.cwd(), 'src/frontend/next/app', relativePath), 'utf8');
}

async function testDashboardAdapter() {
  const source = readNextPage('dashboard/page.tsx');
  assert.match(source, /LegacyPage/, 'dashboard must render the legacy EJS dashboard through Next');

  const html = await renderView('dashboard.ejs', {
    title: '控制台',
    user: { id: 1, username: 'tester', role: 'user', status: 'active', public_id: 'L0001' },
    characters: [
      { id: 2, name: '自建角色', summary: '自建简介', visibility: 'private', created_at: '2026-05-24' },
    ],
    conversations: [
      { id: 3, title: '自己的会话', character_name: '自建角色', updated_at: '2026-05-24', display_updated_at: '2026-05-24 10:00' },
    ],
    subscription: null,
    quota: null,
    entitlements: { instances: [], accounts: [], models: [] },
    unreadSiteMessages: 0,
    unreadSupportTickets: 0,
  });

  const conversations = blocks(html, 'timeline-item').slice(0, 3).map((block) => stripTags(block));
  const characters = blocks(html, 'character-dashboard-card').slice(0, 4).map((block) => stripTags(block));
  assert.equal(conversations.length, 1);
  assert.match(conversations[0], /自己的会话/);
  assert.equal(characters.length, 1);
  assert.match(characters[0], /自建角色/);
}

async function testConversationsAdapter() {
  const source = readNextPage('conversations/page.tsx');
  assert.match(source, /LegacyPage/, 'conversation list must render the legacy EJS page through Next');

  const html = await renderView('conversations.ejs', {
    title: '会话管理',
    originalUrl: '/conversations',
    filters: { q: '', status: 'active', characterId: 0, sort: 'updated_desc' },
    notice: '',
    buildPageUrl: () => '/conversations',
    conversationResult: {
      conversations: [
        {
          id: 5,
          title: '自己的列表会话',
          character_name: '自建角色',
          status: 'active',
          message_count: 2,
          selected_model_mode: 'default',
          latest_message_preview: '最新消息',
          latest_sender_type: 'assistant',
          created_at: '2026-05-24',
          updated_at: '2026-05-24',
          display_created_at: '2026-05-24 09:00',
          display_updated_at: '2026-05-24 10:00',
          character_id: 2,
        },
      ],
      total: 1,
      page: 1,
      pageSize: 12,
      totalPages: 1,
      filters: { q: '', status: 'active', characterId: 0, sort: 'updated_desc' },
    },
  });

  const cards = blocks(html, 'conversations-card').concat(blocks(html, 'conversation-manager-card')).map((card) => ({
    id: attr(card, 'value'),
    href: card.match(/href=["'](\/chat\/\d+)["']/)?.[1] || '',
    text: stripTags(card),
  }));
  assert.equal(cards.length, 1);
  assert.equal(cards[0].id, '5');
  assert.equal(cards[0].href, '/chat/5');
  assert.match(cards[0].text, /自己的列表会话/);
}

async function testStaticPageCoverage() {
  const home = await renderView('home.ejs', { title: '首页', characters: [{ id: 9, name: '公开样例', summary: '样例简介', heat_score: 7, like_count: 2, comment_count: 1 }], currentUser: null });
  assert.match(stripTags(home), /创建可控的 AI 角色/);
  assert.match(readNextPage('page.tsx'), /LegacyPage/);

  const login = await renderView('login.ejs', { title: '登录' });
  assert.match(stripTags(login), /用户名、邮箱或手机号登录/);
  assert.match(readNextPage('login/page.tsx'), /LegacyPage/);

  const register = await renderView('register.ejs', { title: '注册', form: {}, formMessage: '', captcha: { captchaId: 'c1', imageUrl: '/captcha.svg' }, authConfig: {} });
  assert.match(stripTags(register), /图形验证码/);
  const registerSource = readNextPage('register/page.tsx');
  assert.match(registerSource, /LegacyPage/);

  const admin = await renderView('admin.ejs', { title: '系统总览', overview: { totalUsers: 1, activeSubscriptions: 1, totalEntitlementInstances: 1, usersWithStackedEntitlements: 0, activeProviders: 1, totalProviders: 1, queuedJobs: 0, runtimeQueueActive: 0, runtimeQueuePending: 0 }, navigation: { adminHubItems: [{ href: '/admin/users', badge: 'Users', label: '用户', description: '管理用户' }] }, activeAdminNav: 'dashboard' });
  assert.match(stripTags(admin), /管理分区/);
  assert.match(readNextPage('admin/page.tsx'), /LegacyPage/);
}

async function testPublicCharacterAdapters() {
  const listHtml = await renderView('public-characters.ejs', {
    title: '公开角色',
    characters: [{ id: 11, name: '公开角色甲', summary: '公开简介', tags: [{ name: '治愈' }], heat_score: 5, like_count: 4, comment_count: 3, usage_count: 2, is_nsfw: 0 }],
    pagination: { total: 1, pageSize: 12, page: 1, totalPages: 1 },
    filters: { q: '', tags: '', tagMode: 'or', sort: 'heat', pageSize: 12 },
    availableTags: [{ name: '治愈', usage_count: 1 }],
    showNsfw: false
  });
  assert.equal(blocks(listHtml, 'public-character-card').length, 1);
  const listSource = readNextPage('characters/public/page.tsx');
  assert.match(listSource, /LegacyPage/);

  const detailHtml = await renderView('public-character-detail.ejs', { title: '详情', character: { id: 11, name: '公开角色甲', summary: '公开简介', tags: [{ name: '治愈' }], is_nsfw: 0 }, comments: [{ username: '读者', body: '喜欢' }], currentUser: { id: 1 } });
  assert.match(stripTags(detailHtml), /完整设定会保留在角色卡内部/);
  const detailSource = readNextPage('characters/public/[characterId]/page.tsx');
  assert.match(detailSource, /LegacyPage/);
}

async function testChatAndUserPageAdapters() {
  const chatSource = readNextPage('chat/[conversationId]/page.tsx');
  assert.match(chatSource, /LegacyPage/);
  assert.match(readNextPage('profile/page.tsx'), /LegacyPage/);
  assert.match(readNextPage('messages/page.tsx'), /LegacyPage/);
  assert.match(readNextPage('support/page.tsx'), /LegacyPage/);
  assert.match(readNextPage('support/[ticketId]/page.tsx'), /LegacyPage/);
}

async function main() {
  await testStaticPageCoverage();
  await testPublicCharacterAdapters();
  await testChatAndUserPageAdapters();
  await testDashboardAdapter();
  await testConversationsAdapter();
  console.log('Next page parser test passed.');
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
