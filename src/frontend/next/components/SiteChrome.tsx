import type { ReactNode } from 'react';

export function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <main className="page-shell">
      <nav className="topbar">
        <a className="brand" href="/">
          <span className="brand__mark">楼</span>
          <span>楼阁</span>
        </a>
        <div className="topbar__links">
          <a href="/characters/public">公开角色</a>
          <a href="/login">登录</a>
          <a className="button button--small" href="/register">注册</a>
        </div>
      </nav>
      {children}
    </main>
  );
}
