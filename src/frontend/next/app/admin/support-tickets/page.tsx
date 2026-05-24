import { LegacyPage, legacyPath, type LegacySearchParams } from '@/components/LegacyPage';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<LegacySearchParams> };

export default async function Page({ searchParams }: Props) {
  return <LegacyPage path={legacyPath('/admin/support-tickets', await searchParams)} />;
}
