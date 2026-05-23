import { cookies } from 'next/headers';
import { API_BASE } from './api';

export type AdminSection = {
  href: string;
  title: string;
  description: string;
  cta?: string;
};

export type AdminPageConfig = {
  title: string;
  eyebrow?: string;
  description: string;
  sections?: AdminSection[];
  forms?: AdminForm[];
  tips?: string[];
};

export type AdminField = {
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  required?: boolean;
  value?: string | number;
  options?: { value: string; label: string }[];
};

export type AdminForm = {
  title: string;
  description?: string;
  action: string;
  method?: 'post' | 'get';
  enctype?: string;
  fields: AdminField[];
  submit: string;
  hidden?: Record<string, string | number | undefined | null>;
  danger?: boolean;
};

export const adminNav: AdminSection[] = [
  { href: '/admin', title: '总览', description: '查看当前运营概况。' },
  { href: '/admin/users', title: '用户', description: '管理账号、身份、状态与套餐。' },
  { href: '/admin/characters', title: '角色卡', description: '查看、禁用或删除角色卡。' },
  { href: '/admin/characters/import', title: '导入角色', description: '批量导入酒馆卡。' },
  { href: '/admin/conversations', title: '对话', description: '查看对话记录并处理已删除内容。' },
  { href: '/admin/providers', title: '服务商', description: '维护模型服务来源和调用设置。' },
  { href: '/admin/models', title: '模型', description: '维护前台可选模型。' },
  { href: '/admin/plans', title: '套餐', description: '配置额度、可用模型和默认套餐。' },
  { href: '/admin/prompts', title: '提示词', description: '维护全局提示词片段。' },
  { href: '/admin/fonts', title: '字体', description: '维护聊天字体选项。' },
  { href: '/admin/logs', title: '日志', description: '按日期、级别与关键词查询记录。' },
  { href: '/admin/notifications', title: '通知', description: '管理页面提示和客服入口。' },
  { href: '/admin/site-messages', title: '站内信', description: '给用户或套餐人群发送站内信。' },
  { href: '/admin/support-tickets', title: '工单', description: '处理用户反馈和内部备注。' }
];

export function backendAction(path: string) {
  return path;
}

export async function checkAdminAccess(path = '/admin') {
  try {
    const cookieStore = await cookies();
    const response = await fetch(new URL(path, API_BASE), {
      cache: 'no-store',
      redirect: 'manual',
      headers: {
        accept: 'text/html',
        cookie: cookieStore.toString()
      }
    });
    const location = response.headers.get('location') || '';
    const ok = response.ok && !location.includes('/login');
    return { ok, status: response.status, location };
  } catch (_error) {
    return { ok: false, status: 0, location: '' };
  }
}

export function field(name: string, label: string, options: Partial<AdminField> = {}): AdminField {
  return { name, label, type: 'text', ...options };
}

export const statusOptions = [
  { value: 'active', label: '启用' },
  { value: 'disabled', label: '停用' }
];

export const yesNoOptions = [
  { value: '1', label: '是' },
  { value: '0', label: '否' }
];
