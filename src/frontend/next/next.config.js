const path = require('node:path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: {
    root: path.resolve(__dirname)
  },
  async rewrites() {
    const apiBase = process.env.NEXT_PUBLIC_API_BASE || 'http://127.0.0.1:3217';
    return [
      { source: '/api/:path*', destination: `${apiBase}/api/:path*` },
      { source: '/chat/:path*', destination: `${apiBase}/chat/:path*` },
      { source: '/conversations/:path*', destination: `${apiBase}/conversations/:path*` },
      { source: '/healthz', destination: `${apiBase}/healthz` },
      { source: '/public/uploads/:path*', destination: `${apiBase}/public/uploads/:path*` }
    ];
  }
};

module.exports = nextConfig;
