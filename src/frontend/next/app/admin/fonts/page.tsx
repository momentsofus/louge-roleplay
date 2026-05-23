import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/fonts');
  const config: AdminPageConfig = {
    title: '字体管理',
    description: '维护聊天页面可选择的字体。',
    forms: [{ title: '新增字体', action: backendAction('/admin/fonts/new'), fields: [field('code','字体标识',{required:true}), field('name','显示名称',{required:true}), field('fontFamily','字体名称',{required:true}), field('previewText','预览文字'), field('sourceUrl','来源地址'), field('sortOrder','排序',{type:'number',value:0}), field('isEnabled','启用',{options:yesNoOptions})], submit: '新增字体' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
