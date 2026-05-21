'use strict';

class SupportTicketValidationError extends Error {
  constructor(message, code = 'SUPPORT_TICKET_VALIDATION_ERROR') {
    super(message);
    this.name = 'SupportTicketValidationError';
    this.code = code;
    this.statusCode = 400;
  }
}

const VALID_CATEGORIES = new Set([
  'bug',
  'account',
  'billing',
  'model',
  'content',
  'suggestion',
  'other',
]);
const VALID_PRIORITIES = new Set(['low', 'normal', 'high', 'urgent']);
const VALID_STATUSES = new Set(['open', 'pending_admin', 'pending_user', 'resolved', 'closed']);
const PUBLIC_MESSAGE_TYPES = new Set(['user_message', 'admin_reply']);
const ADMIN_MESSAGE_TYPES = new Set(['admin_reply', 'internal_note']);

const CATEGORY_LABELS = {
  bug: '故障/报错',
  account: '账号与登录',
  billing: '套餐/额度',
  model: '模型与回复',
  content: '内容/角色卡',
  suggestion: '建议反馈',
  other: '其他',
};

const PRIORITY_LABELS = {
  low: '低',
  normal: '普通',
  high: '高',
  urgent: '紧急',
};

const STATUS_LABELS = {
  open: '新建',
  pending_admin: '待管理员处理',
  pending_user: '待用户补充',
  resolved: '已解决',
  closed: '已关闭',
};

module.exports = {
  SupportTicketValidationError,
  VALID_CATEGORIES,
  VALID_PRIORITIES,
  VALID_STATUSES,
  PUBLIC_MESSAGE_TYPES,
  ADMIN_MESSAGE_TYPES,
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
};
