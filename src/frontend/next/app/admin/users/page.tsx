import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/users');
  const config: AdminPageConfig = {
    title: '用户管理',
    description: '查看用户账号，调整身份、状态和套餐。用户详情页可处理更多权益。',
    sections: [{ href: '/admin/users/1', title: '打开用户详情', description: '把地址中的数字换成用户编号，即可查看对应用户。', cta: '查看示例' }],
    forms: [{ title: '快速修改身份', description: '填写用户编号后选择新的身份。', action: backendAction('/admin/users/1/role'), fields: [field('role','身份',{options:[{value:'user',label:'普通用户'},{value:'admin',label:'管理员'}]})], hidden: {}, submit: '保存身份' }],
    tips: ['用户列表数据仍由现有后台保存；若需要精确选择用户，请从原有列表或详情链接进入。']
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
