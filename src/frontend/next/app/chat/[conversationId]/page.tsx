import { LegacyPage } from '@/components/LegacyPage';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

type Params = Promise<{ conversationId: string }>;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function buildChatPath(conversationId: string, searchParams: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item);
    } else if (typeof value === 'string') {
      query.set(key, value);
    }
  }
  const qs = query.toString();
  return qs ? `/chat/${conversationId}?${qs}` : `/chat/${conversationId}`;
}

export default async function ChatPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { conversationId } = await params;
  const resolvedSearchParams = await searchParams;
  return <LegacyPage path={buildChatPath(conversationId, resolvedSearchParams)} />;
}
