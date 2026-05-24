import { LegacyPage, legacyPath, type LegacySearchParams } from '@/components/LegacyPage';

type Props = { searchParams: Promise<LegacySearchParams> };

export default async function ConversationsPage({ searchParams }: Props) {
  return <LegacyPage path={legacyPath('/conversations', await searchParams)} />;
}
