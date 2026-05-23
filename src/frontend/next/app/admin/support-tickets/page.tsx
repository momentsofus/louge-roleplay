import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/support-tickets');
  const config: AdminPageConfig = {
    title: '工单中心',
    description: '查看用户反馈，分配处理人并回复。',
    forms: [{ title: '筛选工单', method: 'get', action: '/admin/support-tickets', fields: [field('status','状态',{options:[{value:'',label:'全部'},{value:'open',label:'待处理'},{value:'pending',label:'等待用户'},{value:'resolved',label:'已解决'},{value:'closed',label:'已关闭'}]}), field('priority','优先级',{options:[{value:'',label:'全部'},{value:'low',label:'低'},{value:'normal',label:'普通'},{value:'high',label:'高'}]}), field('assignedAdminId','处理人编号',{type:'number'}), field('q','关键词')], submit: '筛选' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
