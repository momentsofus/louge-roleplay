import { LegacyPage, legacyPath, type LegacySearchParams } from '@/components/LegacyPage';

type Props = { searchParams: Promise<LegacySearchParams> };

export default async function MessagesPage({ searchParams }: Props) {
  return <LegacyPage path={legacyPath('/messages', await searchParams)} />;
}
