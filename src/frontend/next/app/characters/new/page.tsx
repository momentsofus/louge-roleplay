import { CharacterForm } from '@/components/CharacterForm';
import { SiteChrome } from '@/components/SiteChrome';
import { backendGet, fetchBackendHtml } from '@/lib/backend';
import { parseCharacterForm } from '@/lib/scrape';

export const dynamic = 'force-dynamic';
export const metadata = { title: '创建角色 - 楼阁' };

export default async function NewCharacterPage() {
  const access = await backendGet('/characters/new');
  if (access.loginRequired) {
    const { redirect } = await import('next/navigation');
    redirect('/login');
  }
  const form = parseCharacterForm(await fetchBackendHtml('/characters/new'), 'create');
  return <SiteChrome><CharacterForm form={form} /></SiteChrome>;
}
