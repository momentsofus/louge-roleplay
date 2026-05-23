import AdminChrome from '../../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId: id } = await params;
  const access = await checkAdminAccess(`/admin/conversations/${id}`);
  const config: AdminPageConfig = {
    title: '对话详情',
    description: '查看单条对话，恢复或永久清理已删除内容。',
    forms: [{ title: '恢复对话', action: backendAction(`/admin/conversations/${id}/restore`), fields: [], submit: '恢复对话' }, { title: '永久删除对话', action: backendAction(`/admin/conversations/${id}/permanent-delete`), fields: [], submit: '永久删除', danger: true }],
    tips: ['永久删除无法从后台恢复，请只在确认无保留价值时使用。']
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
