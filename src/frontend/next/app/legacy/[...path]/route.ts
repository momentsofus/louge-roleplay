import { redirect } from 'next/navigation';
import { proxyToLegacyBackend } from '@/lib/legacy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function routePath(params?: { path?: string[] }) {
  const parts = params?.path || [];
  return `/${parts.map(encodeURIComponent).join('/')}`;
}

export async function GET(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  const path = routePath(await context.params);
  if (path === '/login') {
    const url = new URL(request.url);
    redirect(`/login${url.search}`);
  }
  return proxyToLegacyBackend(request, path);
}

export async function POST(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  return proxyToLegacyBackend(request, routePath(await context.params));
}

export async function PUT(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  return proxyToLegacyBackend(request, routePath(await context.params));
}

export async function PATCH(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  return proxyToLegacyBackend(request, routePath(await context.params));
}

export async function DELETE(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  return proxyToLegacyBackend(request, routePath(await context.params));
}
