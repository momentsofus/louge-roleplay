import { LegacyPage, legacyPath, type LegacySearchParams } from '@/components/LegacyPage';

type Props = { searchParams: Promise<LegacySearchParams> };

export default async function PublicCharactersPage({ searchParams }: Props) {
  return <LegacyPage path={legacyPath('/characters/public', await searchParams)} />;
}
