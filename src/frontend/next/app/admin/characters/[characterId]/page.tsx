import AdminChrome from '../../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ characterId: string }> }) {
  const { characterId: id } = await params;
  const access = await checkAdminAccess(`/admin/characters/${id}`);
  const config: AdminPageConfig = {
    title: '角色卡详情',
    description: '查看指定角色卡，并按需要调整状态或删除。',
    forms: [{ title: '修改状态', action: backendAction(`/admin/characters/${id}/status`), fields: [field('status','状态',{options:[{value:'draft',label:'草稿'},{value:'published',label:'发布'},{value:'blocked',label:'禁用'}]})], submit: '保存状态' }, { title: '删除角色卡', action: backendAction(`/admin/characters/${id}/delete`), fields: [], submit: '删除角色卡', danger: true }],
    tips: ['提交前请把地址和表单目标中的编号换成同一个角色卡编号。']
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
