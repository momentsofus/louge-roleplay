import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '楼阁',
  description: '沉浸式 AI 角色对话空间'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
