import crypto from 'crypto';
import { getSessionSecret } from './auth.ts';
import { getRepository } from './repository.ts';

export type CaptchaProvider = 'turnstile' | 'recaptcha' | 'builtin';
export type RecaptchaVersion = 'v2' | 'v3';

export const RECAPTCHA_AUTH_ACTION = 'hhf_auth';
const DEFAULT_RECAPTCHA_MIN_SCORE = 0.5;

export interface PublicCaptchaConfig {
  provider: CaptchaProvider;
  siteKey?: string;
  recaptchaVersion?: RecaptchaVersion;
}

export interface BuiltinCaptchaChallenge {
  challengeToken: string;
  imageDataUri: string;
  expiresInSeconds: number;
}

export interface CaptchaVerificationResult {
  valid: boolean;
  provider: CaptchaProvider;
  error?: string;
}

const BUILTIN_CAPTCHA_TTL_MS = 5 * 60 * 1000;
const CAPTCHA_HTTP_TIMEOUT_MS = 5000;

function readEnv(name: string): string {
  return (process.env[name] || '').trim();
}

export function getCaptchaProvider(): CaptchaProvider {
  if (readEnv('TURNSTILE_SITE_KEY') && readEnv('TURNSTILE_SECRET_KEY')) {
    return 'turnstile';
  }
  if (readEnv('RECAPTCHA_SITE_KEY') && readEnv('RECAPTCHA_SECRET_KEY')) {
    return 'recaptcha';
  }
  return 'builtin';
}

export function getRecaptchaVersion(): RecaptchaVersion {
  const configured = readEnv('RECAPTCHA_VERSION').toLowerCase();
  return configured === 'v2' ? 'v2' : 'v3';
}

function getRecaptchaMinScore(): number {
  const raw = readEnv('RECAPTCHA_MIN_SCORE');
  if (!raw) return DEFAULT_RECAPTCHA_MIN_SCORE;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_RECAPTCHA_MIN_SCORE;
  return Math.min(0.9, Math.max(0.1, parsed));
}

export function getPublicCaptchaConfig(): PublicCaptchaConfig {
  const provider = getCaptchaProvider();
  if (provider === 'turnstile') {
    return { provider, siteKey: readEnv('TURNSTILE_SITE_KEY') };
  }
  if (provider === 'recaptcha') {
    return {
      provider,
      siteKey: readEnv('RECAPTCHA_SITE_KEY'),
      recaptchaVersion: getRecaptchaVersion(),
    };
  }
  return { provider: 'builtin' };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildSvgChallengeImage(promptText: string): string {
  const width = 200;
  const height = 56;
  const chars = promptText.split('');
  const charElements = chars
    .map((ch, idx) => {
      const x = 18 + idx * (ch === ' ' ? 11 : 19) + crypto.randomInt(-2, 3);
      const y = 37 + crypto.randomInt(-4, 5);
      const rot = crypto.randomInt(-14, 15);
      const color = idx % 2 === 0 ? '#5E1319' : '#1F2937';
      return `<text x="${x}" y="${y}" transform="rotate(${rot} ${x} ${y})" font-family="ui-monospace, Menlo, monospace" font-size="24" font-weight="700" fill="${color}">${escapeXml(ch)}</text>`;
    })
    .join('');

  const lines = Array.from({ length: 5 }, () => {
    const x1 = crypto.randomInt(0, width);
    const y1 = crypto.randomInt(0, height);
    const x2 = crypto.randomInt(0, width);
    const y2 = crypto.randomInt(0, height);
    const opacity = (0.18 + crypto.randomInt(0, 18) / 100).toFixed(2);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#C99E38" stroke-width="1.4" opacity="${opacity}" />`;
  }).join('');

  const dots = Array.from({ length: 18 }, () => {
    const cx = crypto.randomInt(6, width - 6);
    const cy = crypto.randomInt(6, height - 6);
    const r = (1 + crypto.randomInt(0, 14) / 10).toFixed(1);
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#7A1C24" opacity="0.16" />`;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" rx="10" fill="#FAF9F6" stroke="#E5E0D5" stroke-width="1.5"/>${lines}${dots}${charElements}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

function hashAnswer(jti: string, answer: string): string {
  const normalized = answer.trim().replace(/\s+/g, '');
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`hhf-cap-ans:${jti}:${normalized}`)
    .digest('hex');
}

export function createBuiltinCaptchaChallenge(): BuiltinCaptchaChallenge {
  const useAdd = crypto.randomInt(0, 2) === 0;
  let a = 0;
  let b = 0;
  let expected = 0;
  let prompt = '';
  if (useAdd) {
    a = crypto.randomInt(3, 19);
    b = crypto.randomInt(2, 16);
    expected = a + b;
    prompt = `${a} + ${b} = ?`;
  } else {
    a = crypto.randomInt(10, 25);
    b = crypto.randomInt(2, a - 1);
    expected = a - b;
    prompt = `${a} - ${b} = ?`;
  }

  const jti = crypto.randomUUID();
  const exp = Date.now() + BUILTIN_CAPTCHA_TTL_MS;
  const ansHash = hashAnswer(jti, String(expected));

  const payload = {
    jti,
    exp,
    ansHash,
    scope: 'captcha-challenge' as const,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`hhf-cap:${encoded}`)
    .digest('base64url');

  return {
    challengeToken: `${encoded}.${sig}`,
    imageDataUri: buildSvgChallengeImage(prompt),
    expiresInSeconds: Math.floor(BUILTIN_CAPTCHA_TTL_MS / 1000),
  };
}

async function verifyBuiltinCaptcha(
  challengeToken: string,
  answer: string,
): Promise<CaptchaVerificationResult> {
  const cleanAnswer = (answer || '').trim().replace(/\s+/g, '');
  if (!challengeToken || !cleanAnswer) {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Please complete the human verification challenge.',
    };
  }
  const parts = challengeToken.split('.');
  if (parts.length !== 2) {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Verification challenge is invalid. Please refresh it and try again.',
    };
  }
  const [encoded, sig] = parts;
  if (!encoded || !sig) {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Verification challenge is invalid. Please refresh it and try again.',
    };
  }

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`hhf-cap:${encoded}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expSigBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expSigBuf.length || !crypto.timingSafeEqual(sigBuf, expSigBuf)) {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Verification challenge expired or invalid. Please refresh and try again.',
    };
  }

  let payload: { jti?: string; exp?: number; ansHash?: string; scope?: string };
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Verification challenge is malformed. Please refresh and try again.',
    };
  }

  if (
    payload.scope !== 'captcha-challenge' ||
    !payload.jti ||
    !payload.ansHash ||
    typeof payload.exp !== 'number' ||
    Date.now() > payload.exp
  ) {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Verification challenge expired. Please refresh and try again.',
    };
  }

  const repo = getRepository();
  if (await repo.isTokenRevoked(payload.jti)) {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Verification challenge was already used. Please solve the new challenge.',
    };
  }

  // Always consume challenge JTI on verification attempt to prevent brute-force guessing
  await repo.revokeToken(payload.jti, payload.exp);

  if (!/^-?\d{1,4}$/.test(cleanAnswer)) {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Incorrect verification answer. Please try the new challenge.',
    };
  }

  const candidateHash = hashAnswer(payload.jti, cleanAnswer);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(payload.ansHash, 'hex');
  const matched = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!matched) {
    return {
      valid: false,
      provider: 'builtin',
      error: 'Incorrect verification answer. Please try the new challenge.',
    };
  }

  return { valid: true, provider: 'builtin' };
}

async function verifyTurnstile(token: string, ip: string): Promise<CaptchaVerificationResult> {
  if (!token || token.length > 4096) {
    return {
      valid: false,
      provider: 'turnstile',
      error: 'Please complete the security verification check.',
    };
  }
  const secret = readEnv('TURNSTILE_SECRET_KEY');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CAPTCHA_HTTP_TIMEOUT_MS);
  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token);
    if (ip && ip !== 'unknown') form.set('remoteip', ip);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        valid: false,
        provider: 'turnstile',
        error: 'Security verification could not be completed. Please try again.',
      };
    }
    const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
    if (!data?.success) {
      return {
        valid: false,
        provider: 'turnstile',
        error: 'Security verification failed. Please complete the check again.',
      };
    }
    return { valid: true, provider: 'turnstile' };
  } catch {
    return {
      valid: false,
      provider: 'turnstile',
      error: 'Security verification timed out. Please try again.',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function verifyRecaptcha(token: string, ip: string): Promise<CaptchaVerificationResult> {
  if (!token || token.length > 4096) {
    return {
      valid: false,
      provider: 'recaptcha',
      error: 'Please complete the security verification check.',
    };
  }
  const secret = readEnv('RECAPTCHA_SECRET_KEY');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CAPTCHA_HTTP_TIMEOUT_MS);
  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token);
    if (ip && ip !== 'unknown') form.set('remoteip', ip);

    const res = await fetch('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        valid: false,
        provider: 'recaptcha',
        error: 'Security verification could not be completed. Please try again.',
      };
    }
    const data = (await res.json().catch(() => null)) as {
      success?: boolean;
      score?: number;
      action?: string;
      hostname?: string;
      'error-codes'?: string[];
    } | null;
    if (!data?.success) {
      return {
        valid: false,
        provider: 'recaptcha',
        error: 'Security verification failed. Please complete the check again.',
      };
    }

    // reCAPTCHA v3 returns a numeric score (0.0–1.0) and action; enforce both when present.
    // v2 responses omit score and continue using data.success validation unchanged.
    if (typeof data.score === 'number') {
      const minScore = getRecaptchaMinScore();
      if (data.action !== RECAPTCHA_AUTH_ACTION) {
        return {
          valid: false,
          provider: 'recaptcha',
          error: 'Security verification action mismatch. Please refresh and try again.',
        };
      }
      if (!Number.isFinite(data.score) || data.score < minScore) {
        return {
          valid: false,
          provider: 'recaptcha',
          error: 'Security verification score was too low. Please try again in a moment.',
        };
      }
    }

    return { valid: true, provider: 'recaptcha' };
  } catch {
    return {
      valid: false,
      provider: 'recaptcha',
      error: 'Security verification timed out. Please try again.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyCaptchaSubmission(
  body: Record<string, unknown>,
  ip: string,
): Promise<CaptchaVerificationResult> {
  const provider = getCaptchaProvider();
  if (provider === 'turnstile') {
    const token = typeof body.captchaToken === 'string' ? body.captchaToken.trim() : '';
    return verifyTurnstile(token, ip);
  }
  if (provider === 'recaptcha') {
    const token = typeof body.captchaToken === 'string' ? body.captchaToken.trim() : '';
    return verifyRecaptcha(token, ip);
  }
  const challengeToken =
    typeof body.captchaChallengeToken === 'string' ? body.captchaChallengeToken.trim() : '';
  const answer = typeof body.captchaAnswer === 'string' ? body.captchaAnswer : '';
  return verifyBuiltinCaptcha(challengeToken, answer);
}
