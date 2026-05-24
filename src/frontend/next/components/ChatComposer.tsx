'use client';

import { useState, type FormEvent } from 'react';
import { backendAction } from '@/lib/routes';

type ChatClientProps = { conversationId: string; parentMessageId?: string; characterName: string };

export function ChatComposer({ conversationId, parentMessageId, characterName }: ChatClientProps) {
  const [content, setContent] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [live, setLive] = useState('');
  const [error, setError] = useState('');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStreaming(true); setLive(''); setError('');
    const body = new URLSearchParams();
    body.set('content', content);
    if (parentMessageId) body.set('parentMessageId', parentMessageId);
    try {
      const response = await fetch(`/chat/${conversationId}/message/stream`, { method: 'POST', body });
      if (!response.ok || !response.body) throw new Error('发送失败，请稍后再试。');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const packet = JSON.parse(line);
          if (packet.type === 'delta') setLive((text) => text + (packet.delta || packet.content || ''));
          if (packet.type === 'error') setError(packet.message || '发送失败，请稍后再试。');
          if (packet.type === 'done') window.location.href = `/chat/${conversationId}?leaf=${packet.leafId || packet.messageId || ''}`;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败，请稍后再试。');
    } finally { setStreaming(false); }
  }

  return <form className="chat-compose-next" onSubmit={onSubmit} action={backendAction(`/chat/${conversationId}/message`)} method="post">
    {parentMessageId && <input type="hidden" name="parentMessageId" value={parentMessageId} />}
    <textarea name="content" value={content} onChange={(e) => setContent(e.target.value)} maxLength={4000} placeholder="输入你想说的话…第一次也可以直接发送空白开场。" />
    {error && <p className="form-message form-message--error">{error}</p>}
    {live && <div className="live-reply"><strong>{characterName} 正在回复</strong><p>{live}</p></div>}
    <div className="compose-actions"><span className="muted-text">Enter 发送可以用页面按钮；需要换行请直接输入。</span><button className="button" disabled={streaming} type="submit">{streaming ? '发送中…' : '发送'}</button></div>
  </form>;
}
