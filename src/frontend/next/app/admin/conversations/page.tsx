import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/conversations');
  const config: AdminPageConfig = {
    title: '对话记录',
    description: '按用户、角色、日期和状态查询对话，必要时恢复或清理内容。',
    forms: [{ title: '筛选对话', method: 'get', action: '/admin/conversations', fields: [field('userId','用户编号',{type:'number'}), field('characterId','角色卡编号',{type:'number'}), field('date','日期',{type:'date'}), field('status','状态',{options:[{value:'',label:'全部'},{value:'active',label:'正常'},{value:'deleted',label:'已删除'}]})], submit: '筛选' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
