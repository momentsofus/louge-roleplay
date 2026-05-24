import { LegacyPage } from '@/components/LegacyPage';

export const dynamic = 'force-dynamic';

type Params = Promise<{ characterId: string }>;

export default async function Page({ params }: { params: Params }) {
  const { characterId: id } = await params;
  return <LegacyPage path={`/admin/characters/${id}`} />;
}
