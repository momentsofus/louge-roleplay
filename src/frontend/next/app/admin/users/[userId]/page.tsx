import { LegacyPage } from '@/components/LegacyPage';

export const dynamic = 'force-dynamic';

type Params = Promise<{ userId: string }>;

export default async function Page({ params }: { params: Params }) {
  const { userId: id } = await params;
  return <LegacyPage path={`/admin/users/${id}`} />;
}
