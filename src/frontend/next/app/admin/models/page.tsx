import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/models');
  const config: AdminPageConfig = {
    title: '模型管理',
    description: '维护前台展示的模型名称、所属服务商和启用状态。',
    forms: [{ title: '新增模型', action: backendAction('/admin/models/new'), fields: [field('providerId','服务商编号',{type:'number',required:true}), field('modelId','模型编号',{required:true}), field('modelKey','内部标识'), field('name','显示名称',{required:true}), field('description','说明',{type:'textarea'}), field('status','状态',{options:statusOptions}), field('sortOrder','排序',{type:'number',value:0})], submit: '新增模型' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
