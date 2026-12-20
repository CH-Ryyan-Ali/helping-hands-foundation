import crypto from 'crypto';
import type { Context } from 'hono';
import { getRepository } from './repository.ts';
import type { AuthUser } from '../src/types.ts';

const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

const WEAK_SECRET_VALUES = new Set([
  'changeme',
  'secret',
  'password',
  '1234567890123456',
  'my_session_secret',
  'session_secret',
  'helpinghands',
  'your-session-secret',
  'replace_me',
]);

const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'admin123',
  'admin1234',
  'letmein123',
  'welcome1',
  'helpinghands',
]);

export function isProductionEnvironment(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.CONTEXT === 'production';
}

export function validateSessionSecret(secret: string | undefined): {
  valid: boolean;
  reason?: string;
} {
  const s = (secret || '').trim();
  if (!s) {
    return { valid: false, reason: 'SESSION_SECRET is not set.' };
  }
  if (s.length < 32) {
    return { valid: false, reason: 'SESSION_SECRET must be at least 32 characters long.' };
  }
  if (WEAK_SECRET_VALUES.has(s.toLowerCase())) {
    return { valid: false, reason: 'SESSION_SECRET matches a known weak placeholder.' };
  }
  if (new Set(s).size < 8) {
    return { valid: false, reason: 'SESSION_SECRET does not have enough character diversity.' };
  }
  if (/^(.{1,4})\1+$/.test(s)) {
    return { valid: false, reason: 'SESSION_SECRET cannot be a trivially repeating pattern.' };
  }
  return { valid: true };
}

export function assertProductionAuthConfig(): void {
  if (!isProductionEnvironment()) return;
  const check = validateSessionSecret(process.env.SESSION_SECRET);
  if (!check.valid) {
    throw new Error(
      `FATAL SECURITY CONFIGURATION ERROR: ${check.reason} Configure a cryptographically random SESSION_SECRET (>= 32 characters) before starting in production.`,
    );
  }
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== 'string') return 'Password must be text.';
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (password.length > 128) return 'Password must be 128 characters or fewer.';
  if (COMMON_WEAK_PASSWORDS.has(password.trim().toLowerCase())) {
    return 'Please choose a less predictable password.';
  }
  return null;
}

export function getSessionSecretStatus(): {
  configuredInEnv: boolean;
  strong: boolean;
  persistent: boolean;
} {
  const envSecret = process.env.SESSION_SECRET?.trim() || '';
  if (!envSecret) {
    return { configuredInEnv: false, strong: false, persistent: false };
  }
  const strong = validateSessionSecret(envSecret).valid;
  const persistent = isProductionEnvironment() ? strong : envSecret.length >= 16;
  return { configuredInEnv: true, strong, persistent };
}

export function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim() || '';
  if (isProductionEnvironment()) {
    const check = validateSessionSecret(envSecret);
    if (!check.valid) {
      throw new Error(`Production SESSION_SECRET error: ${check.reason}`);
    }
    return envSecret;
  }
  if (validateSessionSecret(envSecret).valid) {
    return envSecret;
  }
  // In local non-production dev only, accept >= 16 char non-placeholder secrets so restarts remain stable
  if (
    envSecret.length >= 16 &&
    !WEAK_SECRET_VALUES.has(envSecret.toLowerCase()) &&
    new Set(envSecret).size >= 6
  ) {
    return envSecret;
  }
  return DEV_EPHEMERAL_SECRET;
}

function getAuthPepper(): string {
  return process.env.AUTH_PEPPER?.trim() || '';
}

function applyPepper(password: string, usePepper: boolean): Buffer {
  const pepper = getAuthPepper();
  if (!usePepper || !pepper) {
    return Buffer.from(password, 'utf8');
  }
  return crypto.createHmac('sha256', pepper).update(password).digest();
}

export const SESSION_COOKIE_NAME = 'hhf_session';
export const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const OTP_CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const UPLOAD_CLAIM_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000; // 15 minutes

// OWASP scrypt parameters: N=131072 (2^17, 128 MiB), r=8, p=1
const OWASP_SCRYPT_N = 131072;
const OWASP_SCRYPT_R = 8;
const OWASP_SCRYPT_P = 1;
const SCRYPT_MAXMEM = 256 * 1024 * 1024;

function scryptAsync(
  passwordBuf: Buffer | string,
  salt: string,
  N: number,
  r: number,
  p: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(passwordBuf, salt, 64, { N, r, p, maxmem: SCRYPT_MAXMEM }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const hasPepper = Boolean(getAuthPepper());
  const input = applyPepper(password, hasPepper);
  const derived = await scryptAsync(input, salt, OWASP_SCRYPT_N, OWASP_SCRYPT_R, OWASP_SCRYPT_P);
  const pFlag = hasPepper ? 'p1' : 'p0';
  return `scrypt$${OWASP_SCRYPT_N}$${OWASP_SCRYPT_R}$${OWASP_SCRYPT_P}$${pFlag}$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (!password || typeof password !== 'string' || password.length > 256) {
    return { valid: false, needsRehash: false };
  }
  if (!storedHash || typeof storedHash !== 'string') {
    return { valid: false, needsRehash: false };
  }

  // Versioned OWASP format: scrypt$N$r$p$pFlag$salt$hashHex
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 7) return { valid: false, needsRehash: false };
    const [, nStr, rStr, pStr, pFlag, salt, keyHex] = parts;
    const N = Number(nStr);
    const r = Number(rStr);
    const p = Number(pStr);
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !keyHex) {
      return { valid: false, needsRehash: false };
    }
    try {
      const usePepper = pFlag === 'p1';
      const input = applyPepper(password, usePepper);
      const derived = await scryptAsync(input, salt, N, r, p);
      const keyBuf = Buffer.from(keyHex, 'hex');
      if (derived.length !== keyBuf.length) return { valid: false, needsRehash: false };
      const valid = crypto.timingSafeEqual(derived, keyBuf);
      const currentPepperActive = Boolean(getAuthPepper());
      const needsRehash =
        valid && (N < OWASP_SCRYPT_N || (currentPepperActive && !usePepper));
      return { valid, needsRehash };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  // Legacy format: salt:derivedHex (Node default scrypt N=16384, r=8, p=1)
  const legacyParts = storedHash.split(':');
  if (legacyParts.length === 2) {
    const [salt, keyHex] = legacyParts;
    if (!salt || !keyHex) return { valid: false, needsRehash: false };
    try {
      const derived = await scryptAsync(password, salt, 16384, 8, 1);
      const keyBuf = Buffer.from(keyHex, 'hex');
      if (derived.length !== keyBuf.length) return { valid: false, needsRehash: false };
      const valid = crypto.timingSafeEqual(derived, keyBuf);
      return { valid, needsRehash: valid };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  return { valid: false, needsRehash: false };
}

export function verifyEnvPasscode(candidate: string, expected: string): boolean {
  if (!candidate || candidate.length > 256 || !expected) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

// Legacy initial ADMIN_PASSCODE -> OWASP scrypt + AUTH_PEPPER safe migration helpers.
// Format stored in adminPasscodeOverrideHash: envmig$<24-hex-hmac-fp>$<scrypt$...>
export function computeEnvPasscodeFingerprint(envPasscode: string): string {
  const key = getAuthPepper() || 'hhf-env-fp-v1';
  return crypto.createHmac('sha256', key).update(envPasscode).digest('hex').slice(0, 24);
}

export function wrapMigratedEnvHash(envPasscode: string, scryptHash: string): string {
  const fp = computeEnvPasscodeFingerprint(envPasscode);
  return `envmig$${fp}$${scryptHash}`;
}

export function parseMigratedEnvHash(
  stored: string | null | undefined,
): { envFingerprint: string; scryptHash: string } | null {
  if (!stored || !stored.startsWith('envmig$')) return null;
  const secondDollar = stored.indexOf('$', 7);
  if (secondDollar <= 7) return null;
  const envFingerprint = stored.slice(7, secondDollar);
  const scryptHash = stored.slice(secondDollar + 1);
  if (!envFingerprint || !scryptHash.startsWith('scrypt$')) return null;
  return { envFingerprint, scryptHash };
}

export async function verifyAdminPasscodeAgainstState(params: {
  candidatePasscode: string;
  envPasscode?: string;
  overrideHash?: string | null;
}): Promise<{
  valid: boolean;
  needsMigrationHash: boolean;
  needsRehash: boolean;
  isEnvDerived: boolean;
}> {
  const { candidatePasscode, envPasscode, overrideHash } = params;
  if (!candidatePasscode || typeof candidatePasscode !== 'string') {
    return { valid: false, needsMigrationHash: false, needsRehash: false, isEnvDerived: false };
  }

  const migrated = parseMigratedEnvHash(overrideHash);
  if (migrated) {
    // Operator rotated ADMIN_PASSCODE in env vars -> re-verify new env value and re-migrate
    if (envPasscode && computeEnvPasscodeFingerprint(envPasscode) !== migrated.envFingerprint) {
      const valid = verifyEnvPasscode(candidatePasscode, envPasscode);
      return {
        valid,
        needsMigrationHash: valid,
        needsRehash: false,
        isEnvDerived: true,
      };
    }
    const res = await verifyPassword(candidatePasscode, migrated.scryptHash);
    return {
      valid: res.valid,
      needsMigrationHash: false,
      needsRehash: res.needsRehash,
      isEnvDerived: true,
    };
  }

  if (overrideHash) {
    const res = await verifyPassword(candidatePasscode, overrideHash);
    return {
      valid: res.valid,
      needsMigrationHash: false,
      needsRehash: res.needsRehash,
      isEnvDerived: false,
    };
  }

  if (envPasscode) {
    const valid = verifyEnvPasscode(candidatePasscode, envPasscode);
    return {
      valid,
      needsMigrationHash: valid,
      needsRehash: false,
      isEnvDerived: true,
    };
  }

  return { valid: false, needsMigrationHash: false, needsRehash: false, isEnvDerived: false };
}

interface TokenPayload {
  jti: string;
  uid: string;
  email: string;
  role: 'volunteer' | 'admin';
  iat: number;
  exp: number;
  scope?: 'session';
}

export function signSessionToken(
  user: AuthUser,
  issuedAt = Date.now(),
): { token: string; expiresAt: number; jti: string } {
  const jti = crypto.randomUUID();
  const expiresAt = issuedAt + TOKEN_TTL_MS;
  const payload: TokenPayload = {
    jti,
    uid: user.id,
    email: user.email,
    role: user.role,
    iat: issuedAt,
    exp: expiresAt,
    scope: 'session',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return { token: `${encoded}.${sig}`, expiresAt, jti };
}

export function inspectSessionTokenMetadata(token: string): { jti: string; exp: number } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<TokenPayload>;
    if (!payload.jti || typeof payload.exp !== 'number') return null;
    if (payload.scope && payload.scope !== 'session') return null;
    return { jti: payload.jti, exp: payload.exp };
  } catch {
    return null;
  }
}

export async function verifySessionToken(token: string): Promise<AuthUser | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as TokenPayload;
    if (!payload.uid || !payload.email || !payload.role || typeof payload.exp !== 'number') {
      return null;
    }
    if (payload.scope && payload.scope !== 'session') {
      return null;
    }
    if (Date.now() > payload.exp) return null;

    const repo = getRepository();
    if (payload.jti && (await repo.isTokenRevoked(payload.jti))) {
      return null;
    }
    if (payload.role === 'admin') {
      const cfg = await repo.getAuthConfig();
      if (typeof payload.iat === 'number' && payload.iat < cfg.tokenValidAfter) {
        return null;
      }
    }
    if (payload.uid !== 'env-admin') {
      const exists = await repo.getUserById(payload.uid);
      if (!exists) return null;
      if (
        typeof payload.iat === 'number' &&
        exists.tokenValidAfter &&
        payload.iat < exists.tokenValidAfter
      ) {
        return null;
      }
    }

    return {
      id: payload.uid,
      email: payload.email,
      role: payload.role,
      expiresAt: payload.exp,
    };
  } catch {
    return null;
  }
}

// Scoped short-lived MFA verification challenge token (cannot be used as a session token)
export function signMfaChallengeToken(user: AuthUser): string {
  const now = Date.now();
  const payload = {
    jti: crypto.randomUUID(),
    uid: user.id,
    email: user.email,
    role: user.role,
    iat: now,
    exp: now + MFA_CHALLENGE_TTL_MS,
    scope: 'admin-mfa' as const,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`mfa:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export async function verifyMfaChallengeToken(token: string): Promise<{
  jti: string;
  user: AuthUser;
  exp: number;
} | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`mfa:${encoded}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as {
      jti?: string;
      uid?: string;
      email?: string;
      role?: 'admin';
      exp?: number;
      scope?: string;
    };
    if (
      payload.scope !== 'admin-mfa' ||
      payload.role !== 'admin' ||
      !payload.jti ||
      !payload.uid ||
      !payload.email ||
      typeof payload.exp !== 'number' ||
      Date.now() > payload.exp
    ) {
      return null;
    }
    const repo = getRepository();
    if (await repo.isTokenRevoked(payload.jti)) return null;
    return {
      jti: payload.jti,
      exp: payload.exp,
      user: { id: payload.uid, email: payload.email, role: 'admin' },
    };
  } catch {
    return null;
  }
}

// Scoped short-lived Volunteer Gmail OTP challenge token (cannot be used as a session token)
export function signVolunteerOtpChallengeToken(user: AuthUser, challengeId: string): string {
  const now = Date.now();
  const payload = {
    jti: challengeId,
    uid: user.id,
    email: user.email,
    role: 'volunteer' as const,
    iat: now,
    exp: now + OTP_CHALLENGE_TTL_MS,
    scope: 'volunteer-otp' as const,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`votp:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export async function verifyVolunteerOtpChallengeToken(token: string): Promise<{
  jti: string;
  user: AuthUser;
  exp: number;
} | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`votp:${encoded}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as {
      jti?: string;
      uid?: string;
      email?: string;
      role?: string;
      exp?: number;
      scope?: string;
    };
    if (
      payload.scope !== 'volunteer-otp' ||
      payload.role !== 'volunteer' ||
      !payload.jti ||
      !payload.uid ||
      !payload.email ||
      typeof payload.exp !== 'number' ||
      Date.now() > payload.exp
    ) {
      return null;
    }
    const repo = getRepository();
    if (await repo.isTokenRevoked(payload.jti)) return null;
    return {
      jti: payload.jti,
      exp: payload.exp,
      user: { id: payload.uid, email: payload.email, role: 'volunteer' },
    };
  } catch {
    return null;
  }
}

export function hashLoginOtpCode(challengeId: string, userId: string, code: string): string {
  const normalized = String(code || '').replace(/\s+/g, '');
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`hhf-votp:${challengeId}:${userId}:${normalized}`)
    .digest('hex');
}

export function verifyLoginOtpCodeHash(
  challengeId: string,
  userId: string,
  candidateCode: string,
  expectedHash: string,
): boolean {
  const normalized = String(candidateCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized) || !expectedHash) return false;
  const candHex = hashLoginOtpCode(challengeId, userId, normalized);
  const a = Buffer.from(candHex, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Signed short-lived ownership claim token for unauthenticated Step 1 /join private uploads
export function signUploadClaimToken(assetId: string): string {
  const payload = {
    aid: assetId,
    exp: Date.now() + UPLOAD_CLAIM_TTL_MS,
    scope: 'upload-claim',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`up:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUploadClaimToken(token: string, expectedAssetId: string): boolean {
  if (!token || typeof token !== 'string' || !expectedAssetId) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`up:${encoded}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as { aid?: string; exp?: number; scope?: string };
    return (
      payload.scope === 'upload-claim' &&
      payload.aid === expectedAssetId &&
      typeof payload.exp === 'number' &&
      Date.now() <= payload.exp
    );
  } catch {
    return false;
  }
}

// RFC 6238 TOTP Authenticator Helpers (HMAC-SHA1, 6 digits, 30-second window)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecretBase32(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(accountEmail: string, secretBase32: string): string {
  const issuer = 'Helping Hands Foundation';
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export function computeTotpCodeForStep(secretBase32: string, step: number): string {
  const key = base32Decode(secretBase32);
  const counter = Buffer.alloc(8);
  const hi = Math.floor(step / 0x100000000);
  const lo = step >>> 0;
  counter.writeUInt32BE(hi, 0);
  counter.writeUInt32BE(lo, 4);
  const hmac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  candidateCode: string,
  lastUsedStep = 0,
): { valid: boolean; matchedStep: number } {
  const normalized = String(candidateCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false, matchedStep: 0 };
  }
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const candBuf = Buffer.from(normalized, 'utf8');

  for (const delta of [-1, 0, 1]) {
    const step = currentStep + delta;
    if (step <= 0 || step <= lastUsedStep) continue;
    const expected = computeTotpCodeForStep(secretBase32, step);
    const expBuf = Buffer.from(expected, 'utf8');
    if (candBuf.length === expBuf.length && crypto.timingSafeEqual(candBuf, expBuf)) {
      return { valid: true, matchedStep: step };
    }
  }
  return { valid: false, matchedStep: 0 };
}

function deriveMfaAesKey(): Buffer {
  const pepper = process.env.AUTH_PEPPER?.trim() || '';
  const material = pepper || getSessionSecret();
  return crypto.createHash('sha256').update(`hhf-admin-mfa:${material}`).digest();
}

export function encryptServerSecret(plaintext: string): string {
  const key = deriveMfaAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${enc.toString('base64url')}`;
}

export function decryptServerSecret(encoded: string): string {
  const parts = encoded.split('.');
  if (parts.length !== 3) throw new Error('Invalid encrypted secret format.');
  const [ivHex, tagHex, dataB64] = parts;
  const key = deriveMfaAesKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

// MFA Recovery Codes (packed alongside TOTP secret inside encrypted admin_mfa_secret)
const RECOVERY_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function getRecoveryHmacKey(): string {
  return getAuthPepper() || getSessionSecret();
}

export function normalizeRecoveryCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function hashMfaRecoveryCode(rawCode: string): string {
  const normalized = normalizeRecoveryCode(rawCode);
  const salt = crypto.randomBytes(12).toString('hex');
  const mac = crypto
    .createHmac('sha256', getRecoveryHmacKey())
    .update(`hhf-mfa-rec:${salt}:${normalized}`)
    .digest('hex');
  return `rec1$${salt}$${mac}`;
}

export function generateMfaRecoveryCodes(count = 8): {
  plainCodes: string[];
  hashedCodes: string[];
} {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    let raw = '';
    const bytes = crypto.randomBytes(8);
    for (let j = 0; j < 8; j += 1) {
      raw += RECOVERY_CODE_ALPHABET[bytes[j] % RECOVERY_CODE_ALPHABET.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    plainCodes.push(formatted);
    hashedCodes.push(hashMfaRecoveryCode(formatted));
  }
  return { plainCodes, hashedCodes };
}

export function verifyAndConsumeMfaRecoveryCode(
  candidateCode: string,
  hashedCodes: string[],
): { valid: boolean; remainingHashes: string[] } {
  const normalized = normalizeRecoveryCode(candidateCode);
  if (normalized.length < 8 || normalized.length > 16) {
    return { valid: false, remainingHashes: hashedCodes };
  }
  let matchedIdx = -1;
  const key = getRecoveryHmacKey();
  for (let i = 0; i < hashedCodes.length; i += 1) {
    const entry = hashedCodes[i];
    if (!entry || !entry.startsWith('rec1$')) continue;
    const parts = entry.split('$');
    if (parts.length !== 3) continue;
    const [, salt, expectedHex] = parts;
    const candHex = crypto
      .createHmac('sha256', key)
      .update(`hhf-mfa-rec:${salt}:${normalized}`)
      .digest('hex');
    const a = Buffer.from(candHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length === b.length && crypto.timingSafeEqual(a, b) && matchedIdx === -1) {
      matchedIdx = i;
    }
  }
  if (matchedIdx === -1) {
    return { valid: false, remainingHashes: hashedCodes };
  }
  const remainingHashes = hashedCodes.filter((_, idx) => idx !== matchedIdx);
  return { valid: true, remainingHashes };
}

export function packMfaSecretPayload(secret: string, recoveryHashes: string[]): string {
  return JSON.stringify({
    v: 1,
    secret: secret.trim(),
    recoveryHashes: Array.isArray(recoveryHashes) ? recoveryHashes : [],
  });
}

export function unpackMfaSecretPayload(decrypted: string): {
  secret: string;
  recoveryHashes: string[];
} {
  const trimmed = (decrypted || '').trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        secret?: unknown;
        recoveryHashes?: unknown;
      };
      if (typeof parsed.secret === 'string' && parsed.secret) {
        return {
          secret: parsed.secret.trim(),
          recoveryHashes: Array.isArray(parsed.recoveryHashes)
            ? parsed.recoveryHashes.filter((x): x is string => typeof x === 'string' && Boolean(x))
            : [],
        };
      }
    } catch {
      // fall through
    }
  }
  // Backward compatibility with legacy plain Base32 encrypted secrets
  return { secret: trimmed, recoveryHashes: [] };
}

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export async function extractAuthFromContext(c: Context): Promise<{
  user: AuthUser | null;
  viaCookie: boolean;
  viaBearer: boolean;
  presentedTokens: string[];
}> {
  const presentedTokens: string[] = [];
  const authHeader = c.req.header('authorization');
  let bearerCandidate = '';
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    bearerCandidate = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearerCandidate) presentedTokens.push(bearerCandidate);
  }
  const cookies = parseCookies(c.req.header('cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && !presentedTokens.includes(cookieToken)) {
    presentedTokens.push(cookieToken);
  }

  if (bearerCandidate) {
    const user = await verifySessionToken(bearerCandidate);
    if (user) {
      return { user, viaCookie: false, viaBearer: true, presentedTokens };
    }
  }
  if (cookieToken) {
    const user = await verifySessionToken(cookieToken);
    if (user) {
      return { user, viaCookie: true, viaBearer: false, presentedTokens };
    }
  }
  return { user: null, viaCookie: false, viaBearer: false, presentedTokens };
}

function buildCookieAttributes(c: Context, maxAgeSeconds: number): string {
  const proto = String(c.req.header('x-forwarded-proto') || '').toLowerCase();
  const isHttps = proto === 'https' || c.req.url.startsWith('https://');
  const cookieDomain = process.env.COOKIE_DOMAIN?.trim();

  const parts = [`Path=/`, `Max-Age=${maxAgeSeconds}`, 'HttpOnly'];
  if (cookieDomain && /^[a-z0-9.-]+$/i.test(cookieDomain)) {
    parts.push(`Domain=${cookieDomain}`);
  }
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setSessionCookie(c: Context, token: string): void {
  const maxAge = Math.floor(TOKEN_TTL_MS / 1000);
  c.header(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${buildCookieAttributes(c, maxAge)}`,
  );
}

export function clearSessionCookie(c: Context): void {
  c.header('Set-Cookie', `${SESSION_COOKIE_NAME}=; ${buildCookieAttributes(c, 0)}`);
}

export function isLoopbackHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.localhost')
  );
}

export function getAllowedOrigins(): string[] {
  const prod = isProductionEnvironment();
  const raw = process.env.ALLOWED_ORIGIN?.trim() || '';
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter((entry) => {
      if (!entry) return false;
      try {
        const parsed = new URL(entry);
        if (prod) {
          if (parsed.protocol !== 'https:') return false;
          if (isLoopbackHostname(parsed.hostname)) return false;
        }
        return true;
      } catch {
        return false;
      }
    });
}

function getRequestHostForOriginMatch(c: Context): string {
  const trustProxyConfigured =
    process.env.NETLIFY === 'true' ||
    process.env.VERCEL === '1' ||
    Boolean(process.env.TRUST_PROXY?.trim() && !['0', 'false', 'off', 'none'].includes(process.env.TRUST_PROXY.trim().toLowerCase()));
  const rawHost = trustProxyConfigured
    ? c.req.header('x-forwarded-host') || c.req.header('host') || ''
    : c.req.header('host') || '';
  return String(rawHost).split(',')[0].trim();
}

export function isOriginTrusted(origin: string, c: Context): boolean {
  const prod = isProductionEnvironment();
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
      return false;
    }

    if (prod) {
      // Production strictly forbids localhost/loopback origins and plain http:// origins
      if (isLoopbackHostname(parsedOrigin.hostname)) return false;
      if (parsedOrigin.protocol !== 'https:') return false;
    } else if (isLoopbackHostname(parsedOrigin.hostname)) {
      return true;
    }

    const reqHost = getRequestHostForOriginMatch(c);
    if (reqHost && parsedOrigin.host === reqHost) {
      return true;
    }

    const allowed = new Set(getAllowedOrigins());
    const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
    if (appUrl && /^https?:\/\//i.test(appUrl)) {
      try {
        const parsedApp = new URL(appUrl);
        if (!prod || (parsedApp.protocol === 'https:' && !isLoopbackHostname(parsedApp.hostname))) {
          allowed.add(parsedApp.origin);
        }
      } catch {
        // ignore invalid APP_URL
      }
    }
    if (allowed.has(parsedOrigin.origin)) return true;
  } catch {
    return false;
  }
  return false;
}

export function checkCsrfForCookieMutation(c: Context): boolean {
  const origin = c.req.header('origin');
  if (origin) {
    // When Origin is present, NEVER skip validation even if X-Requested-With is also sent
    return isOriginTrusted(origin, c);
  }

  const referer = c.req.header('referer');
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!isOriginTrusted(refOrigin, c)) return false;
    } catch {
      return false;
    }
  }

  const secFetchSite = (c.req.header('sec-fetch-site') || '').toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  if (c.req.header('x-requested-with') === 'XMLHttpRequest') return true;
  if (referer) return true;
  return false;
}

// AES-256-GCM authenticated encryption for full credential disaster-recovery backups
export async function encryptCredentialsEnvelope(
  payload: unknown,
  passphrase: string,
): Promise<{
  alg: 'aes-256-gcm-scrypt';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}> {
  const salt = crypto.randomBytes(16);
  const key = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(passphrase, salt, 32, { N: 32768, r: 8, p: 1, maxmem: SCRYPT_MAXMEM }, (err, k) =>
      err ? reject(err) : resolve(k),
    );
  });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    alg: 'aes-256-gcm-scrypt',
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: encrypted.toString('base64'),
  };
}

export async function decryptCredentialsEnvelope<T = unknown>(
  envelope: {
    alg?: string;
    salt?: string;
    iv?: string;
    tag?: string;
    ciphertext?: string;
  },
  passphrase: string,
): Promise<T> {
  if (
    envelope.alg !== 'aes-256-gcm-scrypt' ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.tag ||
    !envelope.ciphertext
  ) {
    throw new Error('Invalid encrypted credential envelope.');
  }
  const salt = Buffer.from(envelope.salt, 'hex');
  const key = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(passphrase, salt, 32, { N: 32768, r: 8, p: 1, maxmem: SCRYPT_MAXMEM }, (err, k) =>
      err ? reject(err) : resolve(k),
    );
  });
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(envelope.iv, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(envelope.tag, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}
