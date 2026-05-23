import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/characters');
  const config: AdminPageConfig = {
    title: '角色卡管理',
    description: '筛选角色卡，处理发布、禁用和删除。',
    forms: [{ title: '筛选角色卡', method: 'get', action: '/admin/characters', fields: [field('keyword','关键词'), field('userId','用户编号',{type:'number'}), field('status','状态',{options:[{value:'',label:'全部'},{value:'draft',label:'草稿'},{value:'published',label:'已发布'},{value:'blocked',label:'已禁用'}]}), field('visibility','可见范围',{options:[{value:'',label:'全部'},{value:'private',label:'私密'},{value:'public',label:'公开'}]})], submit: '筛选' }],
    sections: [{href:'/admin/characters/import',title:'批量导入角色',description:'上传 PNG 或 JSON 酒馆卡，先预览再确认。',cta:'去导入'}]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
