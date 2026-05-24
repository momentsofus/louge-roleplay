import { LegacyPage } from '@/components/LegacyPage';

type Params = Promise<{ characterId: string }>;

export default async function PublicCharacterDetailPage({ params }: { params: Params }) {
  const { characterId } = await params;
  return <LegacyPage path={`/characters/public/${characterId}`} />;
}
