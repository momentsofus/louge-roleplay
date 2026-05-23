import { backendGet, blocks, stripTags } from '@/lib/backend';
import { AuthenticatedShell, LoginPrompt } from '@/components/auth/AuthenticatedShell';

export default async function SupportPage() {
  const page = await backendGet('/support');
  if (page.loginRequired) return <LoginPrompt />;
  const tickets = blocks(page.html, 'support-ticket').concat(blocks(page.html, 'ticket-card')).map(stripTags).filter(Boolean);
  return (
    <AuthenticatedShell active="/support">
      <section className="app-hero compact"><p className="section-kicker">Support</p><h1>帮助与反馈</h1><p>遇到问题时，可以在这里提交反馈并查看处理进度。</p></section>
      <section className="content-grid">
        <form className="form-card" method="POST" action="/support">
          <h2>提交反馈</h2>
          <label><span>标题</span><input name="title" required placeholder="简单描述问题" /></label>
          <label><span>内容</span><textarea className="textarea" name="content" required placeholder="请写下你遇到的情况" /></label>
          <button className="button" type="submit">提交</button>
        </form>
        <div className="panel-card"><h2>我的反馈</h2>{tickets.length ? tickets.map((ticket, i) => <p className="list-row" key={i}>{ticket.slice(0, 160)}</p>) : <p className="muted-text">暂时没有反馈记录。</p>}</div>
      </section>
    </AuthenticatedShell>
  );
}
