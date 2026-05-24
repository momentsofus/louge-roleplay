import { LegacyPage } from '@/components/LegacyPage';

export const dynamic = 'force-dynamic';

type Params = Promise<{ ticketId: string }>;

export default async function Page({ params }: { params: Params }) {
  const { ticketId: id } = await params;
  return <LegacyPage path={`/admin/support-tickets/${id}`} />;
}
