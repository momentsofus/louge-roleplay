/**
 * @file src/server-helpers/v2-view-mappers.js
 * @description v2 JSON API 登录态读取视图映射层：把 service/DB 行（snake_case）映射为
 *   Next 前端期望的 camelCase 形状（src/lib/types.ts、src/lib/workspace-types.ts）。
 *   - 仅做字段重命名/取值，不查询、不改业务逻辑。
 *   - 公开角色/标签端点与 admin 端点仍保持原 snake_case（前端 public-types/admin-types 已对齐），
 *     本文件只服务登录态用户工作区端点（me/profile/dashboard/conversations/characters-mine/support）。
 */

'use strict';

/** 把日期值规整为 ISO 字符串（前端用 new Date() 解析）。空值返回 undefined。 */
function toIso(value) {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : undefined;
  return date.toISOString();
}

function toStringIdOrUndefined(value) {
  if (value === null || value === undefined || value === '') return undefined;
  return String(value);
}

/**
 * 登录用户 -> 前端 User（camelCase）。同时服务 /api/v2/me（session 行，字段较少）
 * 与 dashboard（findUserById 行）。可选 plan 由调用方传入（session 行无 plan）。
 */
function toApiUser(row, { plan } = {}) {
  if (!row) return null;
  const user = {
    id: row.id != null ? String(row.id) : undefined,
    username: row.username || undefined,
    role: row.role || 'user',
    status: row.status || 'active',
    nsfwEnabled: Number(row.show_nsfw || 0) === 1,
  };
  if (row.email != null) user.email = row.email || undefined;
  if (row.phone != null) user.phone = row.phone || undefined;
  if (row.chat_font_id != null) user.fontPreference = String(row.chat_font_id);
  if (row.created_at != null) user.createdAt = toIso(row.created_at);
  if (row.updated_at != null) user.updatedAt = toIso(row.updated_at);
  if (plan != null) user.plan = plan || undefined;
  return user;
}

/**
 * 资料视图（GET/POST /api/v2/profile 的 user 字段）-> 前端 ProfileData.user。
 * 在 toApiUser 基础上补充 profile 页只读展示与表单回填需要的字段。
 */
function toProfileUser(row, { plan } = {}) {
  if (!row) return null;
  return {
    ...toApiUser(row, { plan }),
    publicId: row.public_id || undefined,
    nickname: row.nickname || undefined,
    email: row.email || undefined,
    phone: row.phone || undefined,
    countryType: row.country_type || undefined,
    emailVerified: Number(row.email_verified || 0) === 1,
    phoneVerified: Number(row.phone_verified || 0) === 1,
    replyLengthPreference: row.reply_length_preference ?? 'medium',
    chatVisibleMessageCount: Number(row.chat_visible_message_count || 8) || 8,
    createdAt: toIso(row.created_at),
  };
}

/** 字体行 -> 前端 FontOption { value, label }。value 为字体 id 字符串（与 user.fontPreference 对齐）。 */
function toFontOption(font) {
  if (!font) return null;
  return {
    value: String(font.id),
    label: font.name || font.code || String(font.id),
  };
}

function toFontOptions(fonts) {
  return (Array.isArray(fonts) ? fonts : []).map(toFontOption).filter(Boolean);
}

/** 会话行（user-conversation-list.decorateUserConversation 输出）-> 前端 Conversation。 */
function toApiConversation(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    characterId: row.character_id != null ? String(row.character_id) : undefined,
    characterName: row.character_name || undefined,
    title: row.title || undefined,
    state: row.status || undefined,
    leafId: toStringIdOrUndefined(row.current_message_id),
    modelMode: row.selected_model_mode || undefined,
    messageCount: Number(row.message_count || 0),
    lastMessageAt: toIso(row.last_message_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

/**
 * 我的角色行（character-service.listUserCharacters / getCharacterById）-> 前端 MyCharacter。
 * 注意前端编辑表单字段映射：summary 输入读 character.description，description 输入读 character.persona，
 * greeting 读 character.greeting（= first_message）。故此处：
 *   - description <- summary（卡片简介）
 *   - persona     <- personality（人设/特征）
 *   - greeting    <- first_message
 */
function toApiCharacter(row) {
  if (!row) return null;
  const tags = Array.isArray(row.tags)
    ? row.tags.map((t) => (typeof t === 'string' ? t : t?.name)).filter(Boolean)
    : undefined;
  return {
    id: String(row.id),
    name: row.name || undefined,
    description: row.summary || undefined,
    persona: row.personality || undefined,
    greeting: row.first_message || undefined,
    avatarUrl: row.avatar_image_path || undefined,
    backgroundUrl: row.background_image_path || undefined,
    tags,
    visibility: row.visibility || undefined,
    status: row.status || undefined,
    nsfw: Number(row.is_nsfw || 0) === 1,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function toApiCharacters(rows) {
  return (Array.isArray(rows) ? rows : []).map(toApiCharacter).filter(Boolean);
}

// 后端工单状态 -> 前端 SupportTicketStatus（open/pending/answered/closed）。
const SUPPORT_STATUS_MAP = {
  open: 'open',
  pending_admin: 'pending',
  pending_user: 'answered',
  resolved: 'closed',
  closed: 'closed',
};

// 后端工单分类 -> 前端 SupportTicketCategory（account/billing/bug/feature/other）。
const SUPPORT_CATEGORY_MAP = {
  account: 'account',
  billing: 'billing',
  bug: 'bug',
  suggestion: 'feature',
  feature: 'feature',
  model: 'other',
  content: 'other',
  other: 'other',
};

/** 工单行（support payloads.hydrateTicket）-> 前端 SupportTicket。 */
function toApiSupportTicket(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    subject: row.title || undefined,
    category: SUPPORT_CATEGORY_MAP[row.category] || 'other',
    status: SUPPORT_STATUS_MAP[row.status] || 'open',
    lastReplyAt: toIso(row.last_message_at),
    messageCount: Number(row.reply_count || 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function toApiSupportTickets(rows) {
  return (Array.isArray(rows) ? rows : []).map(toApiSupportTicket).filter(Boolean);
}

/** 工单消息行（support payloads.hydrateMessage）-> 前端 SupportMessage。 */
function toApiSupportMessage(row) {
  if (!row) return null;
  const fromStaff =
    row.sender_role === 'admin' ||
    row.message_type === 'admin_reply' ||
    row.message_type === 'internal_note';
  return {
    id: String(row.id),
    ticketId: row.ticket_id != null ? String(row.ticket_id) : undefined,
    body: row.body || '',
    fromStaff,
    authorName: row.sender_username || undefined,
    createdAt: toIso(row.created_at),
  };
}

function toApiSupportMessages(rows) {
  return (Array.isArray(rows) ? rows : []).map(toApiSupportMessage).filter(Boolean);
}

module.exports = {
  toIso,
  toApiUser,
  toProfileUser,
  toFontOption,
  toFontOptions,
  toApiConversation,
  toApiCharacter,
  toApiCharacters,
  toApiSupportTicket,
  toApiSupportTickets,
  toApiSupportMessage,
  toApiSupportMessages,
};
