import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: '/privacy.html', destination: '/privacy' },
      { source: '/terms.html', destination: '/terms' }
    ];
  }
};

export default nextConfig;
