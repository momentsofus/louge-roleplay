import AdminChrome from './_components/AdminChrome';
import { adminNav, checkAdminAccess, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const access = await checkAdminAccess('/admin');
  const config: AdminPageConfig = {
    title: '系统总览',
    description: '集中查看用户、角色、对话、套餐和客服入口。选择下方模块继续处理日常管理事项。',
    sections: adminNav.filter((item) => item.href !== '/admin').map((item) => ({ ...item, cta: '进入管理' })),
    tips: ['这里是新版管理入口，页面由楼阁直接呈现。', '涉及保存、删除、禁用等操作时，会继续使用现有后台处理，避免重复规则。']
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
