import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { backendGet } from '@/lib/backend';

export async function AuthenticatedShell({ children, active }: { children: ReactNode; active?: string }) {
  const session = await backendGet('/dashboard');
  if (session.loginRequired) redirect('/login');
  const nav = [
    ['控制台', '/dashboard'],
    ['会话', '/conversations'],
    ['站内信', '/messages'],
    ['个人资料', '/profile'],
    ['帮助', '/support']
  ];
  return (
    <main className="app-shell">
      <nav className="app-topbar">
        <Link className="brand" href="/dashboard"><span className="brand__mark">楼</span><span>楼阁</span></Link>
        <div className="app-nav">
          {nav.map(([label, href]) => <Link className={active === href ? 'is-active' : ''} key={href} href={href}>{label}</Link>)}
        </div>
      </nav>
      {children}
    </main>
  );
}

export function LoginPrompt(): never {
  redirect('/login');
}
