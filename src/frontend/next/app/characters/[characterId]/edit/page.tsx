import { CharacterForm } from '@/components/CharacterForm';
import { SiteChrome } from '@/components/SiteChrome';
import { backendGet, fetchBackendHtml } from '@/lib/backend';
import { parseCharacterForm } from '@/lib/scrape';

export const dynamic = 'force-dynamic';
export const metadata = { title: '编辑角色 - 楼阁' };

export default async function EditCharacterPage({ params }: { params: Promise<{ characterId: string }> }) {
  const { characterId } = await params;
  const access = await backendGet(`/characters/${characterId}/edit`);
  if (access.loginRequired) {
    const { redirect } = await import('next/navigation');
    redirect('/login');
  }
  const html = await fetchBackendHtml(`/characters/${characterId}/edit`);
  if (html?.includes('角色不存在或无权编辑')) {
    return <SiteChrome><section className="empty-card"><h1>无法编辑这个角色</h1><p>角色不存在，或当前账号没有编辑权限。</p><a className="button" href="/characters/public">返回公开角色</a></section></SiteChrome>;
  }
  const form = parseCharacterForm(html, 'edit', characterId);
  return <SiteChrome><CharacterForm form={form} /></SiteChrome>;
}
