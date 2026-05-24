import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function adminApiNotImplemented() {
  return NextResponse.json(
    {
      ok: false,
      error: 'not_found',
      message: '/api/admin/* is not implemented by the Next frontend. Use the legacy /admin pages or add an explicit backend admin API before calling this route.'
    },
    { status: 404 }
  );
}

export function GET() {
  return adminApiNotImplemented();
}

export function POST() {
  return adminApiNotImplemented();
}

export function PUT() {
  return adminApiNotImplemented();
}

export function PATCH() {
  return adminApiNotImplemented();
}

export function DELETE() {
  return adminApiNotImplemented();
}
