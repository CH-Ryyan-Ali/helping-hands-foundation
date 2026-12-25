import { Hono } from 'hono';

/**
 * Minimal Cloudflare Worker bindings for Phase 1 (foundation only).
 * Hyperdrive, database, ImageKit, email, and auth bindings will be added in Phase 2.
 * No local typings package is required so existing package.json dependencies remain untouched.
 */
export interface CloudflareEnv {
  ASSETS: {
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  };
  APP_URL?: string;
  NODE_ENV?: string;
  TRUST_PROXY?: string;
}

type AppBindings = {
  Bindings: CloudflareEnv;
};

const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://www.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://ik.imagekit.io https:; connect-src 'self' https://upload.imagekit.io https://challenges.cloudflare.com https://www.google.com; frame-src 'self' https://challenges.cloudflare.com https://www.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https://aistudio.google.com https://*.googleusercontent.com";

const API_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

const SEO_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
};

function applyHeaders(target: Headers, headers: Record<string, string>): void {
  for (const [key, value] of Object.entries(headers)) {
    target.set(key, value);
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolvePublicOrigin(requestUrl: string, configuredAppUrl?: string): string {
  const candidate = (configuredAppUrl || '').trim().replace(/\/+$/, '');
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall back to request origin when APP_URL is invalid.
    }
  }
  return new URL(requestUrl).origin;
}

const app = new Hono<AppBindings>();

// Enforce security & non-cacheable headers on all Worker-handled API responses.
app.use('/api', async (c, next) => {
  await next();
  applyHeaders(c.res.headers, API_SECURITY_HEADERS);
});
app.use('/api/*', async (c, next) => {
  await next();
  applyHeaders(c.res.headers, API_SECURITY_HEADERS);
});

// Phase 1 staging-only availability probe (confirms Worker responds only; not API/DB health).
app.get('/api/worker-ping', (c) => {
  return c.json(
    {
      workerAlive: true,
      apiReady: false,
      runtime: 'cloudflare-workers',
      stage: 'phase-1-foundation',
      message:
        'Cloudflare Worker is responding. This endpoint checks Worker availability only, not backend or database health.',
    },
    200,
  );
});

// Phase 1 staging-only health endpoint (fails closed with 503 until backend/DB are wired in Phase 2).
app.get('/api/health', (c) => {
  return c.json(
    {
      ok: false,
      runtime: 'cloudflare-workers',
      stage: 'phase-1-foundation',
      apiConnected: false,
      storage: 'not-connected-phase-1',
      message:
        'Backend API and database are not connected in Cloudflare Workers Phase 1 staging foundation.',
    },
    503,
  );
});

// Match existing robots.txt contract from server/app.ts.
app.get('/robots.txt', (c) => {
  const origin = resolvePublicOrigin(c.req.url, c.env.APP_URL);
  const res = c.text(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /portal',
      'Disallow: /api/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
    ].join('\n'),
    200,
  );
  applyHeaders(res.headers, SEO_SECURITY_HEADERS);
  res.headers.set('Cache-Control', 'public, max-age=3600');
  return res;
});

// Match existing sitemap.xml contract from server/app.ts.
app.get('/sitemap.xml', (c) => {
  const origin = escapeXml(resolvePublicOrigin(c.req.url, c.env.APP_URL));
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: '/', changefreq: 'weekly', priority: '1.0' },
    { loc: '/donate', changefreq: 'monthly', priority: '0.9' },
    { loc: '/join', changefreq: 'monthly', priority: '0.8' },
    { loc: '/verify', changefreq: 'monthly', priority: '0.6' },
    { loc: '/privacy', changefreq: 'yearly', priority: '0.3' },
    { loc: '/terms', changefreq: 'yearly', priority: '0.3' },
  ];
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) =>
        `  <url><loc>${origin}${u.loc}</loc><lastmod>${today}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`,
    ),
    '</urlset>',
  ].join('\n');
  const res = c.text(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8' });
  applyHeaders(res.headers, SEO_SECURITY_HEADERS);
  res.headers.set('Cache-Control', 'public, max-age=3600');
  return res;
});

// STAGING-ONLY PHASE 1 PLACEHOLDER:
// All backend API endpoints fail closed with HTTP 503 until Phase 2 migrates
// server/app.ts, auth/scrypt handling, Neon/Hyperdrive, ImageKit, and email transport.
// Do NOT expose protected routes or bypass authentication here.
app.all('/api', (c) => {
  return c.json(
    {
      error:
        'API endpoints are unavailable in Cloudflare Workers Phase 1 staging foundation. Backend migration is pending Phase 2.',
      stage: 'phase-1-foundation',
      code: 'PHASE_1_NOT_IMPLEMENTED',
    },
    503,
  );
});

app.all('/api/*', (c) => {
  return c.json(
    {
      error:
        'API endpoints are unavailable in Cloudflare Workers Phase 1 staging foundation. Backend migration is pending Phase 2.',
      stage: 'phase-1-foundation',
      code: 'PHASE_1_NOT_IMPLEMENTED',
    },
    503,
  );
});

// Fallback to Cloudflare Workers Static Assets (with SPA index.html fallback via wrangler.jsonc).
app.all('*', (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
