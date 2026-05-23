import { backendGet, blocks, stripTags, attr } from '@/lib/backend';
import { AuthenticatedShell, LoginPrompt } from '@/components/auth/AuthenticatedShell';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function queryString(params: Record<string, string | string[] | undefined>) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v) qs.set(key, v);
  }
  const text = qs.toString();
  return text ? `?${text}` : '';
}

export default async function ConversationsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const page = await backendGet(`/conversations${queryString(params)}`);
  if (page.loginRequired) return <LoginPrompt />;
  const cards = blocks(page.html, 'conversations-card').map((card) => ({
    id: attr(card, 'value'),
    href: card.match(/href=["'](\/chat\/\d+)["']/)?.[1] || '',
    text: stripTags(card)
  }));
  return (
    <AuthenticatedShell active="/conversations">
      <section className="app-hero compact">
        <p className="section-kicker">Conversations</p>
        <h1>会话管理</h1>
        <p>查找、归档或继续你的故事。需要批量整理时，可以选择多条会话一起处理。</p>
      </section>
      <form className="filter-card" action="/conversations" method="get">
        <input name="q" defaultValue={String(params.q || '')} placeholder="搜索标题、角色或内容" />
        <select name="status" defaultValue={String(params.status || 'active')}><option value="active">进行中</option><option value="archived">已归档</option><option value="all">全部</option></select>
        <button className="button" type="submit">筛选</button>
      </form>
      <form action="/conversations/bulk" method="post" className="panel-card">
        <input type="hidden" name="returnTo" value={`/conversations${queryString(params)}`} />
        <div className="toolbar"><strong>{cards.length ? `${cards.length} 条会话` : '没有找到符合条件的会话'}</strong><div><button className="inline-btn" name="action" value="archive">归档</button><button className="inline-btn" name="action" value="restore">恢复</button><button className="inline-btn danger" name="action" value="delete">删除</button></div></div>
        <div className="stack-list">
          {cards.length ? cards.map((c, i) => <article className="conversation-row" key={`${c.id}-${i}`}><input type="checkbox" name="conversationIds" value={c.id} /><div><h2>{c.text.split(' ').slice(0, 8).join(' ') || '未命名对话'}</h2><p>{c.text.slice(0, 180)}</p></div>{c.href && <a className="inline-btn" href={c.href}>进入对话</a>}</article>) : <p className="muted-text">试试调整筛选条件，或去公开角色里开始新对话。</p>}
        </div>
      </form>
    </AuthenticatedShell>
  );
}
