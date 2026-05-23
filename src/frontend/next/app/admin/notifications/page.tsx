import AdminChrome from '../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/notifications');
  const config: AdminPageConfig = {
    title: '通知中心',
    description: '管理前台提示、展示范围和客服入口。',
    forms: [{ title: '新增通知', action: backendAction('/admin/notifications/new'), fields: [field('title','标题',{required:true}), field('content','内容',{type:'textarea',required:true}), field('notificationType','类型',{options:[{value:'banner',label:'横幅'},{value:'modal',label:'弹窗'},{value:'support',label:'客服入口'}]}), field('displayScope','展示范围'), field('startsAt','开始时间',{type:'datetime-local'}), field('endsAt','结束时间',{type:'datetime-local'}), field('isActive','启用',{options:yesNoOptions})], submit: '新增通知' }]
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
