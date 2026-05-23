import { backendGet, blocks, stripTags, attr } from '@/lib/backend';
import { AuthenticatedShell, LoginPrompt } from '@/components/auth/AuthenticatedShell';

type Params = Promise<{ conversationId: string }>;

export default async function ChatPage({ params }: { params: Params }) {
  const { conversationId } = await params;
  const page = await backendGet(`/chat/${conversationId}`);
  if (page.loginRequired) return <LoginPrompt />;
  const title = stripTags(page.html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '对话');
  const messages = blocks(page.html, 'bubble').map((message) => ({ id: attr(message, 'data-message-id'), text: stripTags(message) })).filter((m) => m.text);
  return (
    <AuthenticatedShell active="/conversations">
      <section className="app-hero compact">
        <p className="section-kicker">Chat</p>
        <h1>{title || '对话'}</h1>
        <p>继续当前场景，或整理已经发生的内容。</p>
      </section>
      <section className="chat-layout-next">
        <div className="chat-thread-next">
          {messages.length ? messages.map((message, index) => <article className="chat-bubble-next" key={`${message.id}-${index}`}><p>{message.text}</p></article>) : <p className="muted-text">这段对话还没有可显示的消息。</p>}
        </div>
        <form className="chat-compose-next" method="POST" action={`/chat/${conversationId}/message`}>
          <textarea className="textarea" name="message" placeholder="写下你想说的话" required />
          <div className="hero__actions"><button className="button" type="submit">发送</button><a className="button button--ghost" href="/conversations">返回会话</a></div>
        </form>
      </section>
    </AuthenticatedShell>
  );
}
