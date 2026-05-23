import { backendGet, blocks, stripTags } from '@/lib/backend';
import { AuthenticatedShell, LoginPrompt } from '@/components/auth/AuthenticatedShell';

export default async function MessagesPage() {
  const page = await backendGet('/messages');
  if (page.loginRequired) return <LoginPrompt />;
  const messages = blocks(page.html, 'message-card').concat(blocks(page.html, 'site-message')).map(stripTags).filter(Boolean);
  return (
    <AuthenticatedShell active="/messages">
      <section className="app-hero compact"><p className="section-kicker">Messages</p><h1>站内信</h1><p>查看来自楼阁的提醒、通知和处理结果。</p></section>
      <section className="panel-card"><div className="toolbar"><h2>消息</h2><form method="POST" action="/messages/read-all"><button className="inline-btn" type="submit">全部标记已读</button></form></div>{messages.length ? messages.map((message, i) => <p className="list-row" key={i}>{message.slice(0, 220)}</p>) : <p className="muted-text">暂时没有新的站内信。</p>}</section>
    </AuthenticatedShell>
  );
}
