import { execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { DataRepository } from './repository.ts';
import { UPLOADS_DIR } from './repository.ts';
import type { MediaAssetRecord, MediaVisibility } from './types.ts';

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_PDF_BYTES = MAX_IMAGE_BYTES;
export const MIN_IMAGE_DIMENSION = 16;
export const MAX_IMAGE_DIMENSION = 4096;
export const MAX_IMAGE_PIXELS = 16_777_216;

const IMAGEMAGICK_RESOURCE_ARGS = [
  '-limit',
  'memory',
  '64MiB',
  '-limit',
  'map',
  '128MiB',
  '-limit',
  'disk',
  '128MiB',
  '-limit',
  'time',
  '5',
];

export interface ImageKitConfig {
  publicKey: string;
  privateKey: string;
  urlEndpoint: string;
}

export function getImageKitConfig(): ImageKitConfig | null {
  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY?.trim() || '';
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY?.trim() || '';
  const urlEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT?.trim() || '').replace(/\/+$/, '');
  if (!publicKey || !privateKey || !urlEndpoint) {
    return null;
  }
  return { publicKey, privateKey, urlEndpoint };
}

export function isImageKitConfigured(): boolean {
  return Boolean(getImageKitConfig());
}

export function validateImageKitConfig(): {
  configured: boolean;
  valid: boolean;
  issues: string[];
  urlEndpointHost?: string;
} {
  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY?.trim() || '';
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY?.trim() || '';
  const urlEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT?.trim() || '').replace(/\/+$/, '');
  const configured = Boolean(publicKey || privateKey || urlEndpoint);
  const issues: string[] = [];

  if (!publicKey) issues.push('IMAGEKIT_PUBLIC_KEY is missing.');
  else if (/^(your_|changeme|placeholder|test)/i.test(publicKey)) {
    issues.push('IMAGEKIT_PUBLIC_KEY appears to be a placeholder value.');
  }

  if (!privateKey) issues.push('IMAGEKIT_PRIVATE_KEY is missing.');
  else if (/^(your_|changeme|placeholder|test)/i.test(privateKey)) {
    issues.push('IMAGEKIT_PRIVATE_KEY appears to be a placeholder value.');
  }

  let urlEndpointHost: string | undefined;
  if (!urlEndpoint) {
    issues.push('IMAGEKIT_URL_ENDPOINT is missing.');
  } else {
    try {
      const parsed = new URL(urlEndpoint);
      if (parsed.protocol !== 'https:') {
        issues.push('IMAGEKIT_URL_ENDPOINT must use HTTPS.');
      }
      urlEndpointHost = parsed.host;
    } catch {
      issues.push('IMAGEKIT_URL_ENDPOINT is not a valid URL.');
    }
  }

  return {
    configured,
    valid: Boolean(publicKey && privateKey && urlEndpoint) && issues.length === 0,
    issues,
    ...(urlEndpointHost ? { urlEndpointHost } : {}),
  };
}

export function assertProductionMediaConfig(): void {
  const isProd = process.env.NODE_ENV === 'production' || process.env.CONTEXT === 'production';
  if (!isProd) return;
  const check = validateImageKitConfig();
  if (!check.valid) {
    throw new Error(
      `FATAL MEDIA CONFIGURATION ERROR: ${check.issues.join(' ')} Production requires valid ImageKit credentials.`,
    );
  }
}

export function validateUploadBytes(
  buf: Buffer,
  mime: string,
): { ext: string; normalizedMime: string; imCoder: 'png' | 'jpeg' | 'gif' | 'webp'; kind: 'image' } | null {
  const lower = mime.toLowerCase().trim();
  if (!buf || buf.length < 12) return null;

  // Reject SVG, HTML, scripts, PDFs, or active markup explicitly regardless of filename
  if (
    lower.includes('svg') ||
    lower.includes('html') ||
    lower.includes('xml') ||
    lower.includes('pdf') ||
    lower.includes('javascript')
  ) {
    return null;
  }

  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    lower === 'image/png' &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', normalizedMime: 'image/png', imCoder: 'png', kind: 'image' };
  }

  // JPEG magic bytes: FF D8 FF
  if (
    (lower === 'image/jpeg' || lower === 'image/jpg') &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  ) {
    return { ext: 'jpg', normalizedMime: 'image/jpeg', imCoder: 'jpeg', kind: 'image' };
  }

  // GIF magic bytes: GIF87a / GIF89a
  if (lower === 'image/gif') {
    const header = buf.subarray(0, 6).toString('ascii');
    if (header === 'GIF87a' || header === 'GIF89a') {
      return { ext: 'gif', normalizedMime: 'image/gif', imCoder: 'gif', kind: 'image' };
    }
    return null;
  }

  // WEBP magic bytes: RIFF....WEBP
  if (
    lower === 'image/webp' &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', normalizedMime: 'image/webp', imCoder: 'webp', kind: 'image' };
  }

  return null;
}

export function sanitizeAndReencodeUploadImage(
  buf: Buffer,
  validated: { ext: string; normalizedMime: string; imCoder: 'png' | 'jpeg' | 'gif' | 'webp' },
): { buf: Buffer; ext: string; mimeType: string; width: number; height: number } {
  const token = crypto.randomUUID();
  const tmpIn = path.join(os.tmpdir(), `hhf-up-in-${token}.${validated.ext}`);
  // Re-encode JPEG/WEBP/PNG to clean stripped files; convert GIF to clean static PNG or sanitized JPEG? Preserve GIF coder cleanly if GIF, else exact validated coder.
  const outExt = validated.ext;
  const outCoder = validated.imCoder;
  const tmpOut = path.join(os.tmpdir(), `hhf-up-out-${token}.${outExt}`);

  try {
    fs.writeFileSync(tmpIn, buf);

    const dimOut = execFileSync(
      'identify',
      [...IMAGEMAGICK_RESOURCE_ARGS, '-format', '%w|%h', `${validated.imCoder}:${tmpIn}[0]`],
      { encoding: 'utf8', timeout: 4000 },
    ).trim();

    const [wStr, hStr] = dimOut.split('|');
    const width = parseInt(wStr, 10);
    const height = parseInt(hStr, 10);
    if (
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width < MIN_IMAGE_DIMENSION ||
      height < MIN_IMAGE_DIMENSION ||
      width > MAX_IMAGE_DIMENSION ||
      height > MAX_IMAGE_DIMENSION ||
      width * height > MAX_IMAGE_PIXELS
    ) {
      throw new Error(
        `Image dimensions must be between ${MIN_IMAGE_DIMENSION}x${MIN_IMAGE_DIMENSION} and ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} pixels.`,
      );
    }

    const qualityArgs =
      outCoder === 'jpeg'
        ? ['-quality', '88']
        : outCoder === 'webp'
          ? ['-quality', '88', '-define', 'webp:method=5']
          : [];

    execFileSync(
      'convert',
      [
        ...IMAGEMAGICK_RESOURCE_ARGS,
        `${validated.imCoder}:${tmpIn}[0]`,
        '-auto-orient',
        '-strip',
        '-resize',
        '1800x1800>',
        ...qualityArgs,
        `${outCoder}:${tmpOut}`,
      ],
      { timeout: 6000 },
    );

    if (!fs.existsSync(tmpOut)) {
      throw new Error('Image validation failed during sanitization.');
    }
    const cleanBuf = fs.readFileSync(tmpOut);
    if (cleanBuf.length === 0 || cleanBuf.length > MAX_IMAGE_BYTES) {
      throw new Error('Sanitized image exceeded allowed file size.');
    }

    return {
      buf: cleanBuf,
      ext: outExt,
      mimeType: validated.normalizedMime,
      width,
      height,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('dimensions must be between')) {
      throw err;
    }
    throw new Error('Corrupted, spoofed, or unsupported image file.');
  } finally {
    if (fs.existsSync(tmpIn)) {
      try {
        fs.unlinkSync(tmpIn);
      } catch {
        // ignore
      }
    }
    if (fs.existsSync(tmpOut)) {
      try {
        fs.unlinkSync(tmpOut);
      } catch {
        // ignore
      }
    }
  }
}

export function sanitizeOriginalFileName(name: string): string {
  const cleaned = String(name || 'upload')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || 'upload';
}

export function createDirectUploadAuth(params: {
  folder: string;
  fileName: string;
  isPrivateFile: boolean;
}): {
  publicKey: string;
  urlEndpoint: string;
  uploadUrl: string;
  token: string;
  expire: number;
  signature: string;
  folder: string;
  fileName: string;
  isPrivateFile: boolean;
} {
  const cfg = getImageKitConfig();
  if (!cfg) {
    throw new Error('ImageKit is not configured.');
  }
  const token = crypto.randomUUID();
  const expire = Math.floor(Date.now() / 1000) + 120; // 120-second single-use TTL
  const signature = crypto
    .createHmac('sha1', cfg.privateKey)
    .update(`${token}${expire}`)
    .digest('hex');

  return {
    publicKey: cfg.publicKey,
    urlEndpoint: cfg.urlEndpoint,
    uploadUrl: 'https://upload.imagekit.io/api/v1/files/upload',
    token,
    expire,
    signature,
    folder: params.folder,
    fileName: params.fileName,
    isPrivateFile: params.isPrivateFile,
  };
}

export async function uploadBufferToImageKit(params: {
  buf: Buffer;
  mimeType: string;
  fileName: string;
  folder: string;
  isPrivateFile: boolean;
}): Promise<ImageKitFileDetails> {
  const cfg = getImageKitConfig();
  if (!cfg) {
    throw new Error('ImageKit is not configured.');
  }
  const auth = createDirectUploadAuth({
    folder: params.folder,
    fileName: params.fileName,
    isPrivateFile: params.isPrivateFile,
  });

  const form = new FormData();
  const bytes = new Uint8Array(params.buf);
  form.append('file', new Blob([bytes], { type: params.mimeType }), params.fileName);
  form.append('fileName', params.fileName);
  form.append('folder', auth.folder);
  form.append('useUniqueFileName', 'true');
  form.append('isPrivateFile', params.isPrivateFile ? 'true' : 'false');
  form.append('publicKey', auth.publicKey);
  form.append('token', auth.token);
  form.append('expire', String(auth.expire));
  form.append('signature', auth.signature);

  const res = await fetch(auth.uploadUrl, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`ImageKit upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = (await res.json()) as ImageKitFileDetails;
  if (!data?.fileId || !data?.url) {
    throw new Error('ImageKit upload response missing fileId or url.');
  }
  return data;
}

export interface ImageKitFileDetails {
  fileId: string;
  name: string;
  filePath: string;
  url: string;
  size: number;
  fileType?: string;
  mime?: string;
  isPrivateFile?: boolean;
}

export async function fetchImageKitFileDetails(fileId: string): Promise<ImageKitFileDetails | null> {
  const cfg = getImageKitConfig();
  if (!cfg) return null;
  const basic = Buffer.from(`${cfg.privateKey}:`, 'utf8').toString('base64');
  const res = await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}/details`, {
    method: 'GET',
    headers: {
      Authorization: `Basic ${basic}`,
      Accept: 'application/json',
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new Error(`ImageKit verification failed (${res.status}): ${msg.slice(0, 200)}`);
  }
  return (await res.json()) as ImageKitFileDetails;
}

export async function deleteImageKitFile(fileId: string): Promise<boolean> {
  const cfg = getImageKitConfig();
  if (!cfg || !fileId) return false;
  const basic = Buffer.from(`${cfg.privateKey}:`, 'utf8').toString('base64');
  const res = await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Basic ${basic}`,
    },
  });
  if (res.status === 404) return true;
  return res.ok;
}

export function signImageKitUrl(rawUrl: string, expireSeconds = 300): string {
  const cfg = getImageKitConfig();
  if (!cfg) return rawUrl;
  const endpointPrefix = `${cfg.urlEndpoint}/`;
  let cleanedUrl = rawUrl;
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete('ik-t');
    parsed.searchParams.delete('ik-s');
    cleanedUrl = parsed.toString();
  } catch {
    cleanedUrl = rawUrl;
  }
  const relativePath = cleanedUrl.startsWith(endpointPrefix)
    ? cleanedUrl.slice(endpointPrefix.length)
    : cleanedUrl.replace(/^https?:\/\/[^/]+\//, '');
  const expire = Math.floor(Date.now() / 1000) + expireSeconds;
  const sig = crypto
    .createHmac('sha1', cfg.privateKey)
    .update(`${relativePath}${expire}`)
    .digest('hex');
  const sep = cleanedUrl.includes('?') ? '&' : '?';
  return `${cleanedUrl}${sep}ik-t=${expire}&ik-s=${sig}`;
}

export function buildOptimizedPublicImageKitUrl(rawUrl: string, mimeType: string): string {
  if (!rawUrl || mimeType === 'application/pdf' || mimeType === 'image/svg+xml') {
    return rawUrl;
  }
  if (rawUrl.includes('?tr=') || rawUrl.includes('&tr=')) {
    return rawUrl;
  }
  const sep = rawUrl.includes('?') ? '&' : '?';
  return `${rawUrl}${sep}tr=f-auto,q-auto`;
}

function generatePublicRasterVariants(
  srcPath: string,
  id: string,
  mimeType: string,
): MediaAssetRecord['variants'] | undefined {
  if (mimeType !== 'image/png' && mimeType !== 'image/jpeg' && mimeType !== 'image/webp') {
    return undefined;
  }
  try {
    const dimOut = execFileSync(
      'identify',
      [...IMAGEMAGICK_RESOURCE_ARGS, '-format', '%w|%h', `${srcPath}[0]`],
      {
        encoding: 'utf8',
        timeout: 4000,
      },
    ).trim();
    const [wStr, hStr] = dimOut.split('|');
    const width = parseInt(wStr, 10);
    const height = parseInt(hStr, 10);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return undefined;
    }

    const variants: NonNullable<MediaAssetRecord['variants']> = { width, height };

    if (width > 320) {
      const smFilename = `${id}-400.webp`;
      const smDest = path.resolve(UPLOADS_DIR, smFilename);
      execFileSync(
        'convert',
        [
          ...IMAGEMAGICK_RESOURCE_ARGS,
          `${srcPath}[0]`,
          '-strip',
          '-resize',
          '400x>',
          '-quality',
          '82',
          '-define',
          'webp:method=6',
          smDest,
        ],
        { timeout: 6000 },
      );
      if (fs.existsSync(smDest) && fs.statSync(smDest).size > 0) {
        variants.sm = `/uploads/${smFilename}`;
      }
    }

    if (width > 560) {
      const mdFilename = `${id}-800.webp`;
      const mdDest = path.resolve(UPLOADS_DIR, mdFilename);
      execFileSync(
        'convert',
        [
          ...IMAGEMAGICK_RESOURCE_ARGS,
          `${srcPath}[0]`,
          '-strip',
          '-resize',
          '800x>',
          '-quality',
          '84',
          '-define',
          'webp:method=6',
          mdDest,
        ],
        { timeout: 6000 },
      );
      if (fs.existsSync(mdDest) && fs.statSync(mdDest).size > 0) {
        variants.md = `/uploads/${mdFilename}`;
      }
    }

    return variants;
  } catch {
    return undefined;
  }
}

export function storeLocalUpload(params: {
  buf: Buffer;
  ext: string;
  mimeType: string;
  originalName: string;
  visibility: MediaVisibility;
  ownerUserId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
}): MediaAssetRecord {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const id = crypto.randomUUID();
  const filename = `${id}.${params.ext}`;
  const dest = path.resolve(UPLOADS_DIR, filename);
  if (!dest.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(dest, params.buf);
  const sha256 = crypto.createHash('sha256').update(params.buf).digest('hex');

  const url =
    params.visibility === 'private_volunteer' ? `/api/media/${id}` : `/uploads/${filename}`;

  const variants =
    params.visibility === 'public'
      ? generatePublicRasterVariants(dest, id, params.mimeType)
      : undefined;

  return {
    id,
    fileId: filename,
    provider: 'local',
    url,
    providerPath: `/uploads/${filename}`,
    originalName: sanitizeOriginalFileName(params.originalName),
    mimeType: params.mimeType,
    byteSize: params.buf.length,
    sha256,
    visibility: params.visibility,
    ownerUserId: params.ownerUserId ?? null,
    entityType: params.entityType ?? null,
    entityId: params.entityId ?? null,
    ...(variants ? { variants } : {}),
    createdAt: new Date().toISOString(),
  };
}

export async function isUrlStillReferenced(
  repo: DataRepository,
  targetUrl: string,
): Promise<boolean> {
  if (!targetUrl) return false;
  const state = await repo.exportFullState();
  if (state.settings.logo_url === targetUrl) return true;
  if (state.settings.hero_image_url === targetUrl) return true;
  if (state.focusAreas.some((f) => f.image_url === targetUrl)) return true;
  if (
    state.projects.some(
      (p) =>
        p.image_url === targetUrl ||
        (Array.isArray(p.gallery_images) && p.gallery_images.includes(targetUrl)),
    )
  ) {
    return true;
  }
  if (state.team.some((t) => t.photo_url === targetUrl)) return true;
  if (state.partners.some((p) => p.logo_url === targetUrl)) return true;
  if (state.volunteers.some((v) => v.photo_url === targetUrl)) return true;
  return false;
}

function unlinkUploadSibling(urlOrFile: string | undefined) {
  if (!urlOrFile) return;
  const cleanName = urlOrFile.startsWith('/uploads/')
    ? urlOrFile.slice('/uploads/'.length).split('?')[0]
    : urlOrFile;
  if (!/^[a-zA-Z0-9._-]+$/.test(cleanName)) return;
  const target = path.resolve(UPLOADS_DIR, cleanName);
  if (target.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

export async function cleanupSupersededMedia(
  repo: DataRepository,
  previousUrl: string | null | undefined,
  nextUrl?: string | null,
): Promise<void> {
  const prev = (previousUrl || '').trim();
  const next = (nextUrl || '').trim();
  if (!prev || prev === next) return;
  if (prev.startsWith('/images/')) return; // Bundled static site PNGs are never deleted

  try {
    const referenced = await isUrlStillReferenced(repo, prev);
    if (referenced) return;

    let asset = await repo.findMediaAssetByUrlOrFileId(prev);
    if (!asset && prev.startsWith('/api/media/')) {
      const idPart = prev.slice('/api/media/'.length).split('?')[0];
      asset = await repo.getMediaAssetById(idPart);
    }
    if (!asset && prev.startsWith('/uploads/')) {
      const filePart = prev.slice('/uploads/'.length).split('?')[0];
      asset = await repo.findMediaAssetByUrlOrFileId(filePart);
      if (!asset) {
        unlinkUploadSibling(filePart);
      }
    }

    if (!asset) return;

    if (asset.provider === 'imagekit') {
      await deleteImageKitFile(asset.fileId).catch(() => {});
    } else if (asset.provider === 'local') {
      unlinkUploadSibling(asset.fileId);
      unlinkUploadSibling(asset.variants?.sm);
      unlinkUploadSibling(asset.variants?.md);
    }
    await repo.deleteMediaAssetRecord(asset.id);
  } catch {
    // Best-effort post-commit media cleanup must never break primary record updates
  }
}

export async function purgeStaleOrphanMedia(
  repo: DataRepository,
  maxAgeMs = 24 * 60 * 60 * 1000,
): Promise<number> {
  let cleaned = 0;
  try {
    const now = Date.now();
    const assets = await repo.listMediaAssets();
    for (const asset of assets) {
      if (asset.visibility !== 'private_volunteer' || asset.ownerUserId) continue;
      const age = now - new Date(asset.createdAt).getTime();
      if (!Number.isFinite(age) || age < maxAgeMs) continue;
      const linked = await repo.getVolunteerByPhotoUrl(`/api/media/${asset.id}`);
      if (linked) continue;
      if (asset.provider === 'imagekit') {
        await deleteImageKitFile(asset.fileId).catch(() => {});
      } else if (asset.provider === 'local') {
        unlinkUploadSibling(asset.fileId);
      }
      await repo.deleteMediaAssetRecord(asset.id);
      cleaned += 1;
    }
  } catch {
    // best-effort cleanup
  }
  return cleaned;
}
