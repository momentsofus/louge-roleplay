import { backendGet, stripTags } from '@/lib/backend';
import { AuthenticatedShell, LoginPrompt } from '@/components/auth/AuthenticatedShell';
import { extractPage } from '@/lib/html-extract';

type Params = Promise<{ ticketId: string }>;

export default async function SupportTicketPage({ params }: { params: Params }) {
  const { ticketId } = await params;
  const page = await backendGet(`/support/${ticketId}`);
  if (page.loginRequired) return <LoginPrompt />;
  const parsed = extractPage(page.html);
  return (
    <AuthenticatedShell active="/support">
      <section className="app-hero compact"><p className="section-kicker">Support</p><h1>{parsed.heading || '反馈详情'}</h1><p>{parsed.summary}</p></section>
      <section className="content-grid"><div className="panel-card"><h2>记录</h2>{parsed.cards.length ? parsed.cards.map((card, i) => <p className="list-row" key={i}>{card}</p>) : <p>{stripTags(page.html).slice(0, 600)}</p>}</div><form className="form-card" method="POST" action={`/support/${ticketId}/reply`}><h2>继续补充</h2><textarea className="textarea" name="message" required placeholder="补充说明" /><button className="button" type="submit">发送</button></form></section>
    </AuthenticatedShell>
  );
}
