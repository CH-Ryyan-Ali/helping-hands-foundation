import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import QRCode from 'qrcode';
import {
  assertProductionAuthConfig,
  buildOtpAuthUri,
  checkCsrfForCookieMutation,
  clearSessionCookie,
  decryptServerSecret,
  encryptServerSecret,
  extractAuthFromContext,
  generateMfaRecoveryCodes,
  generateTotpSecretBase32,
  getSessionSecretStatus,
  hashLoginOtpCode,
  hashPassword,
  inspectSessionTokenMetadata,
  isOriginTrusted,
  isProductionEnvironment,
  OTP_CHALLENGE_TTL_MS,
  packMfaSecretPayload,
  PASSWORD_RESET_TTL_MS,
  setSessionCookie,
  signMfaChallengeToken,
  signSessionToken,
  signUploadClaimToken,
  signVolunteerOtpChallengeToken,
  unpackMfaSecretPayload,
  validatePasswordStrength,
  verifyAdminPasscodeAgainstState,
  verifyAndConsumeMfaRecoveryCode,
  verifyLoginOtpCodeHash,
  verifyMfaChallengeToken,
  verifyPassword,
  verifyTotpCode,
  verifyUploadClaimToken,
  verifyVolunteerOtpChallengeToken,
  wrapMigratedEnvHash,
} from './auth.ts';
import { buildMediaManifest, createBackupExport, restoreBackupPayload } from './backup.ts';
import {
  buildOptimizedPublicImageKitUrl,
  cleanupSupersededMedia,
  createDirectUploadAuth,
  fetchImageKitFileDetails,
  isImageKitConfigured,
  MAX_IMAGE_BYTES,
  purgeStaleOrphanMedia,
  sanitizeAndReencodeUploadImage,
  sanitizeOriginalFileName,
  signImageKitUrl,
  storeLocalUpload,
  uploadBufferToImageKit,
  validateUploadBytes,
} from './media.ts';
import {
  assertProductionStorageConfig,
  CAPTCHA_TRIGGER_FAILURES,
  DEFAULT_TOKEN_BUCKET_CAPACITY,
  DEFAULT_TOKEN_BUCKET_REFILL_MS,
  formatVolunteerId,
  getRepository,
  normalizePhoneForMatch,
  UPLOADS_DIR,
} from './repository.ts';
import {
  createBuiltinCaptchaChallenge,
  getCaptchaProvider,
  getPublicCaptchaConfig,
  verifyCaptchaSubmission,
} from './captcha.ts';
import {
  notifyNewVolunteerApplication,
  resolveAdminPanelUrl,
  sendPasswordResetEmail,
  sendVolunteerOtpEmail,
  syncVolunteerToGoogleSheets,
} from './notifications.ts';
import type { MediaAssetRecord, MediaVisibility } from './types.ts';
import type {
  AuthUser,
  FocusArea,
  InquiryStatus,
  PartnerItem,
  ProjectItem,
  PublicVolunteerVerification,
  SiteSettings,
  TeamMember,
  VolunteerStatus,
} from '../src/types.ts';
import {
  MAX_PROJECT_GALLERY_IMAGES,
  normalizeProjectGallery,
} from '../src/lib/projectGallery.ts';

type AppVariables = {
  authUser: AuthUser | null;
  viaCookie: boolean;
  viaBearer: boolean;
  presentedTokens: string[];
};

const MAX_JSON_BODY_BYTES = 512 * 1024; // 512 KB for standard API JSON endpoints
const MAX_LARGE_BODY_BYTES = 6 * 1024 * 1024; // 6 MB for backup restore & base64 local upload fallback

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
]);

// Populated by server.ts after Express evaluates explicit TRUST_PROXY policy.
const nodeVerifiedClientIps = new WeakMap<object, string>();

export function normalizeClientIp(raw: string | undefined | null): string {
  let ip = String(raw || '').trim();
  if (!ip) return '';
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  return /^[\da-fA-F:.]{2,64}$/.test(ip) ? ip : '';
}

export function registerNodeVerifiedClientIp(incomingReq: object, ip: string): void {
  const normalized = normalizeClientIp(ip);
  if (normalized) {
    nodeVerifiedClientIps.set(incomingReq, normalized);
  }
}

function getTrustProxyMode(): string {
  return (process.env.TRUST_PROXY || '').trim().toLowerCase();
}

function isTrustProxyActive(): boolean {
  const mode = getTrustProxyMode();
  return (
    process.env.NETLIFY === 'true' ||
    process.env.VERCEL === '1' ||
    Boolean(mode && !['0', 'false', 'off', 'none'].includes(mode))
  );
}

function getClientIp(c: Context): string {
  // 1. Netlify Functions runtime context verified edge client IP
  const netlifyIp = (c.env as { context?: { ip?: string } } | undefined)?.context?.ip;
  if (netlifyIp) {
    const clean = normalizeClientIp(netlifyIp);
    if (clean) return clean;
  }

  // 2. Netlify verified edge header (only when actually running on Netlify or TRUST_PROXY=netlify)
  const proxyMode = getTrustProxyMode();
  if (process.env.NETLIFY === 'true' || proxyMode === 'netlify') {
    const nf = normalizeClientIp(c.req.header('x-nf-client-connection-ip'));
    if (nf) return nf;
  }

  // 3. Vercel verified edge headers (only when actually running on Vercel or TRUST_PROXY=vercel)
  if (process.env.VERCEL === '1' || proxyMode === 'vercel') {
    const vercelForwarded = String(c.req.header('x-vercel-forwarded-for') || '')
      .split(',')[0]
      .trim();
    const vf = normalizeClientIp(vercelForwarded);
    if (vf) return vf;

    const realIp = normalizeClientIp(c.req.header('x-real-ip'));
    if (realIp) return realIp;

    const forwarded = String(c.req.header('x-forwarded-for') || '')
      .split(',')[0]
      .trim();
    const xff = normalizeClientIp(forwarded);
    if (xff) return xff;
  }

  // 4. Verified Node/Express socket/proxy IP registered by server.ts
  const incoming = (
    c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined
  )?.incoming;
  if (incoming && nodeVerifiedClientIps.has(incoming)) {
    return nodeVerifiedClientIps.get(incoming)!;
  }

  // 5. Cloudflare single-platform header only if explicitly configured via TRUST_PROXY=cloudflare
  if (proxyMode === 'cloudflare') {
    const cf = normalizeClientIp(c.req.header('cf-connecting-ip'));
    if (cf) return cf;
  }

  // 6. Direct socket address (never trusts spoofable X-Forwarded-For / X-Real-IP headers)
  const socketIp = normalizeClientIp(incoming?.socket?.remoteAddress);
  return socketIp || 'unknown';
}

function isValidEmail(email: string): boolean {
  return email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function maskEmailAddress(email: string): string {
  const cleaned = String(email || '').trim();
  const atIdx = cleaned.indexOf('@');
  if (atIdx <= 0) return cleaned;
  const local = cleaned.slice(0, atIdx);
  const domain = cleaned.slice(atIdx + 1);
  const maskedLocal =
    local.length <= 2
      ? `${local[0] || '*'}*`
      : `${local[0]}${'*'.repeat(Math.min(5, local.length - 2))}${local[local.length - 1]}`;
  return `${maskedLocal}@${domain}`;
}

function formatCooldownWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  return s === 1 ? '1 second' : `${s} seconds`;
}

function maxLockStatus<T extends { locked: boolean; retryAfterSeconds: number; failures: number; captchaRequired: boolean }>(
  statuses: T[],
): T {
  return statuses.reduce((acc, cur) => ({
    ...acc,
    locked: acc.locked || cur.locked,
    retryAfterSeconds: Math.max(acc.retryAfterSeconds, cur.retryAfterSeconds),
    failures: Math.max(acc.failures, cur.failures),
    captchaRequired: acc.captchaRequired || cur.captchaRequired,
  }));
}

async function consumeTokenBuckets(
  repo: ReturnType<typeof getRepository>,
  keys: string[],
): Promise<{ allowed: boolean; retryAfterSeconds: number; tokensRemaining: number }> {
  const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
  let allowed = true;
  let retryAfterSeconds = 0;
  let tokensRemaining = DEFAULT_TOKEN_BUCKET_CAPACITY;
  for (const key of uniqueKeys) {
    const res = await repo.consumeTokenBucket(
      key,
      DEFAULT_TOKEN_BUCKET_CAPACITY,
      DEFAULT_TOKEN_BUCKET_REFILL_MS,
    );
    tokensRemaining = Math.min(tokensRemaining, res.tokensRemaining);
    if (!res.allowed) {
      allowed = false;
      retryAfterSeconds = Math.max(retryAfterSeconds, res.retryAfterSeconds);
    }
  }
  return { allowed, retryAfterSeconds, tokensRemaining };
}

function readStr(val: unknown, maxLen = 2000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const cleaned = url.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';
  // Allow root-relative paths ONLY (explicitly reject protocol-relative "//evil.com")
  if (/^\/(?!\/)/.test(cleaned)) {
    return cleaned.slice(0, 600);
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 600);
    }
  } catch {
    return '';
  }
  return '';
}

function isHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/.test(val.trim());
}

function getOriginFromContext(c: Context): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const trustProxy = isTrustProxyActive();
  const rawProto = trustProxy
    ? String(c.req.header('x-forwarded-proto') || 'http').split(',')[0].trim()
    : c.req.url.startsWith('https://')
      ? 'https'
      : 'http';
  const proto = rawProto === 'https' ? 'https' : 'http';
  const rawHost = String(
    (trustProxy ? c.req.header('x-forwarded-host') || c.req.header('host') : c.req.header('host')) ||
      'localhost:3000',
  )
    .split(',')[0]
    .trim();
  const host = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : 'localhost:3000';
  return `${proto}://${host}`;
}

function stripUnsafeKeys(val: unknown, depth = 0): unknown {
  if (depth > 25 || val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map((item) => stripUnsafeKeys(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = stripUnsafeKeys(v, depth + 1);
  }
  return out;
}

class HttpRequestError extends Error {
  status: ContentfulStatusCode;
  constructor(status: ContentfulStatusCode, message: string) {
    super(message);
    this.status = status;
  }
}

async function readJsonBody(
  c: Context,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<Record<string, unknown>> {
  const contentLengthHeader = c.req.header('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new HttpRequestError(413, 'Request payload exceeds allowed size limit.');
    }
  }
  let rawText = '';
  try {
    rawText = await c.req.text();
  } catch {
    throw new HttpRequestError(400, 'Invalid request body.');
  }
  if (!rawText) return {};
  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    throw new HttpRequestError(413, 'Request payload exceeds allowed size limit.');
  }
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return stripUnsafeKeys(parsed) as Record<string, unknown>;
  } catch {
    throw new HttpRequestError(400, 'Malformed JSON request payload.');
  }
}

async function verifyCurrentAdminCredential(
  adminUser: AuthUser,
  candidatePasscode: string,
): Promise<boolean> {
  if (!candidatePasscode || typeof candidatePasscode !== 'string') return false;
  const repo = getRepository();
  const cfg = await repo.getAuthConfig();
  if (adminUser.id === 'env-admin') {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const check = await verifyAdminPasscodeAgainstState({
      candidatePasscode,
      envPasscode,
      overrideHash: cfg.adminPasscodeOverrideHash,
    });
    if (check.valid && (check.needsMigrationHash || check.needsRehash)) {
      const scryptHash = await hashPassword(candidatePasscode);
      const nextStored =
        check.isEnvDerived && envPasscode ? wrapMigratedEnvHash(envPasscode, scryptHash) : scryptHash;
      await repo.setAdminPasscodeOverride('env-admin', nextStored, cfg.tokenValidAfter, {
        actorEmail: adminUser.email || 'admin@helpinghands.org.pk',
        action: 'Migrated admin passcode hash to OWASP scrypt + AUTH_PEPPER',
        category: 'auth',
        target: 'Admin Console',
      });
    }
    return check.valid;
  }
  const dbAdmin = await repo.getUserById(adminUser.id);
  if (dbAdmin && dbAdmin.role === 'admin') {
    return (await verifyPassword(candidatePasscode, dbAdmin.passwordHash)).valid;
  }
  return false;
}

const recentAlertCooldown = new Map<string, number>();
async function logSecurityEvent(params: {
  actorEmail: string;
  action: string;
  target: string;
  details?: string;
  category?: 'auth' | 'backup';
  throttleKey?: string;
  cooldownMs?: number;
}): Promise<void> {
  try {
    if (params.throttleKey) {
      const now = Date.now();
      const prev = recentAlertCooldown.get(params.throttleKey) || 0;
      const ttl = params.cooldownMs ?? 60_000;
      if (now - prev < ttl) return;
      recentAlertCooldown.set(params.throttleKey, now);
      if (recentAlertCooldown.size > 300) {
        const firstKey = recentAlertCooldown.keys().next().value;
        if (firstKey) recentAlertCooldown.delete(firstKey);
      }
    }
    const repo = getRepository();
    await repo.appendActivityLog({
      actorEmail: params.actorEmail.slice(0, 160),
      action: params.action.slice(0, 180),
      category: params.category || 'auth',
      target: params.target.slice(0, 180),
      details: params.details?.slice(0, 300),
    });
  } catch {
    // never let logging failures mask response handling
  }
}

export function createApiApp() {
  const app = new Hono<{ Variables: AppVariables }>();

  app.onError((err, c) => {
    if (err instanceof HttpRequestError) {
      return c.json({ error: err.message }, err.status);
    }
    const statusCandidate = (err as { status?: number })?.status;
    if (
      typeof statusCandidate === 'number' &&
      statusCandidate >= 400 &&
      statusCandidate < 500
    ) {
      return c.json(
        { error: err.message || 'Invalid request.' },
        statusCandidate as ContentfulStatusCode,
      );
    }
    console.error('[api] Internal error:', err instanceof Error ? err.message : 'Unknown error');
    return c.json({ error: 'An unexpected error occurred. Please try again.' }, 500);
  });

  // Fail-closed production check & strict origin-validated CORS middleware
  app.use('/api/*', async (c, next) => {
    if (isProductionEnvironment()) {
      assertProductionAuthConfig();
      assertProductionStorageConfig();
    }

    const corsMiddleware = cors({
      origin: (origin) => {
        if (!origin) return origin;
        return isOriginTrusted(origin, c) ? origin : null;
      },
      credentials: true,
      allowHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      maxAge: 86400,
    });
    return corsMiddleware(c, next);
  });

  // Security headers, auth extraction, verified-Bearer-only CSRF exemption, and restore lock
  app.use('/api/*', async (c, next) => {
    const { user, viaCookie, viaBearer, presentedTokens } = await extractAuthFromContext(c);
    c.set('authUser', user);
    c.set('viaCookie', viaCookie);
    c.set('viaBearer', viaBearer);
    c.set('presentedTokens', presentedTokens);

    const method = c.req.method.toUpperCase();
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
    // Block cross-site browser mutations even before authentication (prevents Login CSRF & cross-site form submits)
    if (!viaBearer && isMutating) {
      const originHeader = c.req.header('origin');
      const secFetchSite = (c.req.header('sec-fetch-site') || '').toLowerCase();
      const crossSiteOrigin = Boolean(originHeader && !isOriginTrusted(originHeader, c));
      const crossSiteFetch = secFetchSite === 'cross-site';
      const cookieCsrfInvalid = viaCookie && !checkCsrfForCookieMutation(c);

      if (crossSiteOrigin || crossSiteFetch || cookieCsrfInvalid) {
        await logSecurityEvent({
          actorEmail: user?.email || 'anonymous',
          action: 'Security alert: Blocked cross-site state mutation (CSRF)',
          target: c.req.path,
          details: `Origin: ${originHeader || 'none'}`,
          throttleKey: `csrf:${getClientIp(c)}:${c.req.path}`,
        });
        return c.json({ error: 'Cross-site request blocked.' }, 403);
      }
    }

    // Maintenance lock during active restore
    if (
      isMutating &&
      !c.req.path.startsWith('/api/admin/restore') &&
      !c.req.path.startsWith('/api/auth/')
    ) {
      const repo = getRepository();
      if (await repo.isRestoreInProgress()) {
        return c.json(
          { error: 'Database restore is currently in progress. Please retry in a few seconds.' },
          503,
        );
      }
    }

    await next();

    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    const proto = String(c.req.header('x-forwarded-proto') || '').toLowerCase();
    const host = String(c.req.header('x-forwarded-host') || c.req.header('host') || '');
    if (
      (proto === 'https' || c.req.url.startsWith('https://')) &&
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)
    ) {
      c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    // Never allow browsers or CDNs to cache dynamic/private JSON API responses (public /api/site manages its own short SWR cache + ETag)
    if (!c.req.path.startsWith('/api/media/') && c.req.path !== '/api/site') {
      c.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      c.header('Pragma', 'no-cache');
      c.header('Expires', '0');
    }
  });

  app.get('/api/health', async (c) => {
    const repo = getRepository();
    try {
      await repo.init();
      return c.json({ ok: true, storage: repo.kind, media: isImageKitConfigured() ? 'imagekit' : 'local' });
    } catch {
      return c.json({ ok: false, error: 'Database unavailable' }, 500);
    }
  });

  // Serve robots.txt and sitemap.xml for SEO
  app.get('/robots.txt', (c) => {
    const origin = getOriginFromContext(c);
    return c.text(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /portal',
        'Disallow: /api/',
        '',
        `Sitemap: ${origin}/sitemap.xml`,
      ].join('\n'),
    );
  });

  app.get('/sitemap.xml', (c) => {
    const origin = getOriginFromContext(c);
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
    return c.text(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8' });
  });

  // Serve public local uploads safely from data/uploads (blocks private volunteer photos & executes zero inline content)
  app.get('/uploads/:filename', async (c) => {
    const rawName = String(c.req.param('filename') || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      return c.json({ error: 'Invalid filename' }, 400);
    }
    const repo = getRepository();
    const asset = await repo.findMediaAssetByUrlOrFileId(rawName);
    if (asset && asset.visibility === 'private_volunteer') {
      return c.json({ error: 'Private volunteer media requires authorized access.' }, 403);
    }

    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      return c.json({ error: 'File not found' }, 404);
    }
    const ext = path.extname(rawName).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.avif': 'image/avif',
    };
    const contentType = mimeMap[ext];
    if (!contentType) {
      return c.json({ error: 'Unsupported media file type.' }, 403);
    }
    const buf = fs.readFileSync(resolved);
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cross-Origin-Resource-Policy': 'same-site',
      },
    });
  });

  // Authorized media delivery endpoint for private volunteer photos & tracked assets
  app.get('/api/media/:id', async (c) => {
    const id = String(c.req.param('id') || '').trim();
    if (!id || !/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
      return c.json({ error: 'Invalid media ID' }, 400);
    }
    const repo = getRepository();
    const asset = await repo.getMediaAssetById(id);
    if (!asset) {
      return c.json({ error: 'Media asset not found.' }, 404);
    }

    if (asset.visibility === 'private_volunteer') {
      const user = c.get('authUser');
      let authorized = false;

      if (user?.role === 'admin') {
        authorized = true;
      } else if (user && asset.ownerUserId && asset.ownerUserId === user.id) {
        authorized = true;
      } else {
        const linkedVol = await repo.getVolunteerByPhotoUrl(`/api/media/${asset.id}`);
        if (linkedVol) {
          if (user && linkedVol.user_id === user.id) {
            authorized = true;
          } else if (linkedVol.status === 'Approved') {
            authorized = true; // Approved volunteers are publicly verifiable via QR /verify
          }
        }
      }

      if (!authorized) {
        return c.json(
          { error: 'Authorization required to view this private volunteer document.' },
          user ? 403 : 401,
          { 'Cache-Control': 'private, no-store' },
        );
      }

      const wantsUrl = c.req.query('format') === 'url';

      if (asset.provider === 'imagekit') {
        const signed = signImageKitUrl(asset.url, 300);
        if (wantsUrl) {
          return c.json({ url: signed }, 200, { 'Cache-Control': 'private, no-store' });
        }
        return new Response(null, {
          status: 302,
          headers: {
            Location: signed,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }

      const resolved = path.resolve(UPLOADS_DIR, asset.fileId);
      if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
        return c.json({ error: 'File missing from storage.' }, 404);
      }
      if (wantsUrl) {
        return c.json({ url: `/api/media/${asset.id}` }, 200, { 'Cache-Control': 'private, no-store' });
      }
      const buf = fs.readFileSync(resolved);
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': asset.mimeType || 'image/jpeg',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Content-Security-Policy': "default-src 'none'; sandbox",
        },
      });
    }

    // Public asset
    const wantsUrl = c.req.query('format') === 'url';
    if (asset.provider === 'imagekit') {
      const optimized = buildOptimizedPublicImageKitUrl(asset.url, asset.mimeType);
      if (wantsUrl) {
        return c.json({ url: optimized }, 200, { 'Cache-Control': 'private, no-store' });
      }
      return new Response(null, {
        status: 302,
        headers: {
          Location: optimized,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
        },
      });
    }
    const resolved = path.resolve(UPLOADS_DIR, asset.fileId);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      return c.json({ error: 'File not found.' }, 404);
    }
    if (wantsUrl) {
      return c.json({ url: `/api/media/${asset.id}` }, 200, { 'Cache-Control': 'private, no-store' });
    }
    const buf = fs.readFileSync(resolved);
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': asset.mimeType || 'image/jpeg',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  });

  // Fast bounded in-memory limiter for public read-only /api/site to avoid DB write transactions on every page load
  const publicSiteRateBuckets = new Map<string, number[]>();
  let publicSiteLastPrune = 0;
  function isPublicSiteRateLimited(ip: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    if (now - publicSiteLastPrune > windowMs || publicSiteRateBuckets.size > 5000) {
      publicSiteLastPrune = now;
      for (const [k, ts] of publicSiteRateBuckets) {
        const recent = ts.filter((t) => now - t < windowMs);
        if (recent.length === 0) publicSiteRateBuckets.delete(k);
        else publicSiteRateBuckets.set(k, recent);
      }
    }
    const existing = publicSiteRateBuckets.get(ip) || [];
    const recent = existing.filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      publicSiteRateBuckets.set(ip, recent);
      return true;
    }
    recent.push(now);
    publicSiteRateBuckets.set(ip, recent);
    return false;
  }

  let cachedSiteJson: { ref: object; body: string; etag: string } | null = null;

  // Public site data (rate limited against automated scraping bursts, cached safely with ETag + SWR)
  app.get('/api/site', async (c) => {
    const ip = getClientIp(c);
    if (isPublicSiteRateLimited(ip, 180, 60 * 1000)) {
      c.header('Retry-After', '60');
      return c.json({ error: 'Too many requests. Please slow down.' }, 429);
    }
    const repo = getRepository();
    const siteData = await repo.getPublicSiteData();
    if (!cachedSiteJson || cachedSiteJson.ref !== siteData) {
      const body = JSON.stringify(siteData);
      const hash = crypto.createHash('sha1').update(body).digest('hex').slice(0, 16);
      cachedSiteJson = { ref: siteData, body, etag: `W/"${hash}"` };
    }
    const ifNoneMatch = c.req.header('if-none-match');
    if (ifNoneMatch && ifNoneMatch === cachedSiteJson.etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: cachedSiteJson.etag,
          'Cache-Control': 'public, max-age=15, stale-while-revalidate=60',
        },
      });
    }
    return new Response(cachedSiteJson.body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ETag: cachedSiteJson.etag,
        'Cache-Control': 'public, max-age=15, stale-while-revalidate=60',
      },
    });
  });

  // Public QR / ID verification endpoint (never leaks sensitive fields or unapproved dates/photos)
  app.get('/api/volunteers/verify/:volunteerId', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    if (await repo.isRateLimited(`verify:${ip}`, 30, 60 * 1000)) {
      c.header('Retry-After', '60');
      return c.json({ error: 'Too many verification requests. Please wait a minute.' }, 429);
    }
    const rawId = String(c.req.param('volunteerId') || '').trim().toUpperCase();
    if (!/^HHF-V-\d{1,6}$/.test(rawId)) {
      return c.json(
        { error: 'Enter a valid Helping Hands Foundation ID (e.g. HHF-V-0001).' },
        400,
      );
    }
    const vol = await repo.getVolunteerByPublicId(rawId);
    if (!vol) {
      const payload: PublicVolunteerVerification = {
        found: false,
        verified: false,
        volunteer_id: rawId,
      };
      return c.json(payload);
    }
    const isApproved = vol.status === 'Approved';
    const payload: PublicVolunteerVerification = {
      found: true,
      verified: isApproved,
      volunteer_id: vol.volunteer_id,
      full_name: isApproved ? vol.full_name : undefined,
      role_title: isApproved ? vol.role_title : undefined,
      city: isApproved ? vol.city : undefined,
      status: vol.status,
      member_since: isApproved ? vol.member_since : undefined,
      photo_url: isApproved ? vol.photo_url : undefined,
    };
    return c.json(payload);
  });

  // Contact form with hardened spam protection & DB-persisted rate limiting
  app.post('/api/contact', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    if (await repo.isRateLimited(`contact:${ip}`, 5, 15 * 60 * 1000)) {
      c.header('Retry-After', '900');
      return c.json(
        { error: 'Too many messages sent recently. Please try again later.' },
        429,
      );
    }
    const body = await readJsonBody(c);
    const { honeypot, startedAt } = body;
    if (typeof honeypot === 'string' && honeypot.trim().length > 0) {
      return c.json({ ok: true });
    }
    if (typeof startedAt === 'number' && Number.isFinite(startedAt)) {
      const elapsedMs = Date.now() - startedAt;
      if (elapsedMs >= 0 && elapsedMs < 1200) {
        return c.json({ ok: true });
      }
    }

    const cleanName = readStr(body.name, 120);
    const cleanEmail = readStr(body.email, 160).toLowerCase();
    const cleanSubject = readStr(body.subject, 120) || 'General enquiry';
    const cleanMessage = readStr(body.message, 2000);

    if (cleanName.length < 2 || !isValidEmail(cleanEmail) || cleanMessage.length < 6) {
      return c.json(
        {
          error: 'Please enter a valid name, email address and message (at least 6 characters).',
        },
        400,
      );
    }

    const linkMatches = cleanMessage.match(/https?:\/\/|www\./gi) || [];
    if (linkMatches.length > 2) {
      return c.json({ error: 'Please avoid including multiple links in your message.' }, 400);
    }

    if (await repo.isRateLimited(`contact-email:${cleanEmail}`, 3, 15 * 60 * 1000)) {
      c.header('Retry-After', '900');
      return c.json(
        { error: 'Please wait a little while before sending another enquiry.' },
        429,
      );
    }

    const recentDuplicate = await repo.findRecentDuplicateInquiry(
      cleanEmail,
      cleanMessage.toLowerCase(),
      10 * 60 * 1000,
    );
    if (recentDuplicate) {
      return c.json(
        { error: 'We have already received this message. Our team will be in touch shortly.' },
        409,
      );
    }

    await repo.createInquiry({
      id: crypto.randomUUID(),
      name: cleanName,
      email: cleanEmail,
      subject: cleanSubject,
      message: cleanMessage,
      status: 'Unread',
      createdAt: new Date().toISOString(),
    });
    return c.json({ ok: true });
  });

  // Auth endpoints
  app.get('/api/auth/me', (c) => {
    return c.json({ user: c.get('authUser') });
  });

  app.get('/api/auth/admin-status', async (c) => {
    const repo = getRepository();
    const cfg = await repo.getAuthConfig();
    const hasEnvPasscode = Boolean(
      process.env.ADMIN_PASSCODE?.trim() || cfg.adminPasscodeOverrideHash,
    );
    return c.json({
      hasEnvPasscode,
      claimed: hasEnvPasscode || cfg.hasAdminUser,
    });
  });

  app.get('/api/auth/captcha', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    if (await repo.isRateLimited(`captcha-get:${ip}`, 30, 60 * 1000)) {
      c.header('Retry-After', '60');
      return c.json({ error: 'Too many verification challenges requested. Please wait a moment.' }, 429);
    }
    const config = getPublicCaptchaConfig();
    c.header('Cache-Control', 'no-store');
    if (config.provider === 'builtin') {
      return c.json({
        ...config,
        ...createBuiltinCaptchaChallenge(),
      });
    }
    return c.json(config);
  });

  app.post('/api/auth/admin-claim', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const lockKey = `admin-claim:${ip}`;
    const lock = await repo.getLoginLockoutStatus(lockKey);
    if (lock.locked) {
      c.header('Retry-After', String(lock.retryAfterSeconds));
      return c.json(
        {
          error: `Too many setup attempts. Please wait ${formatCooldownWait(lock.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: lock.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const body = await readJsonBody(c);
    if (lock.captchaRequired) {
      const cap = await verifyCaptchaSubmission(body, ip);
      if (!cap.valid) {
        return c.json(
          {
            error: cap.error || 'Please complete the human verification challenge.',
            captchaRequired: true,
            captchaProvider: cap.provider,
            failures: lock.failures,
          },
          403,
        );
      }
    }

    const bucket = await consumeTokenBuckets(repo, [`tb:admin-claim:ip:${ip}`]);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many setup attempts. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: bucket.retryAfterSeconds,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const cfg = await repo.getAuthConfig();
    const hasEnvPasscode = Boolean(
      process.env.ADMIN_PASSCODE?.trim() || cfg.adminPasscodeOverrideHash,
    );
    if (hasEnvPasscode || cfg.hasAdminUser) {
      await repo.recordFailedLoginAttempt(lockKey);
      await logSecurityEvent({
        actorEmail: ip,
        action: 'Security alert: Unauthorized admin claim blocked (already configured)',
        target: '/api/auth/admin-claim',
        throttleKey: `claim-blocked:${ip}`,
      });
      return c.json({ error: 'Admin account has already been configured.' }, 409);
    }

    const email = readStr(body.email, 160).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!isValidEmail(email)) {
      return c.json({ error: 'Please enter a valid admin email address.' }, 400);
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      return c.json({ error: pwErr }, 400);
    }

    await repo.clearLoginLockout(lockKey);
    const passwordHash = await hashPassword(password);
    const user = await repo.claimAdmin(email, passwordHash, {
      actorEmail: email,
      action: 'Claimed administrator account',
      category: 'auth',
      target: email,
    });

    const authUser: AuthUser = { id: user.id, email: user.email, role: 'admin' };
    const { token, expiresAt } = signSessionToken(authUser);
    setSessionCookie(c, token);
    return c.json({ user: { ...authUser, expiresAt }, access_token: token });
  });

  app.post('/api/auth/admin-login', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const ipLockKey = `admin-login:${ip}`;

    const ipLock = await repo.getLoginLockoutStatus(ipLockKey);
    if (ipLock.locked) {
      c.header('Retry-After', String(ipLock.retryAfterSeconds));
      return c.json(
        {
          error: `Please wait ${formatCooldownWait(ipLock.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: ipLock.retryAfterSeconds,
          failures: ipLock.failures,
          captchaRequired: ipLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const body = await readJsonBody(c);
    if (ipLock.captchaRequired) {
      const cap = await verifyCaptchaSubmission(body, ip);
      if (!cap.valid) {
        return c.json(
          {
            error: cap.error || 'Please complete the human verification challenge.',
            captchaRequired: true,
            captchaProvider: cap.provider,
            failures: ipLock.failures,
          },
          403,
        );
      }
    }

    const bucket = await consumeTokenBuckets(repo, [`tb:admin-login:ip:${ip}`]);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many requests. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: bucket.retryAfterSeconds,
          failures: ipLock.failures,
          captchaRequired: ipLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const cfg = await repo.getAuthConfig();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const overrideHash = cfg.adminPasscodeOverrideHash;
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';

    if (!envPasscode && !overrideHash) {
      return c.json({ error: 'Admin passcode login is not configured.' }, 400);
    }

    const passcodeCheck = await verifyAdminPasscodeAgainstState({
      candidatePasscode: passcode,
      envPasscode,
      overrideHash,
    });

    if (!passcodeCheck.valid) {
      const nextIpLock = await repo.recordFailedLoginAttempt(ipLockKey);
      if (nextIpLock.failures >= CAPTCHA_TRIGGER_FAILURES) {
        await logSecurityEvent({
          actorEmail: ip,
          action: 'Security alert: Repeated failed admin login attempts from IP',
          target: 'Admin Console',
          throttleKey: `admin-lockout:${ip}`,
        });
      }
      c.header('Retry-After', String(nextIpLock.retryAfterSeconds));
      const captchaNote = nextIpLock.captchaRequired
        ? ' Complete the security verification below before your next attempt.'
        : '';
      return c.json(
        {
          error: `Invalid admin passcode. Please wait ${formatCooldownWait(nextIpLock.retryAfterSeconds)} before trying again.${captchaNote}`,
          retryAfterSeconds: nextIpLock.retryAfterSeconds,
          failures: nextIpLock.failures,
          captchaRequired: nextIpLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        401,
      );
    }

    await repo.clearLoginLockout(ipLockKey);

    if ((passcodeCheck.needsMigrationHash || passcodeCheck.needsRehash) && passcode) {
      const upgraded = await hashPassword(passcode);
      const nextStored =
        passcodeCheck.isEnvDerived && envPasscode
          ? wrapMigratedEnvHash(envPasscode, upgraded)
          : upgraded;
      // Preserve existing tokenValidAfter so active administrator sessions are not invalidated
      await repo.setAdminPasscodeOverride('env-admin', nextStored, cfg.tokenValidAfter, {
        actorEmail: 'admin@helpinghands.org.pk',
        action: passcodeCheck.needsMigrationHash
          ? 'Migrated initial admin passcode hash to OWASP scrypt + AUTH_PEPPER'
          : 'Upgraded admin passcode hash to OWASP scrypt',
        category: 'auth',
        target: 'Admin Console',
      });
    }

    const authUser: AuthUser = {
      id: 'env-admin',
      email: 'admin@helpinghands.org.pk',
      role: 'admin',
    };

    const mfaCfg = await repo.getAdminMfaConfig();
    if (mfaCfg.enabled && mfaCfg.encryptedSecret) {
      return c.json({
        mfaRequired: true,
        mfaChallengeToken: signMfaChallengeToken(authUser),
      });
    }

    await repo.appendActivityLog({
      actorEmail: 'admin@helpinghands.org.pk',
      action: 'Signed in via passcode',
      category: 'auth',
      target: 'Admin Console',
    });

    const { token, expiresAt } = signSessionToken(authUser);
    setSessionCookie(c, token);
    return c.json({ user: { ...authUser, expiresAt }, access_token: token });
  });

  // Verify TOTP 2FA challenge (or single-use recovery code) for administrator sign-in
  app.post('/api/auth/admin-mfa-verify', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const ipLockKey = `admin-mfa:${ip}`;
    const lock = await repo.getLoginLockoutStatus(ipLockKey);
    if (lock.locked) {
      c.header('Retry-After', String(lock.retryAfterSeconds));
      return c.json(
        {
          error: `Too many invalid verification codes. Please wait ${formatCooldownWait(lock.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: lock.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const body = await readJsonBody(c);
    if (lock.captchaRequired) {
      const cap = await verifyCaptchaSubmission(body, ip);
      if (!cap.valid) {
        return c.json(
          {
            error: cap.error || 'Please complete the human verification challenge.',
            captchaRequired: true,
            captchaProvider: cap.provider,
            failures: lock.failures,
          },
          403,
        );
      }
    }

    const bucket = await consumeTokenBuckets(repo, [`tb:admin-mfa:ip:${ip}`]);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many verification requests. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: bucket.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const challengeToken = typeof body.mfaChallengeToken === 'string' ? body.mfaChallengeToken : '';
    const code = typeof body.code === 'string' ? body.code : '';
    const recoveryCode = typeof body.recoveryCode === 'string' ? body.recoveryCode : '';
    const candidate = (recoveryCode || code).trim();

    const challenge = await verifyMfaChallengeToken(challengeToken);
    if (!challenge) {
      await repo.recordFailedLoginAttempt(ipLockKey);
      return c.json({ error: 'Verification challenge expired. Please sign in again.' }, 401);
    }

    const challengeLockKey = `admin-mfa-jti:${challenge.jti}`;
    const challengeLock = await repo.getLoginLockoutStatus(challengeLockKey);
    if (challengeLock.failures >= 5) {
      await repo.revokeToken(challenge.jti, challenge.exp);
      return c.json(
        { error: 'Too many incorrect verification attempts. Please sign in again.' },
        429,
      );
    }

    const mfaCfg = await repo.getAdminMfaConfig();
    if (!mfaCfg.enabled || !mfaCfg.encryptedSecret) {
      return c.json({ error: 'Two-factor authentication is not enabled.' }, 400);
    }

    let secret = '';
    let recoveryHashes: string[] = [];
    try {
      const unpacked = unpackMfaSecretPayload(decryptServerSecret(mfaCfg.encryptedSecret));
      secret = unpacked.secret;
      recoveryHashes = unpacked.recoveryHashes;
    } catch {
      return c.json({ error: 'Authenticator verification unavailable.' }, 500);
    }

    const totpCheck = !recoveryCode ? verifyTotpCode(secret, candidate, mfaCfg.lastUsedStep) : { valid: false, matchedStep: 0 };
    const recoveryCheck =
      !totpCheck.valid && (Boolean(recoveryCode) || !/^\d{6}$/.test(candidate.replace(/\s+/g, '')))
        ? verifyAndConsumeMfaRecoveryCode(candidate, recoveryHashes)
        : { valid: false, remainingHashes: recoveryHashes };

    if (!totpCheck.valid && !recoveryCheck.valid) {
      const [nextIpLock, nextChallengeLock] = await Promise.all([
        repo.recordFailedLoginAttempt(ipLockKey),
        repo.recordFailedLoginAttempt(challengeLockKey),
      ]);
      if (nextChallengeLock.failures >= 5) {
        await repo.revokeToken(challenge.jti, challenge.exp);
      }
      await logSecurityEvent({
        actorEmail: challenge.user.email,
        action: 'Security alert: Invalid admin 2FA verification attempt',
        target: 'Admin Console',
        throttleKey: `mfa-fail:${ip}`,
      });
      c.header('Retry-After', String(nextIpLock.retryAfterSeconds));
      const captchaNote = nextIpLock.captchaRequired
        ? ' Complete the security check before trying again.'
        : '';
      const baseErr = recoveryCode
        ? 'Invalid recovery code. Please check carefully or use your authenticator app.'
        : 'Invalid 6-digit authenticator code.';
      return c.json(
        {
          error: `${baseErr} Please wait ${formatCooldownWait(nextIpLock.retryAfterSeconds)} before trying again.${captchaNote}`,
          retryAfterSeconds: nextIpLock.retryAfterSeconds,
          failures: nextIpLock.failures,
          captchaRequired: nextIpLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        401,
      );
    }

    await repo.clearLoginLockout(ipLockKey);
    await repo.clearLoginLockout(challengeLockKey);
    await repo.revokeToken(challenge.jti, challenge.exp);

    if (totpCheck.valid) {
      await repo.recordAdminMfaStep(totpCheck.matchedStep);
      await repo.appendActivityLog({
        actorEmail: challenge.user.email,
        action: 'Signed in with Two-Factor Authentication',
        category: 'auth',
        target: 'Admin Console',
      });
    } else if (recoveryCheck.valid) {
      const updatedSecret = encryptServerSecret(
        packMfaSecretPayload(secret, recoveryCheck.remainingHashes),
      );
      await repo.enableAdminMfa(updatedSecret, mfaCfg.lastUsedStep, {
        actorEmail: challenge.user.email,
        action: 'Signed in with single-use 2FA recovery code',
        category: 'auth',
        target: 'Admin Console',
        details: `${recoveryCheck.remainingHashes.length} recovery code(s) remaining`,
      });
    }

    const { token, expiresAt } = signSessionToken(challenge.user);
    setSessionCookie(c, token);
    return c.json({ user: { ...challenge.user, expiresAt }, access_token: token });
  });

  app.post('/api/auth/admin-change-password', async (c) => {
    const authUser = c.get('authUser');
    if (!authUser) return c.json({ error: 'Authentication required.' }, 401);
    if (authUser.role !== 'admin') return c.json({ error: 'Administrator access required.' }, 403);

    const repo = getRepository();
    const ip = getClientIp(c);
    const lockKey = `admin-pw:${authUser.id || ip}`;
    const lock = await repo.getLoginLockoutStatus(lockKey);
    if (lock.locked) {
      c.header('Retry-After', String(lock.retryAfterSeconds));
      return c.json(
        {
          error: `Too many failed verification attempts. Please wait ${formatCooldownWait(lock.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: lock.retryAfterSeconds,
        },
        429,
      );
    }

    const body = await readJsonBody(c);
    const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode : '';
    const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode : '';

    if (!currentPasscode) {
      return c.json({ error: 'Enter your current password or passcode.' }, 400);
    }
    const pwErr = validatePasswordStrength(newPasscode);
    if (pwErr) {
      return c.json({ error: pwErr }, 400);
    }
    if (currentPasscode === newPasscode) {
      return c.json({ error: 'Choose a new passcode different from the current one.' }, 400);
    }

    const verified = await verifyCurrentAdminCredential(authUser, currentPasscode);
    if (!verified) {
      const nextLock = await repo.recordFailedLoginAttempt(lockKey);
      c.header('Retry-After', String(nextLock.retryAfterSeconds));
      return c.json(
        {
          error: `Current password/passcode is incorrect. Please wait ${formatCooldownWait(nextLock.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: nextLock.retryAfterSeconds,
        },
        401,
      );
    }

    await repo.clearLoginLockout(lockKey);
    // Revoke previously presented tokens
    for (const tok of c.get('presentedTokens') || []) {
      const meta = inspectSessionTokenMetadata(tok);
      if (meta) await repo.revokeToken(meta.jti, meta.exp);
    }

    const newHash = await hashPassword(newPasscode);
    const rotatedAt = Date.now() + 1;
    await repo.setAdminPasscodeOverride(authUser.id, newHash, rotatedAt, {
      actorEmail: authUser.email,
      action: 'Changed administrator password/passcode',
      category: 'auth',
      target: authUser.email || 'Admin Console',
    });

    const nextAuth: AuthUser = { id: authUser.id, email: authUser.email, role: 'admin' };
    const { token, expiresAt } = signSessionToken(nextAuth, rotatedAt);
    setSessionCookie(c, token);
    return c.json({
      ok: true,
      user: { ...nextAuth, expiresAt },
      access_token: token,
    });
  });

  app.post('/api/auth/register', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const lockKey = `register:${ip}`;
    const lock = await repo.getLoginLockoutStatus(lockKey);
    if (lock.locked) {
      c.header('Retry-After', String(lock.retryAfterSeconds));
      return c.json(
        {
          error: `Please wait ${formatCooldownWait(lock.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: lock.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const body = await readJsonBody(c);
    if (lock.captchaRequired) {
      const cap = await verifyCaptchaSubmission(body, ip);
      if (!cap.valid) {
        return c.json(
          {
            error: cap.error || 'Please complete the human verification challenge.',
            captchaRequired: true,
            captchaProvider: cap.provider,
            failures: lock.failures,
          },
          403,
        );
      }
    }

    const bucket = await consumeTokenBuckets(repo, [`tb:register:ip:${ip}`]);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many registration attempts. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: bucket.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const email = readStr(body.email, 160).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (!isValidEmail(email)) {
      const next = await repo.recordFailedLoginAttempt(lockKey);
      return c.json(
        {
          error: 'Please enter a valid email address.',
          retryAfterSeconds: next.retryAfterSeconds,
          failures: next.failures,
          captchaRequired: next.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        400,
      );
    }
    const pwErr = validatePasswordStrength(password);
    if (pwErr) {
      return c.json({ error: pwErr }, 400);
    }

    if (await repo.getUserByEmail(email)) {
      const next = await repo.recordFailedLoginAttempt(lockKey);
      return c.json(
        {
          error: 'An account with this email already exists. Please log in.',
          retryAfterSeconds: next.retryAfterSeconds,
          failures: next.failures,
          captchaRequired: next.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        409,
      );
    }

    await repo.clearLoginLockout(lockKey);

    const newUser = await repo.createUser({
      id: crypto.randomUUID(),
      email,
      passwordHash: await hashPassword(password),
      role: 'volunteer',
      tokenValidAfter: 0,
      createdAt: new Date().toISOString(),
    });

    const authUser: AuthUser = { id: newUser.id, email: newUser.email, role: newUser.role };
    const { token, expiresAt } = signSessionToken(authUser);
    setSessionCookie(c, token);
    return c.json({ user: { ...authUser, expiresAt }, access_token: token });
  });

  app.post('/api/auth/login', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const body = await readJsonBody(c);
    const email = readStr(body.email, 160).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    const ipLockKey = `login:${ip}:${email || 'anon'}`;
    const acctLockKey = email ? `login-acct:${email}` : '';

    const lockStatuses = await Promise.all([
      repo.getLoginLockoutStatus(ipLockKey),
      ...(acctLockKey ? [repo.getLoginLockoutStatus(acctLockKey)] : []),
    ]);
    const combinedLock = maxLockStatus(lockStatuses);

    if (combinedLock.locked) {
      c.header('Retry-After', String(combinedLock.retryAfterSeconds));
      return c.json(
        {
          error: `Too many failed login attempts. Please wait ${formatCooldownWait(combinedLock.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: combinedLock.retryAfterSeconds,
          failures: combinedLock.failures,
          captchaRequired: combinedLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    if (combinedLock.captchaRequired) {
      const cap = await verifyCaptchaSubmission(body, ip);
      if (!cap.valid) {
        return c.json(
          {
            error: cap.error || 'Please complete the human verification challenge.',
            captchaRequired: true,
            captchaProvider: cap.provider,
            failures: combinedLock.failures,
          },
          403,
        );
      }
    }

    const bucketKeys = [`tb:login:ip:${ip}`];
    if (email) bucketKeys.push(`tb:login:acct:${email}`);
    const bucket = await consumeTokenBuckets(repo, bucketKeys);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many login attempts. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: bucket.retryAfterSeconds,
          failures: combinedLock.failures,
          captchaRequired: combinedLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    if (!email || !password) {
      return c.json({ error: 'Email and password are required.' }, 400);
    }

    const found = await repo.getUserByEmail(email);
    const verifyRes = found
      ? await verifyPassword(password, found.passwordHash)
      : { valid: false, needsRehash: false };

    if (!found || !verifyRes.valid) {
      const updatedStatuses = await Promise.all([
        repo.recordFailedLoginAttempt(ipLockKey),
        ...(acctLockKey ? [repo.recordFailedLoginAttempt(acctLockKey)] : []),
      ]);
      const nextLock = maxLockStatus(updatedStatuses);
      if (nextLock.failures >= CAPTCHA_TRIGGER_FAILURES) {
        await logSecurityEvent({
          actorEmail: email || ip,
          action: 'Security alert: Repeated failed login attempts (CAPTCHA & backoff active)',
          target: email || 'Account login',
          throttleKey: `login-lock:${ip}:${email}`,
        });
      }
      c.header('Retry-After', String(nextLock.retryAfterSeconds));
      const captchaNote = nextLock.captchaRequired
        ? ' Complete the security verification below before your next attempt.'
        : '';
      return c.json(
        {
          error: `Invalid email or password. Please wait ${formatCooldownWait(nextLock.retryAfterSeconds)} before trying again.${captchaNote}`,
          retryAfterSeconds: nextLock.retryAfterSeconds,
          failures: nextLock.failures,
          captchaRequired: nextLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        401,
      );
    }

    await repo.clearLoginLockout(ipLockKey);
    if (acctLockKey) await repo.clearLoginLockout(acctLockKey);

    if (verifyRes.needsRehash) {
      const upgradedHash = await hashPassword(password);
      await repo.updateUserPasswordHash(found.id, upgradedHash, false);
    }

    const authUser: AuthUser = { id: found.id, email: found.email, role: found.role };
    if (found.role === 'admin') {
      const mfaCfg = await repo.getAdminMfaConfig();
      if (mfaCfg.enabled && mfaCfg.encryptedSecret) {
        return c.json({
          mfaRequired: true,
          mfaChallengeToken: signMfaChallengeToken(authUser),
        });
      }
      await repo.appendActivityLog({
        actorEmail: found.email,
        action: 'Signed in as administrator',
        category: 'auth',
        target: found.email,
      });
      const { token, expiresAt } = signSessionToken(authUser);
      setSessionCookie(c, token);
      return c.json({ user: { ...authUser, expiresAt }, access_token: token });
    }

    // Volunteers verify a single-use 6-digit code sent to their Gmail/email before accessing /portal
    const challengeId = crypto.randomUUID();
    const otpCode = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const now = Date.now();
    await repo.createLoginOtp({
      id: challengeId,
      userId: found.id,
      email: found.email,
      codeHash: hashLoginOtpCode(challengeId, found.id, otpCode),
      attempts: 0,
      resends: 0,
      lastSentAt: now,
      expiresAt: now + OTP_CHALLENGE_TTL_MS,
      consumed: false,
      createdAt: now,
    });
    const mailRes = await sendVolunteerOtpEmail({
      toEmail: found.email,
      code: otpCode,
      expiresMinutes: 10,
    });
    const maskedEmail = maskEmailAddress(found.email);
    return c.json({
      otpRequired: true,
      otpChallengeToken: signVolunteerOtpChallengeToken(authUser, challengeId),
      maskedEmail,
      emailSent: mailRes.sent,
      ...(mailRes.sent
        ? {}
        : {
            emailError:
              mailRes.reason || 'Email verification delivery is currently unavailable.',
          }),
      expiresInSeconds: Math.floor(OTP_CHALLENGE_TTL_MS / 1000),
    });
  });

  app.post('/api/auth/volunteer-otp/verify', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const ipLockKey = `votp-ip:${ip}`;
    const body = await readJsonBody(c);
    const otpChallengeToken =
      typeof body.otpChallengeToken === 'string' ? body.otpChallengeToken : '';
    const rawCode = typeof body.code === 'string' ? body.code : '';
    const cleanedCode = rawCode.replace(/\s+/g, '');

    const challenge = await verifyVolunteerOtpChallengeToken(otpChallengeToken);
    if (!challenge) {
      const ipLock = await repo.getLoginLockoutStatus(ipLockKey);
      if (ipLock.locked) {
        c.header('Retry-After', String(ipLock.retryAfterSeconds));
        return c.json(
          {
            error: `Please wait ${formatCooldownWait(ipLock.retryAfterSeconds)} before trying again.`,
            retryAfterSeconds: ipLock.retryAfterSeconds,
          },
          429,
        );
      }
      const bucket = await consumeTokenBuckets(repo, [`tb:otp-verify:ip:${ip}`]);
      if (!bucket.allowed) {
        c.header('Retry-After', String(bucket.retryAfterSeconds));
        return c.json(
          {
            error: `Too many verification attempts. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
            retryAfterSeconds: bucket.retryAfterSeconds,
          },
          429,
        );
      }
      await repo.recordFailedLoginAttempt(ipLockKey);
      return c.json({ error: 'Verification session expired. Please log in again.' }, 401);
    }

    const pairLockKey = `votp:${ip}:${challenge.user.email}`;
    const acctLockKey = `votp-acct:${challenge.user.email}`;
    const combinedLock = maxLockStatus(
      await Promise.all([
        repo.getLoginLockoutStatus(pairLockKey),
        repo.getLoginLockoutStatus(acctLockKey),
      ]),
    );

    if (combinedLock.locked) {
      c.header('Retry-After', String(combinedLock.retryAfterSeconds));
      return c.json(
        {
          error: `Please wait ${formatCooldownWait(combinedLock.retryAfterSeconds)} before trying another code.`,
          locked: true,
          retryAfterSeconds: combinedLock.retryAfterSeconds,
          failures: combinedLock.failures,
          captchaRequired: combinedLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    if (combinedLock.captchaRequired) {
      const cap = await verifyCaptchaSubmission(body, ip);
      if (!cap.valid) {
        return c.json(
          {
            error: cap.error || 'Please complete the human verification challenge.',
            captchaRequired: true,
            captchaProvider: cap.provider,
            failures: combinedLock.failures,
          },
          403,
        );
      }
    }

    const bucket = await consumeTokenBuckets(repo, [
      `tb:otp-verify:ip:${ip}`,
      `tb:otp-verify:acct:${challenge.user.email}`,
    ]);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many verification attempts. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: bucket.retryAfterSeconds,
          failures: combinedLock.failures,
          captchaRequired: combinedLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const record = await repo.getLoginOtp(challenge.jti);
    if (!record || record.consumed || Date.now() > record.expiresAt) {
      return c.json(
        { error: 'Verification code has expired or was already used. Please log in again.' },
        401,
      );
    }

    if (record.attempts >= 5) {
      await repo.revokeToken(challenge.jti, challenge.exp);
      return c.json(
        { error: 'Too many invalid verification codes. Please start a new login.' },
        429,
      );
    }

    if (!/^\d{6}$/.test(cleanedCode)) {
      return c.json({ error: 'Enter the 6-digit verification code sent to your email.' }, 400);
    }

    const validCode = verifyLoginOtpCodeHash(
      challenge.jti,
      challenge.user.id,
      cleanedCode,
      record.codeHash,
    );
    if (!validCode) {
      const [{ attempts: nextAttempts, locked }, nextPair, nextAcct] = await Promise.all([
        repo.incrementLoginOtpAttempt(challenge.jti),
        repo.recordFailedLoginAttempt(pairLockKey),
        repo.recordFailedLoginAttempt(acctLockKey),
      ]);
      const nextLock = maxLockStatus([nextPair, nextAcct]);
      if (locked || nextAttempts >= 5) {
        await repo.revokeToken(challenge.jti, challenge.exp);
        await logSecurityEvent({
          actorEmail: challenge.user.email,
          action: 'Security alert: Repeated invalid volunteer Gmail OTP attempts',
          target: challenge.user.email,
          throttleKey: `votp-fail:${ip}:${challenge.user.email}`,
        });
        c.header('Retry-After', String(nextLock.retryAfterSeconds));
        return c.json(
          {
            error: `Too many invalid verification codes. Please wait ${formatCooldownWait(nextLock.retryAfterSeconds)} and start a new login.`,
            retryAfterSeconds: nextLock.retryAfterSeconds,
            failures: nextLock.failures,
            captchaRequired: nextLock.captchaRequired,
            captchaProvider: getCaptchaProvider(),
          },
          429,
        );
      }
      const remaining = Math.max(0, 5 - nextAttempts);
      c.header('Retry-After', String(nextLock.retryAfterSeconds));
      const captchaNote = nextLock.captchaRequired
        ? ' Complete the security verification below before your next attempt.'
        : '';
      return c.json(
        {
          error: `Invalid verification code (${remaining} left for this code). Please wait ${formatCooldownWait(nextLock.retryAfterSeconds)} before trying again.${captchaNote}`,
          retryAfterSeconds: nextLock.retryAfterSeconds,
          failures: nextLock.failures,
          captchaRequired: nextLock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        401,
      );
    }

    await repo.clearLoginLockout(pairLockKey);
    await repo.clearLoginLockout(acctLockKey);
    await repo.clearLoginLockout(ipLockKey);

    const consumed = await repo.consumeLoginOtp(challenge.jti);
    if (!consumed) {
      return c.json(
        { error: 'Verification code was already used. Please log in again.' },
        401,
      );
    }
    await repo.revokeToken(challenge.jti, challenge.exp);

    const latestUser = await repo.getUserById(challenge.user.id);
    if (!latestUser || latestUser.role !== 'volunteer') {
      return c.json({ error: 'Account not found or unavailable.' }, 401);
    }
    const authUser: AuthUser = {
      id: latestUser.id,
      email: latestUser.email,
      role: latestUser.role,
    };
    const { token, expiresAt } = signSessionToken(authUser, latestUser.tokenValidAfter || 0);
    setSessionCookie(c, token);
    return c.json({ user: { ...authUser, expiresAt }, access_token: token });
  });

  app.post('/api/auth/volunteer-otp/resend', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const body = await readJsonBody(c);
    const otpChallengeToken =
      typeof body.otpChallengeToken === 'string' ? body.otpChallengeToken : '';
    const challenge = await verifyVolunteerOtpChallengeToken(otpChallengeToken);
    if (!challenge) {
      return c.json({ error: 'Verification session expired. Please log in again.' }, 401);
    }

    const bucket = await consumeTokenBuckets(repo, [
      `tb:otp-resend:ip:${ip}`,
      `tb:otp-resend:acct:${challenge.user.email}`,
    ]);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many verification code requests. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before requesting another code.`,
          retryAfterSeconds: bucket.retryAfterSeconds,
        },
        429,
      );
    }

    const record = await repo.getLoginOtp(challenge.jti);
    if (!record || record.consumed || Date.now() > record.expiresAt) {
      return c.json({ error: 'Verification session expired. Please log in again.' }, 401);
    }
    if (record.resends >= 3) {
      return c.json(
        { error: 'Maximum resend limit reached for this login. Please log in again.' },
        429,
      );
    }
    const elapsedMs = Date.now() - record.lastSentAt;
    if (elapsedMs < 45_000) {
      const waitSec = Math.ceil((45_000 - elapsedMs) / 1000);
      c.header('Retry-After', String(waitSec));
      return c.json(
        {
          error: `Please wait ${waitSec}s before requesting another code.`,
          retryAfterSeconds: waitSec,
        },
        429,
      );
    }

    const newCode = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const now = Date.now();
    await repo.updateLoginOtpForResend(
      challenge.jti,
      hashLoginOtpCode(challenge.jti, challenge.user.id, newCode),
      now,
      now + OTP_CHALLENGE_TTL_MS,
    );
    const mailRes = await sendVolunteerOtpEmail({
      toEmail: challenge.user.email,
      code: newCode,
      expiresMinutes: 10,
    });
    return c.json({
      ok: true,
      maskedEmail: maskEmailAddress(challenge.user.email),
      emailSent: mailRes.sent,
      ...(mailRes.sent
        ? {}
        : {
            emailError:
              mailRes.reason || 'Email verification delivery is currently unavailable.',
          }),
      retryAfterSeconds: 45,
    });
  });

  app.post('/api/auth/logout', async (c) => {
    const user = c.get('authUser');
    const repo = getRepository();
    for (const tok of c.get('presentedTokens') || []) {
      const meta = inspectSessionTokenMetadata(tok);
      if (meta) {
        await repo.revokeToken(meta.jti, meta.exp);
      }
    }
    if (user?.role === 'admin') {
      await repo.appendActivityLog({
        actorEmail: user.email,
        action: 'Signed out',
        category: 'auth',
        target: user.email,
      });
    }
    clearSessionCookie(c);
    return c.json({ ok: true });
  });

  // Logged-in volunteer/admin password change (requires current password)
  app.post('/api/auth/change-password', async (c) => {
    const user = c.get('authUser');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);
    if (user.id === 'env-admin') {
      return c.json({ error: 'Use administrator security settings to update passcode.' }, 400);
    }
    const repo = getRepository();
    const lockKey = `pw-change:${user.id}`;
    const lock = await repo.getLoginLockoutStatus(lockKey);
    if (lock.locked) {
      c.header('Retry-After', String(lock.retryAfterSeconds));
      return c.json(
        {
          error: `Please wait ${formatCooldownWait(lock.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: lock.retryAfterSeconds,
        },
        429,
      );
    }

    const body = await readJsonBody(c);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const pwErr = validatePasswordStrength(newPassword);
    if (pwErr) return c.json({ error: pwErr }, 400);
    if (currentPassword === newPassword) {
      return c.json({ error: 'Choose a new password different from the current one.' }, 400);
    }

    const stored = await repo.getUserById(user.id);
    if (!stored || !(await verifyPassword(currentPassword, stored.passwordHash)).valid) {
      const nextLock = await repo.recordFailedLoginAttempt(lockKey);
      c.header('Retry-After', String(nextLock.retryAfterSeconds));
      return c.json(
        {
          error: `Current password is incorrect. Please wait ${formatCooldownWait(nextLock.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: nextLock.retryAfterSeconds,
        },
        401,
      );
    }

    await repo.clearLoginLockout(lockKey);
    for (const tok of c.get('presentedTokens') || []) {
      const meta = inspectSessionTokenMetadata(tok);
      if (meta) await repo.revokeToken(meta.jti, meta.exp);
    }

    const rotatedAt = Date.now() + 1;
    await repo.updateUserPasswordHash(stored.id, await hashPassword(newPassword), true, rotatedAt);
    const nextAuth: AuthUser = { id: stored.id, email: stored.email, role: stored.role };
    const { token, expiresAt } = signSessionToken(nextAuth, rotatedAt);
    setSessionCookie(c, token);
    return c.json({ ok: true, user: { ...nextAuth, expiresAt }, access_token: token });
  });

  // Abuse-resistant volunteer password recovery (generic non-enumerating response; single-use hashed token via email)
  app.post('/api/auth/forgot-password', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const body = await readJsonBody(c);
    const email = readStr(body.email, 160).toLowerCase();
    if (!isValidEmail(email)) {
      return c.json({ error: 'Please enter a valid email address.' }, 400);
    }

    const bucket = await consumeTokenBuckets(repo, [
      `tb:forgot:ip:${ip}`,
      `tb:forgot:email:${email}`,
    ]);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many recovery requests. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: bucket.retryAfterSeconds,
        },
        429,
      );
    }

    const genericMessage =
      'If a volunteer account matches that email and email delivery is configured, reset instructions have been sent.';

    const user = await repo.getUserByEmail(email);
    if (user && user.role === 'volunteer') {
      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const now = Date.now();
      await repo.createPasswordReset({
        tokenHash,
        userId: user.id,
        email: user.email,
        expiresAt: now + PASSWORD_RESET_TTL_MS,
        createdAt: now,
      });
      const resetUrl = `${getOriginFromContext(c)}/login?resetToken=${encodeURIComponent(rawToken)}`;
      await sendPasswordResetEmail({ toEmail: user.email, resetUrl });
    }

    return c.json({ ok: true, message: genericMessage });
  });

  app.post('/api/auth/reset-password', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const lockKey = `reset-pw:${ip}`;
    const lock = await repo.getLoginLockoutStatus(lockKey);
    if (lock.locked) {
      c.header('Retry-After', String(lock.retryAfterSeconds));
      return c.json(
        {
          error: `Please wait ${formatCooldownWait(lock.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: lock.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const body = await readJsonBody(c);
    if (lock.captchaRequired) {
      const cap = await verifyCaptchaSubmission(body, ip);
      if (!cap.valid) {
        return c.json(
          {
            error: cap.error || 'Please complete the human verification challenge.',
            captchaRequired: true,
            captchaProvider: cap.provider,
            failures: lock.failures,
          },
          403,
        );
      }
    }

    const bucket = await consumeTokenBuckets(repo, [`tb:reset:ip:${ip}`]);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many password reset attempts. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          retryAfterSeconds: bucket.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!token || token.length < 20 || token.length > 200) {
      await repo.recordFailedLoginAttempt(lockKey);
      return c.json({ error: 'Invalid or expired password reset link.' }, 400);
    }
    const pwErr = validatePasswordStrength(newPassword);
    if (pwErr) return c.json({ error: pwErr }, 400);

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const record = await repo.consumePasswordReset(tokenHash);
    if (!record) {
      const next = await repo.recordFailedLoginAttempt(lockKey);
      return c.json(
        {
          error: 'This reset link has expired or already been used.',
          retryAfterSeconds: next.retryAfterSeconds,
          failures: next.failures,
          captchaRequired: next.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        400,
      );
    }
    await repo.clearLoginLockout(lockKey);

    const user = await repo.getUserById(record.userId);
    if (!user || user.role !== 'volunteer') {
      return c.json({ error: 'Unable to reset password for this account.' }, 400);
    }

    const rotatedAt = Date.now() + 1;
    await repo.updateUserPasswordHash(user.id, await hashPassword(newPassword), true, rotatedAt);
    await logSecurityEvent({
      actorEmail: user.email,
      action: 'Completed volunteer password reset',
      target: user.email,
    });
    return c.json({ ok: true });
  });

  // Upload authorization (raster images only; SVG/HTML/executables blocked)
  app.post('/api/upload/auth', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    if (await repo.isRateLimited(`upload:${ip}`, 25, 15 * 60 * 1000)) {
      c.header('Retry-After', '900');
      return c.json({ error: 'Too many uploads. Please wait a moment.' }, 429);
    }

    const body = await readJsonBody(c);
    const visibility: MediaVisibility =
      body.visibility === 'private_volunteer' ? 'private_volunteer' : 'public';
    const user = c.get('authUser');

    if (visibility === 'public' && user?.role !== 'admin') {
      return c.json(
        { error: 'Administrator authentication required for public CMS uploads.' },
        user ? 403 : 401,
      );
    }

    const mimeType = readStr(body.mimeType, 60).toLowerCase();
    const size = Number(body.size || 0);
    const originalName = sanitizeOriginalFileName(readStr(body.fileName, 120) || 'upload');
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return c.json(
        { error: 'Unsupported file type. Upload a PNG, JPEG, GIF, or WebP image.' },
        400,
      );
    }
    if (!Number.isFinite(size) || size <= 0 || size > MAX_IMAGE_BYTES) {
      return c.json({ error: 'Image must be smaller than 4 MB.' }, 400);
    }

    if (isImageKitConfigured()) {
      const folder = visibility === 'private_volunteer' ? '/hhf/volunteers' : '/hhf/public';
      const uniqueName = `${crypto.randomUUID().slice(0, 8)}-${originalName}`;
      const auth = createDirectUploadAuth({
        folder,
        fileName: uniqueName,
        isPrivateFile: visibility === 'private_volunteer',
      });
      return c.json({ mode: 'imagekit', ...auth });
    }

    if (isProductionEnvironment()) {
      return c.json(
        { error: 'Production media storage (ImageKit) is not configured.' },
        503,
      );
    }

    return c.json({
      mode: 'local',
      uploadUrl: '/api/upload',
      maxBytes: MAX_IMAGE_BYTES,
    });
  });

  // Direct-to-ImageKit confirmation & server-side verification
  app.post('/api/upload/confirm', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    if (await repo.isRateLimited(`upload:${ip}`, 25, 15 * 60 * 1000)) {
      c.header('Retry-After', '900');
      return c.json({ error: 'Too many uploads. Please wait a moment.' }, 429);
    }

    const body = await readJsonBody(c);
    const fileId = readStr(body.fileId, 120);
    const visibility: MediaVisibility =
      body.visibility === 'private_volunteer' ? 'private_volunteer' : 'public';
    const user = c.get('authUser');

    if (visibility === 'public' && user?.role !== 'admin') {
      return c.json(
        { error: 'Administrator authentication required for public CMS uploads.' },
        user ? 403 : 401,
      );
    }
    if (!fileId || !/^[a-zA-Z0-9_-]{6,120}$/.test(fileId)) {
      return c.json({ error: 'Valid ImageKit fileId is required.' }, 400);
    }
    if (!isImageKitConfigured()) {
      return c.json({ error: 'ImageKit is not configured on this server.' }, 400);
    }

    const details = await fetchImageKitFileDetails(fileId);
    if (!details) {
      return c.json({ error: 'Uploaded file could not be verified on ImageKit.' }, 404);
    }
    const expectedPrefix = visibility === 'private_volunteer' ? '/hhf/volunteers/' : '/hhf/public/';
    if (!details.filePath || !details.filePath.startsWith(expectedPrefix)) {
      return c.json({ error: 'Uploaded file path does not match authorized folder.' }, 400);
    }
    if (details.fileType && details.fileType !== 'image') {
      return c.json({ error: 'Unsupported uploaded file type.' }, 400);
    }
    const ikExt = path.extname(details.filePath).toLowerCase();
    const extMimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
    };
    const detectedMime = (details.mime || extMimeMap[ikExt] || '').toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.has(detectedMime)) {
      return c.json({ error: 'Unsupported uploaded image format.' }, 400);
    }
    if (details.size <= 0 || details.size > MAX_IMAGE_BYTES) {
      return c.json({ error: 'Uploaded file exceeds allowed 4 MB size limit.' }, 400);
    }
    if (visibility === 'private_volunteer' && !details.isPrivateFile) {
      return c.json({ error: 'Volunteer media must be uploaded as a private file.' }, 400);
    }

    const rawSha = readStr(body.sha256, 80);
    const validSha = /^[a-f0-9]{64}$/i.test(rawSha) ? rawSha.toLowerCase() : '';

    const assetId = crypto.randomUUID();
    const publicUrl =
      visibility === 'private_volunteer'
        ? `/api/media/${assetId}`
        : buildOptimizedPublicImageKitUrl(details.url, detectedMime);

    const record: MediaAssetRecord = {
      id: assetId,
      fileId: details.fileId,
      provider: 'imagekit',
      url: visibility === 'private_volunteer' ? details.url : publicUrl,
      providerPath: details.filePath || '',
      originalName: sanitizeOriginalFileName(readStr(body.originalName, 120) || details.name),
      mimeType: detectedMime,
      byteSize: Number(details.size),
      sha256: validSha,
      visibility,
      ownerUserId: user?.id ?? null,
      entityType: readStr(body.entityType, 60) || null,
      entityId: readStr(body.entityId, 80) || null,
      createdAt: new Date().toISOString(),
    };
    await repo.registerMediaAsset(record);

    return c.json({
      url: publicUrl,
      assetId: record.id,
      provider: 'imagekit',
      ...(visibility === 'private_volunteer' && !user
        ? { claimToken: signUploadClaimToken(record.id) }
        : {}),
    });
  });

  // Upload endpoint with strict magic-byte check + server-side ImageMagick re-encoding (strips EXIF & polyglots)
  app.post('/api/upload', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    if (await repo.isRateLimited(`upload:${ip}`, 25, 15 * 60 * 1000)) {
      c.header('Retry-After', '900');
      return c.json({ error: 'Too many uploads. Please wait a moment.' }, 429);
    }

    const user = c.get('authUser');
    const contentType = (c.req.header('content-type') || '').toLowerCase();

    let buf: Buffer;
    let detectedMime = '';
    let originalName = 'upload';
    let visibility: MediaVisibility = 'public';
    let entityType: string | null = null;
    let entityId: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const contentLen = Number(c.req.header('content-length') || 0);
      if (Number.isFinite(contentLen) && contentLen > MAX_LARGE_BODY_BYTES) {
        return c.json({ error: 'Upload exceeds 6 MB maximum limit.' }, 413);
      }
      const form = await c.req.formData();
      const fileEntry = form.get('file');
      if (!fileEntry || typeof fileEntry === 'string') {
        return c.json({ error: 'Image file is required.' }, 400);
      }
      const visRaw = String(form.get('visibility') || 'public');
      visibility = visRaw === 'private_volunteer' ? 'private_volunteer' : 'public';
      entityType = form.get('entityType') ? String(form.get('entityType')).slice(0, 60) : null;
      entityId = form.get('entityId') ? String(form.get('entityId')).slice(0, 80) : null;
      originalName = fileEntry.name || 'upload';
      detectedMime = (fileEntry.type || '').toLowerCase();
      buf = Buffer.from(await fileEntry.arrayBuffer());
    } else {
      const body = await readJsonBody(c, MAX_LARGE_BODY_BYTES);
      visibility = body.visibility === 'private_volunteer' ? 'private_volunteer' : 'public';
      entityType = readStr(body.entityType, 60) || null;
      entityId = readStr(body.entityId, 80) || null;
      originalName = readStr(body.fileName, 120) || 'upload';
      const dataUrl = body.dataUrl;
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
        return c.json({ error: 'Invalid upload payload.' }, 400);
      }
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        return c.json({ error: 'Invalid upload data.' }, 400);
      }
      const header = dataUrl.slice(5, commaIdx);
      detectedMime = (readStr(body.mimeType, 60) || header.split(';')[0] || '').toLowerCase();
      buf = Buffer.from(dataUrl.slice(commaIdx + 1), 'base64');
    }

    if (visibility === 'public' && user?.role !== 'admin') {
      return c.json(
        { error: 'Administrator authentication required for public CMS uploads.' },
        user ? 403 : 401,
      );
    }

    if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
      return c.json({ error: 'Image must be non-empty and smaller than 4 MB.' }, 400);
    }

    const validated = validateUploadBytes(buf, detectedMime);
    if (!validated) {
      await logSecurityEvent({
        actorEmail: user?.email || ip,
        action: 'Security alert: Rejected invalid or disallowed upload file',
        target: originalName,
        details: `Claimed MIME: ${detectedMime || 'unknown'}`,
        throttleKey: `bad-upload:${ip}`,
      });
      return c.json(
        { error: 'Unsupported or disguised file. Only PNG, JPEG, GIF, and WebP images are allowed.' },
        400,
      );
    }

    let sanitized: { buf: Buffer; ext: string; mimeType: string; width: number; height: number };
    try {
      sanitized = sanitizeAndReencodeUploadImage(buf, validated);
    } catch (err) {
      await logSecurityEvent({
        actorEmail: user?.email || ip,
        action: 'Security alert: Blocked corrupted or malicious image upload',
        target: originalName,
        details: err instanceof Error ? err.message : 'Sanitization error',
        throttleKey: `bad-upload-im:${ip}`,
      });
      return c.json(
        {
          error:
            err instanceof Error
              ? err.message
              : 'Uploaded image could not be verified.',
        },
        400,
      );
    }

    if (!isImageKitConfigured() && isProductionEnvironment()) {
      return c.json(
        { error: 'Production media storage (ImageKit) is not configured.' },
        503,
      );
    }

    let asset: MediaAssetRecord;
    let responseUrl: string;
    if (isImageKitConfigured()) {
      const folder = visibility === 'private_volunteer' ? '/hhf/volunteers' : '/hhf/public';
      const baseName = sanitizeOriginalFileName(originalName).replace(/\.[^.]+$/, '') || 'upload';
      const ikFileName = `${crypto.randomUUID().slice(0, 8)}-${baseName}.${sanitized.ext}`;
      const details = await uploadBufferToImageKit({
        buf: sanitized.buf,
        mimeType: sanitized.mimeType,
        fileName: ikFileName,
        folder,
        isPrivateFile: visibility === 'private_volunteer',
      });
      const assetId = crypto.randomUUID();
      const sha256 = crypto.createHash('sha256').update(sanitized.buf).digest('hex');
      const publicUrl =
        visibility === 'private_volunteer'
          ? `/api/media/${assetId}`
          : buildOptimizedPublicImageKitUrl(details.url, sanitized.mimeType);
      asset = {
        id: assetId,
        fileId: details.fileId,
        provider: 'imagekit',
        url: visibility === 'private_volunteer' ? details.url : publicUrl,
        providerPath: details.filePath || '',
        originalName: sanitizeOriginalFileName(originalName),
        mimeType: sanitized.mimeType,
        byteSize: sanitized.buf.length,
        sha256,
        visibility,
        ownerUserId: user?.id ?? null,
        entityType,
        entityId,
        variants: {
          width: sanitized.width,
          height: sanitized.height,
        },
        createdAt: new Date().toISOString(),
      };
      responseUrl = publicUrl;
    } else {
      asset = storeLocalUpload({
        buf: sanitized.buf,
        ext: sanitized.ext,
        mimeType: sanitized.mimeType,
        originalName,
        visibility,
        ownerUserId: user?.id ?? null,
        entityType,
        entityId,
      });
      responseUrl = asset.url;
    }

    await repo.registerMediaAsset(asset);
    if (Math.random() < 0.05) {
      void purgeStaleOrphanMedia(repo);
    }

    return c.json({
      url: responseUrl,
      assetId: asset.id,
      provider: asset.provider,
      ...(visibility === 'private_volunteer' && !user
        ? { claimToken: signUploadClaimToken(asset.id) }
        : {}),
    });
  });

  // Volunteer application
  app.post('/api/volunteers/apply', async (c) => {
    const repo = getRepository();
    const ip = getClientIp(c);
    const body = await readJsonBody(c);
    if (typeof body.honeypot === 'string' && body.honeypot.trim().length > 0) {
      return c.json({ ok: true });
    }

    const currentUserEarly = c.get('authUser');
    const candidateEmail = !currentUserEarly ? readStr(body.email, 160).toLowerCase() : '';
    const lockKey = `volunteer-apply:${ip}`;
    const lock = await repo.getLoginLockoutStatus(lockKey);
    if (lock.locked) {
      c.header('Retry-After', String(lock.retryAfterSeconds));
      return c.json(
        {
          error: `Please wait ${formatCooldownWait(lock.retryAfterSeconds)} before submitting again.`,
          locked: true,
          retryAfterSeconds: lock.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    if (lock.captchaRequired) {
      const cap = await verifyCaptchaSubmission(body, ip);
      if (!cap.valid) {
        return c.json(
          {
            error: cap.error || 'Please complete the human verification challenge.',
            captchaRequired: true,
            captchaProvider: cap.provider,
            failures: lock.failures,
          },
          403,
        );
      }
    }

    const bucketKeys = [`tb:apply:ip:${ip}`];
    if (candidateEmail && isValidEmail(candidateEmail)) {
      bucketKeys.push(`tb:apply:email:${candidateEmail}`);
    }
    const bucket = await consumeTokenBuckets(repo, bucketKeys);
    if (!bucket.allowed) {
      c.header('Retry-After', String(bucket.retryAfterSeconds));
      return c.json(
        {
          error: `Too many applications submitted. Please wait ${formatCooldownWait(bucket.retryAfterSeconds)} before trying again.`,
          locked: true,
          retryAfterSeconds: bucket.retryAfterSeconds,
          failures: lock.failures,
          captchaRequired: lock.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        429,
      );
    }

    const fullName = readStr(body.full_name, 120);
    const phone = readStr(body.phone, 30);
    const city = readStr(body.city, 40) || 'Islamabad';
    const roleTitle = readStr(body.role_title, 100);
    const motivation = readStr(body.motivation, 1500);
    const photoUrl = sanitizeUrl(body.photo_url);
    const photoClaimToken = typeof body.photo_claim_token === 'string' ? body.photo_claim_token : '';

    if (fullName.length < 2) return c.json({ error: 'Please enter your full name.' }, 400);
    if (phone.length < 6 || !/^[+\d\s()-]{6,24}$/.test(phone)) {
      return c.json({ error: 'Please enter a valid contact number.' }, 400);
    }
    if (!['Islamabad', 'Peshawar', 'Other'].includes(city)) {
      return c.json({ error: 'Please select a valid chapter.' }, 400);
    }
    if (roleTitle.length < 2) return c.json({ error: 'Please select a preferred role.' }, 400);
    if (motivation.length < 10) {
      return c.json(
        { error: 'Tell us briefly why you want to join (at least 10 characters).' },
        400,
      );
    }

    const currentUser = c.get('authUser');
    const normalizedPhone = normalizePhoneForMatch(phone);

    // Prevent attaching another user's private media asset (IDOR/BOLA protection)
    if (photoUrl) {
      if (!photoUrl.startsWith('/api/media/')) {
        return c.json({ error: 'Volunteer photo must be uploaded through the form.' }, 400);
      }
      const mediaId = photoUrl.slice('/api/media/'.length).split('?')[0];
      const existingMedia = await repo.getMediaAssetById(mediaId);
      if (!existingMedia) {
        return c.json({ error: 'Uploaded profile photo not found.' }, 400);
      }
      if (existingMedia.ownerUserId) {
        if (!currentUser || existingMedia.ownerUserId !== currentUser.id) {
          return c.json({ error: 'Access denied for the referenced profile photo.' }, 403);
        }
      } else {
        if (!verifyUploadClaimToken(photoClaimToken, existingMedia.id)) {
          return c.json(
            { error: 'Photo upload verification expired or missing. Please re-upload your photo.' },
            403,
          );
        }
      }
    }

    let newUserInput;
    let accessToken: string | undefined;
    let expiresAt: number | undefined;
    let targetUserId = currentUser?.id || '';
    let targetEmail = currentUser?.email || '';

    if (!currentUser) {
      const email = readStr(body.email, 160).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      if (!isValidEmail(email)) {
        return c.json({ error: 'Please enter a valid email address.' }, 400);
      }
      const pwErr = validatePasswordStrength(password);
      if (pwErr) {
        return c.json({ error: pwErr }, 400);
      }
      targetUserId = crypto.randomUUID();
      targetEmail = email;
      newUserInput = {
        id: targetUserId,
        email,
        passwordHash: await hashPassword(password),
        role: 'volunteer' as const,
        tokenValidAfter: 0,
        createdAt: new Date().toISOString(),
      };
    }

    const result = await repo.applyVolunteer({
      existingUserId: currentUser?.id,
      existingEmail: currentUser?.email,
      newUser: newUserInput,
      fullName,
      phone,
      normalizedPhone,
      city,
      roleTitle,
      motivation,
      photoUrl,
    });

    if (!result.ok) {
      const next = await repo.recordFailedLoginAttempt(lockKey);
      return c.json(
        {
          error: result.error,
          retryAfterSeconds: next.retryAfterSeconds,
          failures: next.failures,
          captchaRequired: next.captchaRequired,
          captchaProvider: getCaptchaProvider(),
        },
        result.status as 400 | 409,
      );
    }
    await repo.clearLoginLockout(lockKey);

    if (photoUrl.startsWith('/api/media/')) {
      const mediaId = photoUrl.slice('/api/media/'.length).split('?')[0];
      const existingMedia = await repo.getMediaAssetById(mediaId);
      if (existingMedia && (!existingMedia.ownerUserId || existingMedia.ownerUserId === targetUserId)) {
        await repo.registerMediaAsset({
          ...existingMedia,
          ownerUserId: targetUserId,
          entityType: 'volunteer',
          entityId: result.volunteer.id,
        });
      }
    }

    if (!currentUser) {
      const authUser: AuthUser = { id: targetUserId, email: targetEmail, role: 'volunteer' };
      const signed = signSessionToken(authUser);
      accessToken = signed.token;
      expiresAt = signed.expiresAt;
      setSessionCookie(c, accessToken);
    }

    const adminPanelUrl = resolveAdminPanelUrl({
      forwardedProto: c.req.header('x-forwarded-proto'),
      forwardedHost: c.req.header('x-forwarded-host'),
      host: c.req.header('host'),
    });

    let notificationStatus: 'sent' | 'failed' | 'duplicate' | 'skipped_unconfigured' = 'failed';
    try {
      const notifyRes = await notifyNewVolunteerApplication({
        repo,
        volunteer: result.volunteer,
        adminPanelUrl,
      });
      notificationStatus = notifyRes.status;
    } catch (err) {
      console.error(
        `[notifications] Unexpected error notifying for volunteer ${result.volunteer.volunteer_id}:`,
        err instanceof Error ? err.message : 'Unknown error',
      );
    }

    const siteOrigin = getOriginFromContext(c);
    const isServerless =
      process.env.NETLIFY === 'true' ||
      process.env.VERCEL === '1' ||
      Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
    const sheetsPromise = syncVolunteerToGoogleSheets({
      volunteer: result.volunteer,
      siteOrigin,
      timeoutMs: isServerless ? 4500 : 8000,
    }).catch(() => {});

    if (isServerless) {
      await sheetsPromise;
    } else {
      void sheetsPromise;
    }

    return c.json(
      {
        volunteer: result.volunteer,
        access_token: accessToken,
        user: {
          id: targetUserId,
          email: targetEmail,
          role: currentUser?.role || 'volunteer',
          expiresAt,
        },
        notification: {
          status: notificationStatus,
        },
      },
      201,
    );
  });

  // Volunteer portal routes
  app.get('/api/volunteers/me', async (c) => {
    const user = c.get('authUser');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);
    const repo = getRepository();
    const volunteer = await repo.getVolunteerByUserId(user.id);
    return c.json({ volunteer });
  });

  app.put('/api/volunteers/me', async (c) => {
    const user = c.get('authUser');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);
    const repo = getRepository();
    const existing = await repo.getVolunteerByUserId(user.id);
    if (!existing) return c.json({ error: 'Volunteer application not found.' }, 404);

    const body = await readJsonBody(c);
    const fullName = readStr(body.full_name, 120);
    const phone = readStr(body.phone, 30);
    const city = readStr(body.city, 40) || existing.city;
    const roleTitle = readStr(body.role_title, 100) || existing.role_title;
    const motivation =
      body.motivation !== undefined ? readStr(body.motivation, 1500) : existing.motivation;
    const photoUrl =
      body.photo_url !== undefined ? sanitizeUrl(body.photo_url) : existing.photo_url;

    if (fullName.length < 2) return c.json({ error: 'Please enter your full name.' }, 400);
    if (phone.length < 6 || !/^[+\d\s()-]{6,24}$/.test(phone)) {
      return c.json({ error: 'Please enter a valid contact number.' }, 400);
    }
    if (!['Islamabad', 'Peshawar', 'Other'].includes(city)) {
      return c.json({ error: 'Please select a valid chapter.' }, 400);
    }
    if (roleTitle.length < 2) return c.json({ error: 'Please enter a valid post or role.' }, 400);

    // Strict ownership verification whenever photo_url changes
    if (photoUrl !== existing.photo_url && photoUrl !== '') {
      if (!photoUrl.startsWith('/api/media/')) {
        return c.json({ error: 'Profile photos must be uploaded securely through the portal.' }, 400);
      }
      const mediaId = photoUrl.slice('/api/media/'.length).split('?')[0];
      const mediaAsset = await repo.getMediaAssetById(mediaId);
      if (!mediaAsset) {
        return c.json({ error: 'Uploaded profile photo could not be found.' }, 400);
      }
      if (mediaAsset.ownerUserId !== user.id) {
        await logSecurityEvent({
          actorEmail: user.email,
          action: 'Security alert: Blocked unauthorized media attachment attempt',
          target: `/api/media/${mediaId}`,
          throttleKey: `bola-media:${user.id}:${mediaId}`,
        });
        return c.json({ error: 'You are not authorized to use this profile photo.' }, 403);
      }
    }

    const updated = await repo.updateMyVolunteer(user.id, {
      full_name: fullName,
      phone,
      city,
      role_title: roleTitle,
      motivation,
      photo_url: photoUrl,
    });
    if (!updated) return c.json({ error: 'Volunteer application not found.' }, 404);

    if (existing.photo_url && existing.photo_url !== photoUrl) {
      await cleanupSupersededMedia(repo, existing.photo_url, photoUrl);
    }

    return c.json({ volunteer: updated });
  });

  // Strict Admin API guard middleware (logs unauthorized/forbidden access attempts)
  app.use('/api/admin/*', async (c, next) => {
    const user = c.get('authUser');
    if (!user) {
      await logSecurityEvent({
        actorEmail: getClientIp(c),
        action: 'Security alert: Unauthenticated admin API access attempt',
        target: c.req.path,
        throttleKey: `unauth-admin:${getClientIp(c)}:${c.req.path}`,
      });
      return c.json({ error: 'Authentication required.' }, 401);
    }
    if (user.role !== 'admin') {
      await logSecurityEvent({
        actorEmail: user.email,
        action: 'Security alert: Non-admin attempted access to admin route',
        target: c.req.path,
        throttleKey: `forbid-admin:${user.id}:${c.req.path}`,
      });
      return c.json({ error: 'Administrator access required.' }, 403);
    }
    await next();
  });

  app.get('/api/admin/data', async (c) => {
    const repo = getRepository();
    const data = await repo.getAdminDashboardData();
    return c.json({
      settings: data.settings,
      focusAreas: data.focusAreas,
      projects: data.projects,
      team: data.team,
      partners: data.partners,
      volunteers: data.volunteers,
      inquiries: data.inquiries,
      activityLogs: data.activityLogs,
    });
  });

  app.get('/api/admin/activity', async (c) => {
    const repo = getRepository();
    const activityLogs = await repo.getActivityLogs();
    return c.json({ activityLogs });
  });

  // Runtime security posture summary & MFA controls
  app.get('/api/admin/security-status', async (c) => {
    const repo = getRepository();
    const [mfaCfg, logs] = await Promise.all([
      repo.getAdminMfaConfig(),
      repo.getActivityLogs(),
    ]);
    const sessionSecretStatus = getSessionSecretStatus();
    const securityAlerts = logs
      .filter((l) => /security alert/i.test(l.action))
      .slice(0, 12);
    let mfaRecoveryCodesRemaining = 0;
    if (mfaCfg.enabled && mfaCfg.encryptedSecret) {
      try {
        const unpacked = unpackMfaSecretPayload(decryptServerSecret(mfaCfg.encryptedSecret));
        mfaRecoveryCodesRemaining = unpacked.recoveryHashes.length;
      } catch {
        mfaRecoveryCodesRemaining = 0;
      }
    }
    return c.json({
      sessionSecretConfiguredInEnv: sessionSecretStatus.configuredInEnv,
      sessionSecretStrong: sessionSecretStatus.strong,
      mfaEnabled: mfaCfg.enabled,
      hasPendingMfa: Boolean(mfaCfg.pendingEncryptedSecret),
      mfaRecoveryCodesRemaining,
      storageKind: repo.kind,
      securityAlerts,
    });
  });

  app.post('/api/admin/mfa/setup', async (c) => {
    const actor = c.get('authUser')!;
    const repo = getRepository();
    const secret = generateTotpSecretBase32();
    const otpAuthUri = buildOtpAuthUri(actor.email || 'admin@helpinghands.org.pk', secret);
    const qrDataUrl = await QRCode.toDataURL(otpAuthUri, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 220,
    });
    await repo.setPendingAdminMfaSecret(encryptServerSecret(packMfaSecretPayload(secret, [])));
    return c.json({
      secret,
      otpAuthUri,
      qrDataUrl,
    });
  });

  app.post('/api/admin/mfa/confirm', async (c) => {
    const actor = c.get('authUser')!;
    const repo = getRepository();
    const body = await readJsonBody(c);
    const code = typeof body.code === 'string' ? body.code : '';
    const mfaCfg = await repo.getAdminMfaConfig();
    if (!mfaCfg.pendingEncryptedSecret) {
      return c.json({ error: 'Start authenticator setup before confirming.' }, 400);
    }
    let secret = '';
    try {
      secret = unpackMfaSecretPayload(decryptServerSecret(mfaCfg.pendingEncryptedSecret)).secret;
    } catch {
      return c.json({ error: 'Pending MFA setup expired. Please restart setup.' }, 400);
    }
    const check = verifyTotpCode(secret, code, 0);
    if (!check.valid) {
      return c.json({ error: 'Invalid 6-digit verification code. Check your authenticator app time.' }, 400);
    }
    const { plainCodes, hashedCodes } = generateMfaRecoveryCodes(8);
    const activePayload = encryptServerSecret(packMfaSecretPayload(secret, hashedCodes));
    await repo.enableAdminMfa(activePayload, check.matchedStep, {
      actorEmail: actor.email,
      action: 'Enabled administrator Two-Factor Authentication (TOTP) with recovery codes',
      category: 'auth',
      target: actor.email,
    });
    return c.json({
      ok: true,
      mfaEnabled: true,
      recoveryCodes: plainCodes,
      recoveryCodesRemaining: plainCodes.length,
    });
  });

  app.post('/api/admin/mfa/recovery-codes', async (c) => {
    const actor = c.get('authUser')!;
    const repo = getRepository();
    const body = await readJsonBody(c);
    const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode : '';
    if (!(await verifyCurrentAdminCredential(actor, currentPasscode))) {
      return c.json(
        { error: 'Current administrator password/passcode is required to regenerate recovery codes.' },
        401,
      );
    }
    const mfaCfg = await repo.getAdminMfaConfig();
    if (!mfaCfg.enabled || !mfaCfg.encryptedSecret) {
      return c.json({ error: 'Enable Two-Factor Authentication before generating recovery codes.' }, 400);
    }
    let secret = '';
    try {
      secret = unpackMfaSecretPayload(decryptServerSecret(mfaCfg.encryptedSecret)).secret;
    } catch {
      return c.json({ error: 'Could not read active authenticator configuration.' }, 500);
    }
    const { plainCodes, hashedCodes } = generateMfaRecoveryCodes(8);
    const activePayload = encryptServerSecret(packMfaSecretPayload(secret, hashedCodes));
    await repo.enableAdminMfa(activePayload, mfaCfg.lastUsedStep, {
      actorEmail: actor.email,
      action: 'Regenerated administrator 2FA recovery codes',
      category: 'auth',
      target: actor.email,
    });
    return c.json({
      ok: true,
      recoveryCodes: plainCodes,
      recoveryCodesRemaining: plainCodes.length,
    });
  });

  app.post('/api/admin/mfa/disable', async (c) => {
    const actor = c.get('authUser')!;
    const repo = getRepository();
    const body = await readJsonBody(c);
    const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode : '';
    if (!(await verifyCurrentAdminCredential(actor, currentPasscode))) {
      return c.json({ error: 'Current administrator password/passcode is required to disable 2FA.' }, 401);
    }
    await repo.disableAdminMfa({
      actorEmail: actor.email,
      action: 'Disabled administrator Two-Factor Authentication',
      category: 'auth',
      target: actor.email,
    });
    return c.json({ ok: true, mfaEnabled: false });
  });

  app.put('/api/admin/settings', async (c) => {
    const body = await readJsonBody(c);
    const incoming = body.settings as Record<string, unknown> | undefined;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return c.json({ error: 'Settings payload is required.' }, 400);
    }
    const repo = getRepository();
    const current = await repo.getSettings();
    const previousLogo = current.logo_url;
    const previousHeroImage = current.hero_image_url;
    const next: SiteSettings = { ...current };

    const colorKeys: (keyof SiteSettings)[] = [
      'primary_color',
      'accent_color',
      'background_color',
      'surface_color',
      'text_color',
    ];
    for (const ck of colorKeys) {
      if (incoming[ck] !== undefined) {
        if (!isHexColor(incoming[ck])) {
          return c.json({ error: `Invalid color value for ${ck}.` }, 400);
        }
        (next[ck] as string) = String(incoming[ck]).trim();
      }
    }

    if (typeof incoming.ga_measurement_id === 'string') {
      const ga = incoming.ga_measurement_id.trim();
      next.ga_measurement_id = /^G-[A-Z0-9]{4,20}$/i.test(ga) ? ga : '';
    }

    const stringKeys: (keyof SiteSettings)[] = [
      'theme_preset',
      'stat_lives',
      'stat_programmes',
      'stat_volunteers',
      'stat_delivered',
      'contact_phone',
      'contact_person',
      'donation_bank',
      'donation_account_title',
      'donation_iban',
      'donation_account_number',
      'wallet_account_title',
      'wallet_easypaisa',
      'wallet_jazzcash',
      'hero_eyebrow',
      'hero_headline',
      'hero_subheadline',
      'hero_cta_primary',
      'hero_cta_secondary',
      'about_heading',
      'about_description',
      'work_heading',
      'work_description',
      'projects_heading',
      'projects_description',
      'team_heading',
      'team_description',
      'sponsors_heading',
      'sponsors_description',
      'contact_heading',
      'contact_description',
    ];
    for (const k of stringKeys) {
      if (typeof incoming[k] === 'string') {
        (next[k] as string) = readStr(incoming[k], 1500);
      }
    }
    if (
      incoming.heading_font === 'sans' ||
      incoming.heading_font === 'grotesk' ||
      incoming.heading_font === 'serif'
    ) {
      next.heading_font = incoming.heading_font;
    }
    if (typeof incoming.logo_url === 'string') {
      next.logo_url = incoming.logo_url.trim() === '' ? '' : sanitizeUrl(incoming.logo_url);
    }
    if (typeof incoming.hero_image_url === 'string') {
      next.hero_image_url =
        incoming.hero_image_url.trim() === ''
          ? '/images/hero.png'
          : sanitizeUrl(incoming.hero_image_url) || '/images/hero.png';
    }
    if (typeof incoming.donate_url === 'string') {
      next.donate_url = sanitizeUrl(incoming.donate_url);
    }
    const urlKeys: (keyof SiteSettings)[] = [
      'instagram_url',
      'tiktok_url',
      'facebook_url',
      'linkedin_url',
    ];
    for (const k of urlKeys) {
      if (typeof incoming[k] === 'string') {
        (next[k] as string) = sanitizeUrl(incoming[k]);
      }
    }
    const boolKeys: (keyof SiteSettings)[] = [
      'show_instagram',
      'show_tiktok',
      'show_facebook',
      'show_linkedin',
      'show_focus',
      'show_projects',
      'show_team',
      'show_sponsors',
      'show_contact',
    ];
    for (const k of boolKeys) {
      if (typeof incoming[k] === 'boolean') {
        (next[k] as boolean) = incoming[k] as boolean;
      }
    }

    const isThemeOnly =
      Object.keys(incoming).length <= 7 && incoming.primary_color !== undefined;
    const actor = c.get('authUser');

    const saved = await repo.updateSettings(next, {
      actorEmail: actor?.email || 'admin',
      action: isThemeOnly ? 'Updated website theme & colours' : 'Updated website content & settings',
      category: isThemeOnly ? 'theme' : 'content',
      target: isThemeOnly ? `Preset: ${next.theme_preset}` : 'Site settings',
    });

    if (previousLogo && previousLogo !== saved.logo_url) {
      await cleanupSupersededMedia(repo, previousLogo, saved.logo_url);
    }
    if (previousHeroImage && previousHeroImage !== saved.hero_image_url) {
      await cleanupSupersededMedia(repo, previousHeroImage, saved.hero_image_url);
    }

    return c.json({ settings: saved });
  });

  app.post('/api/admin/focus-areas', async (c) => {
    const b = await readJsonBody(c);
    const title = readStr(b.title, 160);
    if (!title) return c.json({ error: 'A pillar title is required.' }, 400);

    const repo = getRepository();
    const dash = await repo.getAdminDashboardData();
    const idParam = readStr(b.id, 80);
    const prev = idParam ? dash.focusAreas.find((x) => x.id === idParam) : undefined;
    const isUpdate = Boolean(prev);

    const item: FocusArea = {
      id: idParam || crypto.randomUUID(),
      title,
      description: readStr(b.description, 2000),
      icon: readStr(b.icon, 40) || 'heart',
      image_url: sanitizeUrl(b.image_url),
      status: readStr(b.status, 60) || 'Ongoing',
      display_order: Number.isFinite(Number(b.display_order)) ? Number(b.display_order) : 0,
      active: b.active !== false,
    };

    const actor = c.get('authUser');
    await repo.upsertFocusArea(item, {
      actorEmail: actor?.email || 'admin',
      action: isUpdate ? 'Updated focus area pillar' : 'Added focus area pillar',
      category: 'content',
      target: item.title,
    });
    if (prev?.image_url && prev.image_url !== item.image_url) {
      await cleanupSupersededMedia(repo, prev.image_url, item.image_url);
    }
    return c.json({ focusArea: item });
  });

  app.delete('/api/admin/focus-areas/:id', async (c) => {
    const repo = getRepository();
    const actor = c.get('authUser');
    const deleted = await repo.deleteFocusArea(String(c.req.param('id')), (existing) => ({
      actorEmail: actor?.email || 'admin',
      action: 'Deleted focus area pillar',
      category: 'content',
      target: existing.title,
    }));
    if (!deleted) return c.json({ error: 'Focus area not found.' }, 404);
    await cleanupSupersededMedia(repo, deleted.image_url);
    return c.json({ ok: true });
  });

  app.post('/api/admin/projects', async (c) => {
    const b = await readJsonBody(c);
    const title = readStr(b.title, 200);
    if (!title) return c.json({ error: 'Project title is required.' }, 400);

    const repo = getRepository();
    const dash = await repo.getAdminDashboardData();
    const idParam = readStr(b.id, 80);
    const prev = idParam ? dash.projects.find((x) => x.id === idParam) : undefined;
    const isUpdate = Boolean(prev);

    const fundedVal =
      b.funded === '' || b.funded === null || b.funded === undefined
        ? null
        : Math.max(0, Math.min(100, Number(b.funded)));

    // Normalize gallery_images while preserving full backward compatibility:
    // - If caller explicitly sends gallery_images array, validate/dedupe/cap and sync image_url.
    // - If caller omits gallery_images (older client), preserve existing extra gallery images when updating cover.
    let normalizedGallery: { image_url: string; gallery_images: string[] };
    if (b.gallery_images !== undefined) {
      if (!Array.isArray(b.gallery_images)) {
        return c.json({ error: 'Project gallery must be an array of image URLs.' }, 400);
      }
      if (b.gallery_images.length > MAX_PROJECT_GALLERY_IMAGES) {
        return c.json(
          { error: `A project can have at most ${MAX_PROJECT_GALLERY_IMAGES} gallery images.` },
          400,
        );
      }
      const coverCandidate = sanitizeUrl(b.image_url);
      normalizedGallery = normalizeProjectGallery(coverCandidate, b.gallery_images, {
        maxItems: MAX_PROJECT_GALLERY_IMAGES,
        promoteUnknownCover: b.gallery_images.length === 0,
      });
    } else {
      const coverCandidate = sanitizeUrl(b.image_url);
      const prevGallery = Array.isArray(prev?.gallery_images) ? prev.gallery_images : [];
      const retainedExtras = prevGallery.filter(
        (u) => u && u !== prev?.image_url && u !== coverCandidate,
      );
      normalizedGallery = coverCandidate
        ? normalizeProjectGallery(coverCandidate, [coverCandidate, ...retainedExtras], {
            maxItems: MAX_PROJECT_GALLERY_IMAGES,
            promoteUnknownCover: true,
          })
        : { image_url: '', gallery_images: [] };
    }

    const item: ProjectItem = {
      id: idParam || crypto.randomUUID(),
      title,
      category: readStr(b.category, 80) || 'Community Support',
      status: readStr(b.status, 60) || 'Ongoing',
      location: readStr(b.location, 120),
      period: readStr(b.period, 80),
      summary: readStr(b.summary, 600),
      description: readStr(b.description, 4000),
      image_url: normalizedGallery.image_url,
      gallery_images: normalizedGallery.gallery_images,
      funded: Number.isFinite(fundedVal as number) ? fundedVal : null,
      display_order: Number.isFinite(Number(b.display_order)) ? Number(b.display_order) : 0,
      active: b.active !== false,
    };

    const actor = c.get('authUser');
    await repo.upsertProject(item, {
      actorEmail: actor?.email || 'admin',
      action: isUpdate ? 'Updated project' : 'Added project',
      category: 'content',
      target: item.title,
    });

    if (prev) {
      const nextUrlSet = new Set([item.image_url, ...(item.gallery_images || [])].filter(Boolean));
      const prevUrls = new Set([prev.image_url, ...(prev.gallery_images || [])].filter(Boolean));
      for (const prevUrl of prevUrls) {
        if (!nextUrlSet.has(prevUrl)) {
          await cleanupSupersededMedia(repo, prevUrl);
        }
      }
    }
    return c.json({ project: item });
  });

  app.delete('/api/admin/projects/:id', async (c) => {
    const repo = getRepository();
    const actor = c.get('authUser');
    const deleted = await repo.deleteProject(String(c.req.param('id')), (existing) => ({
      actorEmail: actor?.email || 'admin',
      action: 'Deleted project',
      category: 'content',
      target: existing.title,
    }));
    if (!deleted) return c.json({ error: 'Project not found.' }, 404);
    const urlsToCheck = new Set(
      [deleted.image_url, ...(deleted.gallery_images || [])].filter(Boolean),
    );
    for (const url of urlsToCheck) {
      await cleanupSupersededMedia(repo, url);
    }
    return c.json({ ok: true });
  });

  app.post('/api/admin/team', async (c) => {
    const b = await readJsonBody(c);
    const name = readStr(b.name, 140);
    const role = readStr(b.role, 140);
    if (!name || !role) return c.json({ error: 'Name and role are required.' }, 400);

    const repo = getRepository();
    const dash = await repo.getAdminDashboardData();
    const idParam = readStr(b.id, 80);
    const prev = idParam ? dash.team.find((x) => x.id === idParam) : undefined;
    const isUpdate = Boolean(prev);

    const item: TeamMember = {
      id: idParam || crypto.randomUUID(),
      name,
      role,
      category: readStr(b.category, 80) || 'Core team',
      photo_url: sanitizeUrl(b.photo_url),
      bio: readStr(b.bio, 2000),
      email: b.email ? readStr(b.email, 160) || null : null,
      linkedin: b.linkedin ? sanitizeUrl(b.linkedin) || null : null,
      location: readStr(b.location, 120),
      display_order: Number.isFinite(Number(b.display_order)) ? Number(b.display_order) : 1,
      active: b.active !== false,
    };

    const actor = c.get('authUser');
    await repo.upsertTeamMember(item, {
      actorEmail: actor?.email || 'admin',
      action: isUpdate ? 'Updated team member' : 'Added team member',
      category: 'content',
      target: item.name,
    });
    if (prev?.photo_url && prev.photo_url !== item.photo_url) {
      await cleanupSupersededMedia(repo, prev.photo_url, item.photo_url);
    }
    return c.json({ member: item });
  });

  app.delete('/api/admin/team/:id', async (c) => {
    const repo = getRepository();
    const actor = c.get('authUser');
    const deleted = await repo.deleteTeamMember(String(c.req.param('id')), (existing) => ({
      actorEmail: actor?.email || 'admin',
      action: 'Deleted team member',
      category: 'content',
      target: existing.name,
    }));
    if (!deleted) return c.json({ error: 'Team member not found.' }, 404);
    await cleanupSupersededMedia(repo, deleted.photo_url);
    return c.json({ ok: true });
  });

  app.post('/api/admin/partners', async (c) => {
    const b = await readJsonBody(c);
    const name = readStr(b.name, 160);
    if (!name) return c.json({ error: 'Partner name is required.' }, 400);

    const repo = getRepository();
    const dash = await repo.getAdminDashboardData();
    const idParam = readStr(b.id, 80);
    const prev = idParam ? dash.partners.find((x) => x.id === idParam) : undefined;
    const isUpdate = Boolean(prev);

    const logoUrl = sanitizeUrl(b.logo_url);
    const websiteUrl = sanitizeUrl(b.website_url);
    const item: PartnerItem = {
      id: idParam || crypto.randomUUID(),
      name,
      logo_url: logoUrl || null,
      website_url: websiteUrl || null,
      display_order: Number.isFinite(Number(b.display_order)) ? Number(b.display_order) : 0,
      active: b.active !== false,
    };

    const actor = c.get('authUser');
    await repo.upsertPartner(item, {
      actorEmail: actor?.email || 'admin',
      action: isUpdate ? 'Updated partner' : 'Added partner',
      category: 'content',
      target: item.name,
    });
    if (prev?.logo_url && prev.logo_url !== item.logo_url) {
      await cleanupSupersededMedia(repo, prev.logo_url, item.logo_url);
    }
    return c.json({ partner: item });
  });

  app.delete('/api/admin/partners/:id', async (c) => {
    const repo = getRepository();
    const actor = c.get('authUser');
    const deleted = await repo.deletePartner(String(c.req.param('id')), (existing) => ({
      actorEmail: actor?.email || 'admin',
      action: 'Deleted partner',
      category: 'content',
      target: existing.name,
    }));
    if (!deleted) return c.json({ error: 'Partner not found.' }, 404);
    await cleanupSupersededMedia(repo, deleted.logo_url);
    return c.json({ ok: true });
  });

  app.patch('/api/admin/volunteers/:id', async (c) => {
    const body = await readJsonBody(c);
    const status = String(body.status || '') as VolunteerStatus;
    if (!['Pending', 'Approved', 'Rejected'].includes(status)) {
      return c.json({ error: 'Invalid status.' }, 400);
    }
    const repo = getRepository();
    const actor = c.get('authUser');
    const updated = await repo.updateVolunteerStatus(
      String(c.req.param('id')),
      status,
      (prevVol) => ({
        actorEmail: actor?.email || 'admin',
        action: `Changed volunteer status to ${status}`,
        category: 'volunteers',
        target: `${prevVol.full_name} (${prevVol.volunteer_id})`,
        details: `${prevVol.status} → ${status}`,
      }),
    );
    if (!updated) return c.json({ error: 'Volunteer not found.' }, 404);
    return c.json({ volunteer: updated });
  });

  app.patch('/api/admin/inquiries/:id', async (c) => {
    const body = await readJsonBody(c);
    const status = String(body.status || '') as InquiryStatus;
    if (!['Unread', 'Read', 'Replied', 'Archived'].includes(status)) {
      return c.json({ error: 'Invalid message status.' }, 400);
    }
    const repo = getRepository();
    const actor = c.get('authUser');
    const updated = await repo.updateInquiryStatus(
      String(c.req.param('id')),
      status,
      new Date().toISOString(),
      (inq) => ({
        actorEmail: actor?.email || 'admin',
        action: `Marked message as ${status}`,
        category: 'messages',
        target: `${inq.name} (${inq.subject})`,
      }),
    );
    if (!updated) return c.json({ error: 'Message not found.' }, 404);
    return c.json({ inquiry: updated });
  });

  app.delete('/api/admin/inquiries/:id', async (c) => {
    const repo = getRepository();
    const actor = c.get('authUser');
    const deleted = await repo.deleteInquiry(String(c.req.param('id')), (existing) => ({
      actorEmail: actor?.email || 'admin',
      action: 'Deleted contact message',
      category: 'messages',
      target: `${existing.name} (${existing.subject})`,
    }));
    if (!deleted) return c.json({ error: 'Message not found.' }, 404);
    return c.json({ ok: true });
  });

  // Backups & Media Manifest
  app.get('/api/admin/backup', async (c) => {
    const repo = getRepository();
    const actor = c.get('authUser')!;
    const includeCredentials = c.req.query('includeCredentials') === '1';
    if (includeCredentials) {
      return c.json(
        { error: 'Use POST /api/admin/backup with confirmPasscode for encrypted credential exports.' },
        400,
      );
    }
    try {
      const backup = await createBackupExport({
        repo,
        actorEmail: actor.email || 'admin',
        includeCredentials: false,
      });
      return c.json(backup);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Backup failed.' }, 400);
    }
  });

  app.post('/api/admin/backup', async (c) => {
    const repo = getRepository();
    const actor = c.get('authUser')!;
    const body = await readJsonBody(c);
    const includeCredentials = Boolean(body.includeCredentials);
    if (includeCredentials) {
      const confirmPasscode =
        typeof body.confirmPasscode === 'string' ? body.confirmPasscode : '';
      if (!(await verifyCurrentAdminCredential(actor, confirmPasscode))) {
        await logSecurityEvent({
          actorEmail: actor.email,
          action: 'Security alert: Credential backup export denied (re-auth failed)',
          target: 'Database backup',
          category: 'backup',
        });
        return c.json(
          { error: 'Enter your current administrator password/passcode to export credentials.' },
          401,
        );
      }
    }
    try {
      const backup = await createBackupExport({
        repo,
        actorEmail: actor.email || 'admin',
        includeCredentials,
        passphrase: typeof body.passphrase === 'string' ? body.passphrase : '',
      });
      return c.json(backup);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : 'Backup failed.' }, 400);
    }
  });

  app.get('/api/admin/backup/media-manifest', async (c) => {
    const repo = getRepository();
    const manifest = await buildMediaManifest(repo, getOriginFromContext(c));
    return c.json(manifest);
  });

  app.post('/api/admin/restore', async (c) => {
    const repo = getRepository();
    const actor = c.get('authUser')!;
    const lockKey = `admin-restore:${actor.id}`;
    const lock = await repo.getLoginLockoutStatus(lockKey);
    if (lock.locked) {
      c.header('Retry-After', String(lock.retryAfterSeconds));
      return c.json(
        { error: 'Too many failed restore verifications. Please try again later.' },
        429,
      );
    }

    const body = await readJsonBody(c, MAX_LARGE_BODY_BYTES);
    const confirmPasscode =
      typeof body.confirmPasscode === 'string' ? body.confirmPasscode : '';
    if (!(await verifyCurrentAdminCredential(actor, confirmPasscode))) {
      const nextLock = await repo.recordFailedLoginAttempt(lockKey);
      await logSecurityEvent({
        actorEmail: actor.email,
        action: 'Security alert: Database restore denied (re-authentication failed)',
        target: 'Database restore',
        category: 'backup',
      });
      if (nextLock.locked) c.header('Retry-After', String(nextLock.retryAfterSeconds));
      return c.json(
        {
          error:
            'Re-authentication required: enter your current administrator password/passcode to restore a backup.',
        },
        nextLock.locked ? 429 : 401,
      );
    }
    await repo.clearLoginLockout(lockKey);

    try {
      const result = await restoreBackupPayload({
        repo,
        body,
        actorEmail: actor.email || 'admin',
        passphrase: typeof body.passphrase === 'string' ? body.passphrase : '',
        mediaRemap:
          body.mediaRemap && typeof body.mediaRemap === 'object'
            ? (body.mediaRemap as Record<string, string>)
            : undefined,
      });
      return c.json(result);
    } catch (err) {
      const status = (err as { status?: number })?.status || 500;
      if (status === 400) {
        await logSecurityEvent({
          actorEmail: actor.email,
          action: 'Security alert: Rejected modified or invalid backup restore file',
          target: 'Database restore',
          details: err instanceof Error ? err.message : undefined,
          category: 'backup',
        });
      }
      return c.json(
        { error: status < 500 && err instanceof Error ? err.message : 'Restore failed.' },
        (status < 500 ? status : 500) as ContentfulStatusCode,
      );
    }
  });

  // Format helper kept exported for scripts/tests if needed
  void formatVolunteerId;

  return app;
}

export const apiApp = createApiApp();
