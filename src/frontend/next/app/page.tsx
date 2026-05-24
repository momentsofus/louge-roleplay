import { LegacyPage, legacyPath, type LegacySearchParams } from '@/components/LegacyPage';

type Props = { searchParams: Promise<LegacySearchParams> };

export default async function HomePage({ searchParams }: Props) {
  return <LegacyPage path={legacyPath('/', await searchParams)} />;
}
