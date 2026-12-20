const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

let memoryAccessToken: string | null = null;
let onSessionExpiredHandler: (() => void) | null = null;
const memoryClaimTokens = new Map<string, string>();

export function setAccessToken(token: string | null) {
  memoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function getUploadClaimToken(url: string): string | undefined {
  return url ? memoryClaimTokens.get(url) : undefined;
}

export function setOnSessionExpired(handler: (() => void) | null) {
  onSessionExpiredHandler = handler;
}

export function resolveApiUrl(url: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/')) return `${API_BASE_URL}${url}`;
  return url;
}

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('/api/') || url.startsWith('/uploads/')) {
    return resolveApiUrl(url);
  }
  return url;
}

export async function fetchAuthorizedMediaUrl(photoUrl: string): Promise<string | null> {
  if (!photoUrl || !photoUrl.startsWith('/api/media/') || !memoryAccessToken) {
    return null;
  }
  try {
    const sep = photoUrl.includes('?') ? '&' : '?';
    const res = await apiFetch<{ url?: string }>(`${photoUrl}${sep}format=url`);
    return res?.url || null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  captchaRequired?: boolean;
  captchaProvider?: 'turnstile' | 'recaptcha' | 'builtin';
  locked?: boolean;
  failures?: number;

  constructor(
    message: string,
    status: number,
    meta?: {
      retryAfterSeconds?: number;
      captchaRequired?: boolean;
      captchaProvider?: 'turnstile' | 'recaptcha' | 'builtin';
      locked?: boolean;
      failures?: number;
    },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSeconds = meta?.retryAfterSeconds;
    this.captchaRequired = meta?.captchaRequired;
    this.captchaProvider = meta?.captchaProvider;
    this.locked = meta?.locked;
    this.failures = meta?.failures;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }

  const res = await fetch(resolveApiUrl(url), {
    cache: options.cache ?? 'no-store',
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (
    res.status === 401 &&
    !url.startsWith('/api/auth/login') &&
    !url.startsWith('/api/auth/admin-login') &&
    !url.startsWith('/api/auth/admin-mfa-verify') &&
    !url.startsWith('/api/auth/volunteer-otp/') &&
    !url.startsWith('/api/auth/admin-change-password') &&
    !url.startsWith('/api/auth/change-password') &&
    !url.startsWith('/api/admin/restore') &&
    !url.startsWith('/api/admin/backup') &&
    !url.startsWith('/api/admin/mfa/')
  ) {
    memoryAccessToken = null;
    onSessionExpiredHandler?.();
  }

  if (!res.ok) {
    const errObj = data as {
      error?: string;
      message?: string;
      retryAfterSeconds?: number;
      captchaRequired?: boolean;
      captchaProvider?: 'turnstile' | 'recaptcha' | 'builtin';
      locked?: boolean;
      failures?: number;
    } | null;
    throw new ApiError(
      errObj?.error || errObj?.message || `Request failed (${res.status})`,
      res.status,
      {
        retryAfterSeconds:
          typeof errObj?.retryAfterSeconds === 'number' ? errObj.retryAfterSeconds : undefined,
        captchaRequired: Boolean(errObj?.captchaRequired),
        captchaProvider: errObj?.captchaProvider,
        locked: Boolean(errObj?.locked),
        failures: typeof errObj?.failures === 'number' ? errObj.failures : undefined,
      },
    );
  }
  return data as T;
}

interface UploadAuthResponse {
  mode: 'imagekit' | 'local';
  uploadUrl: string;
  publicKey?: string;
  urlEndpoint?: string;
  token?: string;
  expire?: number;
  signature?: string;
  folder?: string;
  fileName?: string;
  isPrivateFile?: boolean;
}

async function computeFileSha256(file: File): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return '';
  try {
    const buf = await file.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

export interface OptimizeUploadOptions {
  maxDimension?: number;
  quality?: number;
}

async function optimizeImageBeforeUpload(
  file: File,
  options: OptimizeUploadOptions = {},
): Promise<File> {
  const compressible =
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    file.type === 'image/png' ||
    file.type === 'image/webp';
  if (!compressible || typeof document === 'undefined' || typeof Image === 'undefined') {
    return file;
  }
  const maxDim = options.maxDimension ?? 1600;
  const quality = options.quality ?? 0.85;

  return new Promise<File>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width <= 0 || height <= 0) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        const needsResize = width > maxDim || height > maxDim;
        // Skip re-encoding already small, already-WebP images within dimension limits
        if (!needsResize && file.type === 'image/webp' && file.size <= 160 * 1024) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        // Skip tiny icons/photos under 60 KB if within dimension bounds
        if (!needsResize && file.size <= 60 * 1024) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        if (needsResize) {
          const scale = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputType = 'image/webp';
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || (!needsResize && blob.size >= file.size)) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
            resolve(new File([blob], `${baseName}.webp`, { type: outputType }));
          },
          outputType,
          quality,
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export async function uploadImageFile(
  rawFile: File,
  visibility: 'public' | 'private_volunteer' = 'public',
  options?: OptimizeUploadOptions,
): Promise<string> {
  const allowedImageTypes = new Set([
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/gif',
    'image/webp',
  ]);
  const rawType = (rawFile.type || '').toLowerCase();
  if (!allowedImageTypes.has(rawType)) {
    throw new Error('Only PNG, JPEG, GIF, and WebP images are supported.');
  }
  const file = await optimizeImageBeforeUpload(rawFile, options);
  const maxBytes = 4 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error('Image must be smaller than 4 MB.');
  }

  const auth = await apiFetch<UploadAuthResponse>('/api/upload/auth', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      size: file.size,
      visibility,
    }),
  });

  if (auth.mode === 'imagekit' && auth.publicKey && auth.signature && auth.token && auth.expire) {
    const sha256 = await computeFileSha256(file);
    const ikForm = new FormData();
    ikForm.append('file', file, file.name);
    ikForm.append('fileName', auth.fileName || file.name);
    ikForm.append('publicKey', auth.publicKey);
    ikForm.append('token', auth.token);
    ikForm.append('expire', String(auth.expire));
    ikForm.append('signature', auth.signature);
    ikForm.append('folder', auth.folder || '/hhf/public');
    ikForm.append('isPrivateFile', auth.isPrivateFile ? 'true' : 'false');
    ikForm.append('useUniqueFileName', 'false');

    const ikRes = await fetch(auth.uploadUrl, {
      method: 'POST',
      body: ikForm,
    });
    const ikData = (await ikRes.json().catch(() => null)) as {
      fileId?: string;
      message?: string;
    } | null;
    if (!ikRes.ok || !ikData?.fileId) {
      throw new Error(ikData?.message || 'Direct media upload failed. Please try again.');
    }

    const confirmed = await apiFetch<{ url: string; claimToken?: string }>('/api/upload/confirm', {
      method: 'POST',
      body: JSON.stringify({
        fileId: ikData.fileId,
        visibility,
        originalName: file.name,
        mimeType: file.type || 'image/jpeg',
        sha256,
      }),
    });
    if (confirmed.claimToken) {
      memoryClaimTokens.set(confirmed.url, confirmed.claimToken);
    }
    return confirmed.url;
  }

  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('visibility', visibility);
  const result = await apiFetch<{ url: string; claimToken?: string }>('/api/upload', {
    method: 'POST',
    body: formData,
  });
  if (result.claimToken) {
    memoryClaimTokens.set(result.url, result.claimToken);
  }
  return result.url;
}
