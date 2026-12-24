import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { getRequestListener } from '@hono/node-server';
import { apiApp, registerNodeVerifiedClientIp } from './server/app.ts';
import { assertProductionAuthConfig } from './server/auth.ts';
import { assertProductionStorageConfig, getRepository } from './server/repository.ts';

dotenv.config();

const PORT = 3000;

async function startServer() {
  // Fail safely before binding port if production auth, Neon DB, or ImageKit config is missing/invalid
  assertProductionAuthConfig();
  assertProductionStorageConfig();

  const repo = getRepository();
  await repo.init();

  const expressApp = express();
  expressApp.disable('x-powered-by');

  const trustProxyRaw = (process.env.TRUST_PROXY || '').trim();
  const trustProxyMode = trustProxyRaw.toLowerCase();
  const trustProxyEnabled =
    Boolean(trustProxyRaw) && !['0', 'false', 'off', 'none'].includes(trustProxyMode);

  if (!trustProxyEnabled) {
    expressApp.set('trust proxy', false);
  } else if (trustProxyMode === 'cloudflare' || trustProxyMode === 'netlify') {
    expressApp.set('trust proxy', 1);
  } else if (/^\d+$/.test(trustProxyRaw)) {
    expressApp.set('trust proxy', Math.min(10, Math.max(0, Number(trustProxyRaw))));
  } else if (['loopback', 'uniquelocal', 'linklocal'].includes(trustProxyMode)) {
    expressApp.set('trust proxy', trustProxyMode);
  } else {
    expressApp.set('trust proxy', false);
  }

  expressApp.use((req, _res, next) => {
    let verifiedIp = req.ip || req.socket.remoteAddress || '';
    if (trustProxyMode === 'cloudflare') {
      const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
      if (cfIp) verifiedIp = cfIp;
    } else if (trustProxyMode === 'netlify') {
      const nfIp = String(req.headers['x-nf-client-connection-ip'] || '').trim();
      if (nfIp) verifiedIp = nfIp;
    }
    if (verifiedIp) {
      registerNodeVerifiedClientIp(req, verifiedIp);
    }
    next();
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const extraFrameAncestors = (process.env.CSP_FRAME_ANCESTORS || '')
    .split(/\s+/)
    .filter((s) => /^https:\/\/[a-zA-Z0-9.*-]+(:\d+)?$/.test(s))
    .join(' ');
  const frameAncestors = `'self' https://aistudio.google.com https://*.googleusercontent.com${extraFrameAncestors ? ` ${extraFrameAncestors}` : ''}`;

  expressApp.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    const forwardedProto = trustProxyEnabled
      ? String(req.headers['x-forwarded-proto'] || '').toLowerCase()
      : '';
    const hostHeader = String(
      (trustProxyEnabled ? req.headers['x-forwarded-host'] || req.headers.host : req.headers.host) ||
        '',
    );
    if (
      (req.secure || forwardedProto === 'https') &&
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader)
    ) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    // Apply page CSP on document/HTML & static routes (Hono sets sandbox CSP on /uploads & /api/media)
    const p = req.path;
    if (!p.startsWith('/api/') && !p.startsWith('/uploads/')) {
      const scriptSrc = isProduction
        ? "'self' https://challenges.cloudflare.com https://www.google.com https://www.gstatic.com"
        : "'self' 'unsafe-inline' https://challenges.cloudflare.com https://www.google.com https://www.gstatic.com";
      const connectSrc = isProduction
        ? "'self' https://upload.imagekit.io https://challenges.cloudflare.com https://www.google.com"
        : "'self' https://upload.imagekit.io https://challenges.cloudflare.com https://www.google.com ws: wss:";
      const csp = [
        "default-src 'self'",
        `script-src ${scriptSrc}`,
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob: https://ik.imagekit.io https:",
        `connect-src ${connectSrc}`,
        "frame-src 'self' https://challenges.cloudflare.com https://www.google.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        `frame-ancestors ${frameAncestors}`,
      ].join('; ');
      res.setHeader('Content-Security-Policy', csp);
    }
    next();
  });

  // Serve bundled static images cleanly on port 3000 with immutable caching for versioned assets
  expressApp.use(
    '/images',
    (req, res, next) => {
      if (typeof req.query.v === 'string' && req.query.v.length > 0) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
      }
      next();
    },
    express.static(path.resolve(process.cwd(), 'public', 'images'), {
      etag: true,
      lastModified: true,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.avif')) {
          res.setHeader('Content-Type', 'image/avif');
        } else if (filePath.endsWith('.webp')) {
          res.setHeader('Content-Type', 'image/webp');
        }
      },
    }),
  );

  // Forward API, uploads, robots.txt, and sitemap.xml cleanly to the Hono app without path stripping
  const honoListener = getRequestListener(apiApp.fetch);
  expressApp.use((req, res, next) => {
    const p = req.path;
    if (
      p === '/api' ||
      p.startsWith('/api/') ||
      p.startsWith('/uploads/') ||
      p === '/robots.txt' ||
      p === '/sitemap.xml'
    ) {
      return void honoListener(req, res);
    }
    next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const viteSpecifier = 'vite';
    const { createServer: createViteServer } = (await import(
      /* @vite-ignore */ viteSpecifier
    )) as typeof import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    expressApp.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    expressApp.use(express.static(distDir, { maxAge: '1d' }));
    expressApp.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  expressApp.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Helping Hands Foundation server running on http://localhost:${PORT} (storage: ${repo.kind})`,
    );
  });
}

startServer().catch((err) => {
  console.error(err instanceof Error ? err.message : 'Server failed to start.');
  process.exit(1);
});
