import AdminChrome from '../../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ userId: string }> }) {
  const { userId: id } = await params;
  const access = await checkAdminAccess(`/admin/users/${id}`);
  const config: AdminPageConfig = {
    title: '用户详情',
    description: '处理指定用户的身份、套餐、状态与额外权益。',
    forms: [
      { title: '修改身份', action: backendAction(`/admin/users/${id}/role`), fields: [field('role','身份',{options:[{value:'user',label:'普通用户'},{value:'admin',label:'管理员'}]})], submit: '保存身份' },
      { title: '调整状态', action: backendAction(`/admin/users/${id}/status`), fields: [field('status','状态',{options:[{value:'active',label:'正常'},{value:'blocked',label:'禁用'}]})], submit: '保存状态' },
      { title: '分配套餐', action: backendAction(`/admin/users/${id}/plan`), fields: [field('planId','套餐编号',{type:'number',required:true}), field('startsAt','开始时间',{type:'datetime-local'}), field('endsAt','结束时间',{type:'datetime-local'}), field('autoRenew','自动续期',{options:yesNoOptions})], hidden:{returnTo:'1'}, submit: '保存套餐' }
    ],
    tips: ['把当前地址中的用户编号换成目标用户编号后再提交。']
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
