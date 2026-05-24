import { LegacyPage } from '@/components/LegacyPage';

type Params = Promise<{ ticketId: string }>;

export default async function SupportTicketPage({ params }: { params: Params }) {
  const { ticketId } = await params;
  return <LegacyPage path={`/support/${ticketId}`} />;
}
