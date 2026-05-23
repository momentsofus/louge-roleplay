import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/site-messages');
  const config: AdminPageConfig = {
    title: '站内信管理',
    description: '向全部用户、指定套餐用户或指定用户发送站内信。',
    forms: [{ title: '发送站内信', action: backendAction('/admin/site-messages/send'), fields: [field('title','标题',{required:true}), field('content','内容',{type:'textarea',required:true}), field('recipientType','收信人',{options:[{value:'all',label:'全部用户'},{value:'plan',label:'指定套餐'},{value:'users',label:'指定用户'}]}), field('planId','套餐编号',{type:'number'}), field('userIds','用户编号',{placeholder:'多个编号用逗号分隔'}), field('expiresAt','到期时间',{type:'datetime-local'})], submit: '发送站内信' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
