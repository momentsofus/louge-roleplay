import { LegacyPage } from '@/components/LegacyPage';

export const dynamic = 'force-dynamic';

type Params = Promise<{ conversationId: string }>;

export default async function Page({ params }: { params: Params }) {
  const { conversationId: id } = await params;
  return <LegacyPage path={`/admin/conversations/${id}`} />;
}
