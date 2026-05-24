const path = require('node:path');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' http: https: data: blob:; style-src 'self' 'unsafe-inline' http: https:; img-src 'self' data: blob: http: https:; font-src 'self' data: http: https:; connect-src 'self' http: https: ws: wss:; form-action 'self' http: https:" },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=15552000; includeSubDomains' }
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: {
    root: path.resolve(__dirname)
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders
      }
    ];
  },
  async rewrites() {
    const apiBase = process.env.BACKEND_API_BASE || process.env.NEXT_PUBLIC_API_BASE || 'http://127.0.0.1:3217';
    return [
      { source: '/api/:path*', destination: `${apiBase}/api/:path*` },
      { source: '/chat/:conversationId/model', destination: `${apiBase}/chat/:conversationId/model` },
      { source: '/chat/:conversationId/delete', destination: `${apiBase}/chat/:conversationId/delete` },
      { source: '/chat/:conversationId/message', destination: `${apiBase}/chat/:conversationId/message` },
      { source: '/chat/:conversationId/message/stream', destination: `${apiBase}/chat/:conversationId/message/stream` },
      { source: '/chat/:conversationId/regenerate/:messageId', destination: `${apiBase}/chat/:conversationId/regenerate/:messageId` },
      { source: '/chat/:conversationId/regenerate/:messageId/stream', destination: `${apiBase}/chat/:conversationId/regenerate/:messageId/stream` },
      { source: '/chat/:conversationId/optimize-input', destination: `${apiBase}/chat/:conversationId/optimize-input` },
      { source: '/chat/:conversationId/optimize-input/stream', destination: `${apiBase}/chat/:conversationId/optimize-input/stream` },
      { source: '/chat/:conversationId/switch/:messageId', destination: `${apiBase}/chat/:conversationId/switch/:messageId` },
      { source: '/chat/:conversationId/branch/:messageId', destination: `${apiBase}/chat/:conversationId/branch/:messageId` },
      { source: '/chat/:conversationId/messages/history', destination: `${apiBase}/chat/:conversationId/messages/history` },
      { source: '/chat/:conversationId/messages/:messageId/:operation(delete|edit)', destination: `${apiBase}/chat/:conversationId/messages/:messageId/:operation` },
      { source: '/chat/:conversationId/messages/:messageId/edit-user', destination: `${apiBase}/chat/:conversationId/messages/:messageId/edit-user` },
      { source: '/chat/:conversationId/messages/:messageId/edit-user/stream', destination: `${apiBase}/chat/:conversationId/messages/:messageId/edit-user/stream` },
      { source: '/chat/:conversationId/messages/:messageId/replay', destination: `${apiBase}/chat/:conversationId/messages/:messageId/replay` },
      { source: '/chat/:conversationId/messages/:messageId/replay/stream', destination: `${apiBase}/chat/:conversationId/messages/:messageId/replay/stream` },
      { source: '/conversations/:path*', destination: `${apiBase}/conversations/:path*` },
      { source: '/healthz', destination: `${apiBase}/healthz` },
      { source: '/public/uploads/:path*', destination: `${apiBase}/public/uploads/:path*` }
    ];
  }
};

module.exports = nextConfig;
