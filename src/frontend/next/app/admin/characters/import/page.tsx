import AdminChrome from '../../_components/AdminChrome';
import { adminNav, backendAction, checkAdminAccess, field, statusOptions, yesNoOptions, type AdminPageConfig } from '@/lib/admin';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const access = await checkAdminAccess('/admin/characters/import');
  const config: AdminPageConfig = {
    title: '批量导入角色',
    description: '上传酒馆卡文件，检查内容后再确认入库。',
    forms: [{ title: '上传文件', description: '可选择 PNG 或 JSON 文件。', action: backendAction('/admin/characters/import/preview'), enctype: 'multipart/form-data', fields: [field('cards','角色卡文件',{type:'file',required:true})], submit: '生成预览' }, { title: '确认导入', description: '已有预览时填写预览口令确认导入。', action: backendAction('/admin/characters/import/confirm'), fields: [field('previewToken','预览口令',{required:true})], submit: '确认导入' }],
    tips: ['建议先上传少量文件确认字段无误，再批量处理。']
  };
  return <AdminChrome config={config} accessOk={access.ok} />;
}
