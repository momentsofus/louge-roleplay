import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/providers');
  const config: AdminPageConfig = {
    title: '服务商配置',
    description: '维护模型服务来源、密钥、额度和调用限制。',
    forms: [{ title: '新增服务商', action: backendAction('/admin/providers/new'), fields: [field('name','名称',{required:true}), field('baseUrl','连接地址',{required:true}), field('apiKey','密钥',{required:true,type:'password'}), field('maxContextTokens','最大上下文',{type:'number',value:81920}), field('trimContextTokens','保留上下文',{type:'number',value:61440}), field('maxConcurrency','同时请求数',{type:'number',value:5}), field('timeoutMs','等待时间',{type:'number',value:60000}), field('inputTokenPrice','输入计价',{type:'number',value:0}), field('outputTokenPrice','输出计价',{type:'number',value:0}), field('isActive','设为启用',{options:yesNoOptions}), field('status','状态',{options:statusOptions})], submit: '新增服务商' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
