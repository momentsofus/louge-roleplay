import { backendGet, blocks, firstText, stripTags } from '@/lib/backend';
import { AuthenticatedShell, LoginPrompt } from '@/components/auth/AuthenticatedShell';

function numberFrom(text: string) {
  return text.match(/\d[\d,]*/)?.[0] || '0';
}

export default async function DashboardPage() {
  const page = await backendGet('/dashboard');
  if (page.loginRequired) return <LoginPrompt />;
  const title = firstText(page.html, 'dashboard-welcome') || '欢迎回到楼阁';
  const stats = blocks(page.html, 'stat-card').slice(0, 4).map((b, i) => ({ id: i, text: stripTags(b) }));
  const conversations = blocks(page.html, 'conversation-card').concat(blocks(page.html, 'recent-conversation')).slice(0, 3).map((b, i) => stripTags(b));
  const characters = blocks(page.html, 'character-card').slice(0, 4).map((b, i) => stripTags(b));
  return (
    <AuthenticatedShell active="/dashboard">
      <section className="app-hero">
        <p className="section-kicker">Dashboard</p>
        <h1>{title.replace(/^Dashboard\s*/i, '')}</h1>
        <p>继续你的故事、整理会话，或查看账号提醒。所有常用入口都放在这里。</p>
        <div className="hero__actions"><a className="button" href="/characters/new">创建角色</a><a className="button button--ghost" href="/conversations">管理会话</a></div>
      </section>
      <section className="app-grid app-grid--four">
        {stats.length ? stats.map((s) => <article className="metric-card" key={s.id}><strong>{numberFrom(s.text)}</strong><span>{s.text.replace(numberFrom(s.text), '').slice(0, 36) || '概览'}</span></article>) : ['角色','会话','站内信','帮助'].map((s) => <article className="metric-card" key={s}><strong>—</strong><span>{s}</span></article>)}
      </section>
      <section className="content-grid">
        <div className="panel-card"><h2>最近会话</h2>{conversations.length ? conversations.map((c, i) => <p className="list-row" key={i}>{c.slice(0, 130)}</p>) : <p className="muted-text">还没有最近会话，去公开角色里开启一段新故事吧。</p>}<a className="inline-btn" href="/conversations">查看全部</a></div>
        <div className="panel-card"><h2>我的角色</h2>{characters.length ? characters.map((c, i) => <p className="list-row" key={i}>{c.slice(0, 120)}</p>) : <p className="muted-text">你可以创建自己的角色，也可以先收藏公开角色。</p>}<a className="inline-btn" href="/characters/new">创建角色</a></div>
      </section>
    </AuthenticatedShell>
  );
}
