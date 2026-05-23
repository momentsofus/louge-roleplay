import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/plans');
  const config: AdminPageConfig = {
    title: '套餐配置',
    description: '配置套餐额度、可用模型、默认状态和展示排序。',
    forms: [{ title: '新增套餐', action: backendAction('/admin/plans/new'), fields: [field('code','套餐标识',{required:true}), field('name','套餐名称',{required:true}), field('description','说明',{type:'textarea'}), field('billingMode','计费方式',{options:[{value:'per_request',label:'按次数'},{value:'subscription',label:'订阅'}]}), field('quotaPeriod','额度周期',{options:[{value:'monthly',label:'每月'},{value:'daily',label:'每天'},{value:'lifetime',label:'永久'}]}), field('requestQuota','请求额度',{type:'number',value:0}), field('tokenQuota','文字额度',{type:'number',value:0}), field('priorityWeight','优先级',{type:'number',value:0}), field('concurrencyLimit','同时请求数',{type:'number',value:1}), field('maxOutputTokens','最长回复',{type:'number',value:1024}), field('status','状态',{options:statusOptions}), field('isDefault','默认套餐',{options:yesNoOptions}), field('sortOrder','排序',{type:'number',value:0})], submit: '新增套餐' }],
    tips: ['套餐至少需要一个可用模型。完整模型选择请进入现有详情后保存。']
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
