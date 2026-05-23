import AdminChrome from '../../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ ticketId: string }> }) {
  const { ticketId: id } = await params;
  const access = await checkAdminAccess(`/admin/support-tickets/${id}`);
  const config: AdminPageConfig = {
    title: '工单详情',
    description: '更新工单状态、负责人，给用户回复或保存内部备注。',
    forms: [{ title: '更新工单', action: backendAction(`/admin/support-tickets/${id}/update`), fields: [field('status','状态',{options:[{value:'open',label:'待处理'},{value:'pending',label:'等待用户'},{value:'resolved',label:'已解决'},{value:'closed',label:'已关闭'}]}), field('priority','优先级',{options:[{value:'low',label:'低'},{value:'normal',label:'普通'},{value:'high',label:'高'}]}), field('assignedAdminId','处理人编号',{type:'number'})], submit: '保存工单' }, { title: '回复工单', action: backendAction(`/admin/support-tickets/${id}/reply`), fields: [field('messageType','消息类型',{options:[{value:'admin_reply',label:'回复用户'},{value:'internal_note',label:'内部备注'}]}), field('content','内容',{type:'textarea',required:true})], submit: '发送' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
