import { proxyToLegacyBackend } from '@/lib/legacy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function routePath(params?: { path?: string[] }) {
  const parts = params?.path || [];
  return `/${parts.map(encodeURIComponent).join('/')}`;
}

export async function GET(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  return proxyToLegacyBackend(request, routePath(await context.params));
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

export async function HEAD(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  return proxyToLegacyBackend(request, routePath(await context.params));
}
