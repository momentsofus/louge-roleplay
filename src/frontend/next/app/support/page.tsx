import { LegacyPage, legacyPath, type LegacySearchParams } from '@/components/LegacyPage';

type Props = { searchParams: Promise<LegacySearchParams> };

export default async function SupportPage({ searchParams }: Props) {
  return <LegacyPage path={legacyPath('/support', await searchParams)} />;
}
