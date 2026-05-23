import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/prompts');
  const config: AdminPageConfig = {
    title: '提示词配置',
    description: '维护全局提示词片段，调整启用状态和排序。',
    forms: [{ title: '新增提示词片段', action: backendAction('/admin/prompt-blocks/new'), fields: [field('key','片段标识',{required:true}), field('value','内容',{type:'textarea',required:true}), field('sortOrder','排序',{type:'number',value:0}), field('isEnabled','启用',{options:yesNoOptions})], submit: '新增片段' }, { title: '调整排序', action: backendAction('/admin/prompt-blocks/reorder'), fields: [field('blockIds','片段编号顺序',{placeholder:'例如：3,1,2'})], submit: '保存排序' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
