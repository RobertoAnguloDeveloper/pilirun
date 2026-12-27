import type { NextConfig } from 'next';
import { execFileSync } from 'node:child_process';
const config: NextConfig = {
  compiler: {
    // Vercel snapshots public/ before a shell command following next build.
    async runAfterProductionCompile({ projectDir }) {
      execFileSync(process.execPath, ['scripts/finalize-assets.mjs'], {
        cwd: projectDir,
        stdio: 'inherit',
      });
    },
  },
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.npm_package_version ?? '1.0.0',
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
    ];
  },
};
export default config;
