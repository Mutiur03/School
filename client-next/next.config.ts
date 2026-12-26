import type { NextConfig } from 'next';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const monorepoRoot = join(projectRoot, '..');
const require = createRequire(import.meta.url);

// Dual deploy: same next.config for Vercel + OpenNext/Cloudflare.
// OpenNext sets OPEN_NEXT=1 via scripts/run-with-open-next.mjs.
const isOpenNextBuild = process.env.OPEN_NEXT === '1';

/**
 * Vercel (monorepo): trace from repo root so hoisted next/@swc/helpers land in /var/task.
 * OpenNext (pnpm monorepo): set outputFileTracingRoot so standalone output is nested at
 * `.next/standalone/client-next/.next/...`, which OpenNext resolves via getPackagePath().
 *
 * Do NOT add Vercel `outputFileTracingIncludes` that glob through `node_modules/<pkg>`
 * symlink paths — Vercel's packager rejects the deploy with
 * "files in symlinked directories" (vercel/vercel#17348). Let NFT follow realpaths.
 */

// Monorepo NFT otherwise walks sibling apps / CF build tooling / native
// binaries. Images are unoptimized — sharp is unused at runtime.
const tracingExcludes = [
  '**/node_modules/sharp/**/*',
  '**/node_modules/@img/**/*',
  '**/node_modules/puppeteer/**/*',
  '**/node_modules/puppeteer-core/**/*',
  '**/node_modules/@puppeteer/**/*',
  '**/node_modules/chromium-bidi/**/*',
  '**/node_modules/playwright/**/*',
  '**/node_modules/playwright-core/**/*',
  '**/node_modules/@playwright/**/*',
  '**/node_modules/workerd/**/*',
  '**/node_modules/@cloudflare/workerd-*/**/*',
  '**/node_modules/wrangler/**/*',
  '**/node_modules/miniflare/**/*',
  '**/node_modules/@opennextjs/**/*',
  '**/node_modules/esbuild/**/*',
  '**/node_modules/@esbuild/**/*',
  '**/node_modules/prisma/**/*',
  '**/node_modules/@prisma/**/*',
  '**/node_modules/bcrypt/**/*',
  '**/node_modules/@napi-rs/**/*',
  '**/node_modules/typescript/**/*',
  '**/node_modules/turbo/**/*',
  '**/node_modules/@turbo/**/*',
  // Workspace pkgs are webpack-bundled (transpilePackages); their node_modules
  // entries are symlinks and trip Vercel's serverless packager.
  'node_modules/@school/**/*',
  '../packages/**/*',
  '../apps/server/**/*',
  '../dashboard/**/*',
  '../workers/**/*',
  '../.git/**/*',
  '../.github/**/*',
  '../.turbo/**/*',
];

/**
 * Browser protections for every page. The full content policy is report-only for now: the browser
 * console lists what it would block, and nothing breaks. Once it stays quiet, move it into
 * `Content-Security-Policy`.
 */
const contentPolicy = [
  "default-src 'self'",
  // Next's inline bootstrap, Google Analytics and Vercel Analytics.
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://va.vercel-scripts.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  // Notices and routines from the CDN, result PDFs from a blob, the Google map.
  "frame-src 'self' blob: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'Content-Security-Policy-Report-Only', value: contentPolicy },
];

const nextConfig: NextConfig = {
  // `output: "standalone"` is only needed by OpenNext/Cloudflare (it bundles the
  // standalone server itself). Vercel does its own tracing/packaging natively —
  // forcing standalone mode there makes Vercel's onBuildComplete step depend on
  // `.next/next-server.js.nft.json`, which Turbopack doesn't produce in that
  // shape (confirmed broken in production, 2026-08-15). Leaving it unset on
  // Vercel lets its native builder handle the monorepo trace.
  ...(isOpenNextBuild
    ? {
        output: 'standalone',
        outputFileTracingRoot: monorepoRoot,
        // Monorepo NFT includes for OpenNext esbuild bundle (next-build.mjs also copies full packages).
        // OpenNext does not use Vercel's symlink-sensitive packager, so these are OK.
        outputFileTracingIncludes: {
          '/*': [
            '../node_modules/next/dist/**/*',
            '../node_modules/@swc/helpers/**/*',
            '../node_modules/styled-jsx/**/*',
            'node_modules/@swc/helpers/**/*',
            'node_modules/styled-jsx/**/*',
          ],
        },
        outputFileTracingExcludes: {
          '/*': tracingExcludes,
        },
      }
    : {
        outputFileTracingRoot: monorepoRoot,
        outputFileTracingExcludes: {
          '/*': tracingExcludes,
        },
      }),
  transpilePackages: ['@school/common-ui', '@school/shared-schemas'],
  turbopack: {
    // Must match outputFileTracingRoot (Next warns + picks tracing root if they diverge).
    root: monorepoRoot,
  },
  images: {
    // Prefer optimizer on Vercel. On OpenNext/CF, use unoptimized unless a
    // custom loader is configured — CF Images binding is not wired yet.
    // ...(isOpenNextBuild ? { unoptimized: true } : {}),
    unoptimized: true,
    // Slightly lower default quality reduces LCP bytes on both platforms.
    qualities: [45, 50, 75],
    formats: ['image/avif', 'image/webp'],
    // minimumCacheTTL: 60 * 60 * 24 * 7,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          ...securityHeaders,
          {
            key: 'Link',
            value: '</bg_main_july.gif>; rel=preload; as=image; fetchpriority=high',
          },
        ],
      },
      {
        source: '/fonts/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/bg_main_july.gif',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        source: '/logo.png',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        source: '/header.png',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
    ];
  },
  async rewrites() {
    const rewrites = [
      {
        source: '/favicon.ico',
        destination: '/favicon',
      },
    ];

    if (process.env.NODE_ENV !== 'development') {
      return rewrites;
    }

    const tenantRouter =
      process.env.TENANT_ROUTER_URL?.replace(/\/+$/, '') || 'http://127.0.0.1:8787';

    return [
      ...rewrites,
      {
        source: '/api/:path*',
        destination: `${tenantRouter}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;

// Keep OpenNext out of the Vercel production config graph — load only for local CF preview.
if (process.env.NODE_ENV === 'development') {
  require('@opennextjs/cloudflare').initOpenNextCloudflareForDev();
}
