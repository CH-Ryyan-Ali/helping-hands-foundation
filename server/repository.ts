import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Pool } from 'pg';
import {
  DEFAULT_FOCUS_AREAS,
  DEFAULT_PARTNERS,
  DEFAULT_PROJECTS,
  DEFAULT_SETTINGS,
  DEFAULT_TEAM,
} from './defaults.ts';
import { assertProductionMediaConfig } from './media.ts';
import { SCHEMA_SQL } from './schemaSql.ts';
import { normalizeProjectGallery } from '../src/lib/projectGallery.ts';
import type {
  AdminMfaConfig,
  DatabaseState,
  LoginOtpRecord,
  MediaAssetRecord,
  PasswordResetRecord,
  RateLimitRecord,
  StoredUser,
  TokenBucketRecord,
} from './types.ts';
import type {
  ActivityLogEntry,
  ContactInquiryItem,
  FocusArea,
  InquiryStatus,
  PartnerItem,
  ProjectItem,
  SiteData,
  SiteSettings,
  TeamMember,
  VolunteerRecord,
  VolunteerStatus,
} from '../src/types.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const DB_FILE = path.resolve(DATA_DIR, 'db.json');

export function formatVolunteerId(seq: number): string {
  return `HHF-V-${String(seq).padStart(4, '0')}`;
}

export function normalizePhoneForMatch(phone: string): string {
  return phone.replace(/[^\d]/g, '').replace(/^92(?=\d{10}$)/, '0');
}

function normalizeProjectRecord(raw: ProjectItem): ProjectItem {
  const gallery = normalizeProjectGallery(raw.image_url, raw.gallery_images, {
    promoteUnknownCover: true,
  });
  return {
    ...raw,
    image_url: gallery.image_url,
    gallery_images: gallery.gallery_images,
  };
}

export interface LockoutStatus {
  locked: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
  failures: number;
  captchaRequired: boolean;
}

export interface TokenBucketResult {
  allowed: boolean;
  tokensRemaining: number;
  retryAfterSeconds: number;
  maxTokens: number;
}

export interface RestoreInput {
  settings: SiteSettings;
  focusAreas: FocusArea[];
  projects: ProjectItem[];
  team: TeamMember[];
  partners: PartnerItem[];
  volunteers: VolunteerRecord[];
  nextVolunteerNumber: number;
  inquiries: ContactInquiryItem[];
  activityLogs: ActivityLogEntry[];
  mediaAssets?: MediaAssetRecord[];
  users?: StoredUser[];
  adminPasscodeOverrideHash?: string | null;
  tokenValidAfter?: number;
  markExistingUnlinkedReset?: boolean;
}

export interface DataRepository {
  readonly kind: 'postgres' | 'local-json';
  init(): Promise<void>;
  getPublicSiteData(): Promise<SiteData>;
  getAdminDashboardData(): Promise<{
    settings: SiteSettings;
    focusAreas: FocusArea[];
    projects: ProjectItem[];
    team: TeamMember[];
    partners: PartnerItem[];
    volunteers: VolunteerRecord[];
    inquiries: ContactInquiryItem[];
    activityLogs: ActivityLogEntry[];
    mediaAssets: MediaAssetRecord[];
  }>;
  getSettings(): Promise<SiteSettings>;
  updateSettings(settings: SiteSettings, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<SiteSettings>;
  getAuthConfig(): Promise<{
    adminPasscodeOverrideHash: string | null;
    tokenValidAfter: number;
    hasAdminUser: boolean;
  }>;
  isRestoreInProgress(): Promise<boolean>;
  setRestoreInProgress(value: boolean): Promise<void>;
  getUserByEmail(email: string): Promise<StoredUser | null>;
  getUserById(id: string): Promise<StoredUser | null>;
  createUser(user: StoredUser): Promise<StoredUser>;
  updateUserPasswordHash(
    userId: string,
    passwordHash: string,
    clearMustReset?: boolean,
    rotatedAt?: number,
  ): Promise<void>;
  claimAdmin(email: string, passwordHash: string, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<StoredUser>;
  setAdminPasscodeOverride(
    userId: string,
    newHash: string,
    rotatedAt: number,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<void>;
  isTokenRevoked(jti: string): Promise<boolean>;
  revokeToken(jti: string, expiresAt: number): Promise<void>;
  getAdminMfaConfig(): Promise<AdminMfaConfig>;
  setPendingAdminMfaSecret(encryptedSecret: string | null): Promise<void>;
  enableAdminMfa(
    encryptedSecret: string,
    lastUsedStep: number,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<void>;
  disableAdminMfa(log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<void>;
  recordAdminMfaStep(step: number): Promise<void>;
  createPasswordReset(record: PasswordResetRecord): Promise<void>;
  consumePasswordReset(tokenHash: string): Promise<PasswordResetRecord | null>;
  createLoginOtp(record: LoginOtpRecord): Promise<void>;
  getLoginOtp(id: string): Promise<LoginOtpRecord | null>;
  incrementLoginOtpAttempt(id: string): Promise<{ attempts: number; locked: boolean }>;
  updateLoginOtpForResend(
    id: string,
    newCodeHash: string,
    lastSentAt: number,
    expiresAt: number,
  ): Promise<boolean>;
  consumeLoginOtp(id: string): Promise<LoginOtpRecord | null>;

  upsertFocusArea(item: FocusArea, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<FocusArea>;
  deleteFocusArea(id: string, logBuilder: (existing: FocusArea) => Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<FocusArea | null>;

  upsertProject(item: ProjectItem, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<ProjectItem>;
  deleteProject(id: string, logBuilder: (existing: ProjectItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<ProjectItem | null>;

  upsertTeamMember(item: TeamMember, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<TeamMember>;
  deleteTeamMember(id: string, logBuilder: (existing: TeamMember) => Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<TeamMember | null>;

  upsertPartner(item: PartnerItem, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<PartnerItem>;
  deletePartner(id: string, logBuilder: (existing: PartnerItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<PartnerItem | null>;

  getVolunteerByPublicId(volunteerId: string): Promise<VolunteerRecord | null>;
  getVolunteerById(id: string): Promise<VolunteerRecord | null>;
  getVolunteerByUserId(userId: string): Promise<VolunteerRecord | null>;
  getVolunteerByPhotoUrl(photoUrl: string): Promise<VolunteerRecord | null>;
  applyVolunteer(input: {
    existingUserId?: string;
    existingEmail?: string;
    newUser?: StoredUser;
    fullName: string;
    phone: string;
    normalizedPhone: string;
    city: string;
    roleTitle: string;
    motivation: string;
    photoUrl: string;
  }): Promise<{ ok: true; volunteer: VolunteerRecord } | { ok: false; status: number; error: string }>;
  updateMyVolunteer(
    userId: string,
    patch: { full_name: string; phone: string; city: string; role_title: string; motivation: string; photo_url: string },
  ): Promise<VolunteerRecord | null>;
  updateVolunteerStatus(
    id: string,
    status: VolunteerStatus,
    logBuilder: (vol: VolunteerRecord) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<VolunteerRecord | null>;

  findRecentDuplicateInquiry(email: string, cleanMessageLower: string, withinMs: number): Promise<boolean>;
  createInquiry(inquiry: ContactInquiryItem): Promise<void>;
  updateInquiryStatus(
    id: string,
    status: InquiryStatus,
    updatedAt: string,
    logBuilder: (inq: ContactInquiryItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<ContactInquiryItem | null>;
  deleteInquiry(
    id: string,
    logBuilder: (inq: ContactInquiryItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<ContactInquiryItem | null>;

  getActivityLogs(): Promise<ActivityLogEntry[]>;
  appendActivityLog(entry: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<void>;

  registerMediaAsset(asset: MediaAssetRecord): Promise<void>;
  getMediaAssetById(id: string): Promise<MediaAssetRecord | null>;
  findMediaAssetByUrlOrFileId(urlOrFileId: string): Promise<MediaAssetRecord | null>;
  listMediaAssets(): Promise<MediaAssetRecord[]>;
  deleteMediaAssetRecord(id: string): Promise<void>;

  isRateLimited(key: string, maxRequests: number, windowMs: number): Promise<boolean>;
  consumeTokenBucket(
    key: string,
    maxTokens?: number,
    refillIntervalMs?: number,
  ): Promise<TokenBucketResult>;
  getLoginLockoutStatus(key: string): Promise<LockoutStatus>;
  recordFailedLoginAttempt(key: string): Promise<LockoutStatus>;
  clearLoginLockout(key: string): Promise<void>;

  claimVolunteerNotification(
    volunteerId: string,
  ): Promise<{ claimed: boolean; reason?: 'already_sent' | 'in_flight' }>;
  completeVolunteerNotification(
    volunteerId: string,
    result: { status: 'sent' | 'failed'; sentAt?: string; messageId?: string; error?: string },
  ): Promise<void>;

  exportFullState(): Promise<{
    settings: SiteSettings;
    focusAreas: FocusArea[];
    projects: ProjectItem[];
    team: TeamMember[];
    partners: PartnerItem[];
    volunteers: VolunteerRecord[];
    nextVolunteerNumber: number;
    inquiries: ContactInquiryItem[];
    activityLogs: ActivityLogEntry[];
    mediaAssets: MediaAssetRecord[];
    users: StoredUser[];
    adminPasscodeOverrideHash: string | null;
    tokenValidAfter: number;
  }>;
  savePreRestoreSnapshot(label: string): Promise<string>;
  restoreFromBackup(
    input: RestoreInput,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<{ counts: { volunteers: number; inquiries: number; projects: number }; accountsRequiringReset: number }>;
}

export const CAPTCHA_TRIGGER_FAILURES = 3;
export const DEFAULT_TOKEN_BUCKET_CAPACITY = 5;
export const DEFAULT_TOKEN_BUCKET_REFILL_MS = 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
// Exponential backoff schedule (never permanently locks accounts): 1s -> 2s -> 4s -> 10s -> 30s -> 60s max
const BACKOFF_SCHEDULE_SECONDS = [1, 2, 4, 10, 30, 60];

export function computeBackoffSeconds(failures: number): number {
  if (failures <= 0) return 0;
  const idx = Math.min(failures - 1, BACKOFF_SCHEDULE_SECONDS.length - 1);
  return BACKOFF_SCHEDULE_SECONDS[idx];
}

function ensureLocalDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

function createInitialState(): DatabaseState {
  return {
    settings: { ...DEFAULT_SETTINGS },
    focusAreas: DEFAULT_FOCUS_AREAS.map((x) => ({ ...x })),
    projects: DEFAULT_PROJECTS.map((x) => ({ ...x })),
    team: DEFAULT_TEAM.map((x) => ({ ...x })),
    partners: DEFAULT_PARTNERS.map((x) => ({ ...x })),
    volunteers: [],
    nextVolunteerNumber: 1,
    users: [],
    inquiries: [],
    activityLogs: [],
    mediaAssets: [],
    rateLimits: {},
    tokenBuckets: {},
    volunteerNotifications: {},
    revokedTokens: {},
    passwordResets: {},
    loginOtps: {},
    adminMfa: {
      enabled: false,
      encryptedSecret: null,
      pendingEncryptedSecret: null,
      lastUsedStep: 0,
    },
    adminPasscodeOverrideHash: null,
    tokenValidAfter: 0,
    restoreInProgress: false,
  };
}

function normalizeInquiry(raw: Partial<ContactInquiryItem>): ContactInquiryItem {
  const validStatus =
    raw.status === 'Unread' ||
    raw.status === 'Read' ||
    raw.status === 'Replied' ||
    raw.status === 'Archived'
      ? raw.status
      : 'Unread';
  return {
    id: String(raw.id || crypto.randomUUID()),
    name: String(raw.name || ''),
    email: String(raw.email || ''),
    subject: String(raw.subject || 'General enquiry'),
    message: String(raw.message || ''),
    status: validStatus,
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

export class LocalJsonRepository implements DataRepository {
  readonly kind = 'local-json' as const;
  private cache: DatabaseState | null = null;
  private cachedMtimeMs = 0;
  private cachedSize = 0;
  private dbFile: string;
  private backupsDir: string;

  constructor(options?: { dbFile?: string; backupsDir?: string }) {
    this.dbFile = options?.dbFile ? path.resolve(options.dbFile) : DB_FILE;
    this.backupsDir = options?.backupsDir ? path.resolve(options.backupsDir) : BACKUPS_DIR;
  }

  private ensureTargetDirs() {
    if (this.dbFile === DB_FILE && this.backupsDir === BACKUPS_DIR) {
      ensureLocalDirs();
      return;
    }
    fs.mkdirSync(path.dirname(this.dbFile), { recursive: true });
    fs.mkdirSync(this.backupsDir, { recursive: true });
  }

  private read(): DatabaseState {
    this.ensureTargetDirs();
    if (!fs.existsSync(this.dbFile)) {
      const init = createInitialState();
      this.write(init);
      return init;
    }
    try {
      const st = fs.statSync(this.dbFile);
      if (this.cache && st.mtimeMs === this.cachedMtimeMs && st.size === this.cachedSize) {
        return this.cache;
      }
      const parsed = JSON.parse(fs.readFileSync(this.dbFile, 'utf8')) as Partial<DatabaseState>;
      const initial = createInitialState();
      const volunteers = Array.isArray(parsed.volunteers) ? parsed.volunteers : [];
      const maxSeq = volunteers.reduce((max, v) => {
        const m = /^HHF-V-(\d+)$/i.exec(String(v.volunteer_id || ''));
        return m ? Math.max(max, parseInt(m[1], 10)) : max;
      }, 0);
      const storedNext =
        typeof parsed.nextVolunteerNumber === 'number' && parsed.nextVolunteerNumber >= 1
          ? parsed.nextVolunteerNumber
          : 1;
      this.cache = {
        settings: { ...initial.settings, ...(parsed.settings || {}) },
        focusAreas: Array.isArray(parsed.focusAreas) ? parsed.focusAreas : initial.focusAreas,
        projects: Array.isArray(parsed.projects)
          ? parsed.projects.map((p) => normalizeProjectRecord(p))
          : initial.projects.map((p) => normalizeProjectRecord(p)),
        team: Array.isArray(parsed.team) ? parsed.team : initial.team,
        partners: Array.isArray(parsed.partners) ? parsed.partners : initial.partners,
        volunteers,
        nextVolunteerNumber: Math.max(storedNext, maxSeq + 1),
        users: Array.isArray(parsed.users) ? parsed.users : [],
        inquiries: Array.isArray(parsed.inquiries)
          ? parsed.inquiries.map((inq) => normalizeInquiry(inq))
          : [],
        activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
        mediaAssets: Array.isArray(parsed.mediaAssets) ? parsed.mediaAssets : [],
        rateLimits:
          parsed.rateLimits && typeof parsed.rateLimits === 'object' ? parsed.rateLimits : {},
        volunteerNotifications:
          parsed.volunteerNotifications && typeof parsed.volunteerNotifications === 'object'
            ? parsed.volunteerNotifications
            : {},
        revokedTokens:
          parsed.revokedTokens && typeof parsed.revokedTokens === 'object'
            ? parsed.revokedTokens
            : {},
        passwordResets:
          parsed.passwordResets && typeof parsed.passwordResets === 'object'
            ? parsed.passwordResets
            : {},
        adminMfa:
          parsed.adminMfa && typeof parsed.adminMfa === 'object'
            ? {
                enabled: Boolean(parsed.adminMfa.enabled),
                encryptedSecret:
                  typeof parsed.adminMfa.encryptedSecret === 'string'
                    ? parsed.adminMfa.encryptedSecret
                    : null,
                pendingEncryptedSecret:
                  typeof parsed.adminMfa.pendingEncryptedSecret === 'string'
                    ? parsed.adminMfa.pendingEncryptedSecret
                    : null,
                lastUsedStep:
                  typeof parsed.adminMfa.lastUsedStep === 'number'
                    ? parsed.adminMfa.lastUsedStep
                    : 0,
              }
            : initial.adminMfa,
        adminPasscodeOverrideHash:
          typeof parsed.adminPasscodeOverrideHash === 'string'
            ? parsed.adminPasscodeOverrideHash
            : null,
        tokenValidAfter:
          typeof parsed.tokenValidAfter === 'number' ? parsed.tokenValidAfter : 0,
        restoreInProgress: Boolean(parsed.restoreInProgress),
      };
      this.cachedMtimeMs = st.mtimeMs;
      this.cachedSize = st.size;
      return this.cache;
    } catch {
      const init = createInitialState();
      this.write(init);
      return init;
    }
  }

  private write(state: DatabaseState): void {
    this.ensureTargetDirs();
    this.cache = state;
    const tmpFile = `${this.dbFile}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, this.dbFile);
    try {
      const st = fs.statSync(this.dbFile);
      this.cachedMtimeMs = st.mtimeMs;
      this.cachedSize = st.size;
    } catch {
      this.cachedMtimeMs = 0;
      this.cachedSize = 0;
    }
  }

  private pushLog(db: DatabaseState, entry: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    db.activityLogs.unshift({
      id: crypto.randomUUID(),
      actorEmail: entry.actorEmail,
      action: entry.action,
      category: entry.category,
      target: entry.target,
      details: entry.details,
      createdAt: new Date().toISOString(),
    });
    if (db.activityLogs.length > 500) {
      db.activityLogs = db.activityLogs.slice(0, 500);
    }
  }

  async init(): Promise<void> {
    this.read();
  }

  async getPublicSiteData(): Promise<SiteData> {
    const db = this.read();
    const mediaVariants: NonNullable<SiteData['mediaVariants']> = {};
    for (const asset of db.mediaAssets) {
      if (asset.visibility === 'public' && asset.variants) {
        mediaVariants[asset.url] = asset.variants;
      }
    }
    return {
      settings: db.settings,
      focusAreas: db.focusAreas.filter((f) => f.active).sort((a, b) => a.display_order - b.display_order),
      projects: db.projects
        .filter((p) => p.active)
        .sort((a, b) => a.display_order - b.display_order)
        .map((p) => normalizeProjectRecord(p)),
      team: db.team.filter((t) => t.active).sort((a, b) => a.display_order - b.display_order),
      partners: db.partners.filter((p) => p.active).sort((a, b) => a.display_order - b.display_order),
      mediaVariants,
    };
  }

  async getAdminDashboardData() {
    const db = this.read();
    return {
      settings: db.settings,
      focusAreas: [...db.focusAreas].sort((a, b) => a.display_order - b.display_order),
      projects: [...db.projects]
        .sort((a, b) => a.display_order - b.display_order)
        .map((p) => normalizeProjectRecord(p)),
      team: [...db.team].sort((a, b) => a.display_order - b.display_order),
      partners: [...db.partners].sort((a, b) => a.display_order - b.display_order),
      volunteers: db.volunteers,
      inquiries: db.inquiries,
      activityLogs: db.activityLogs,
      mediaAssets: db.mediaAssets,
    };
  }

  async getSettings(): Promise<SiteSettings> {
    return this.read().settings;
  }

  async updateSettings(
    settings: SiteSettings,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<SiteSettings> {
    const db = this.read();
    db.settings = settings;
    this.pushLog(db, log);
    this.write(db);
    return db.settings;
  }

  async getAuthConfig() {
    const db = this.read();
    return {
      adminPasscodeOverrideHash: db.adminPasscodeOverrideHash || null,
      tokenValidAfter: db.tokenValidAfter || 0,
      hasAdminUser: db.users.some((u) => u.role === 'admin'),
    };
  }

  async isRestoreInProgress(): Promise<boolean> {
    return Boolean(this.read().restoreInProgress);
  }

  async setRestoreInProgress(value: boolean): Promise<void> {
    const db = this.read();
    db.restoreInProgress = value;
    this.write(db);
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    const lower = email.toLowerCase();
    return this.read().users.find((u) => u.email.toLowerCase() === lower) || null;
  }

  async getUserById(id: string): Promise<StoredUser | null> {
    return this.read().users.find((u) => u.id === id) || null;
  }

  async createUser(user: StoredUser): Promise<StoredUser> {
    const db = this.read();
    db.users.push(user);
    this.write(db);
    return user;
  }

  async updateUserPasswordHash(
    userId: string,
    passwordHash: string,
    clearMustReset = true,
    rotatedAt?: number,
  ): Promise<void> {
    const db = this.read();
    const u = db.users.find((x) => x.id === userId);
    if (u) {
      u.passwordHash = passwordHash;
      if (clearMustReset) u.mustResetPassword = false;
      if (typeof rotatedAt === 'number' && Number.isFinite(rotatedAt)) {
        u.tokenValidAfter = Math.max(u.tokenValidAfter || 0, rotatedAt);
      }
      this.write(db);
    }
  }

  async claimAdmin(
    email: string,
    passwordHash: string,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<StoredUser> {
    const db = this.read();
    const lower = email.toLowerCase();
    const existing = db.users.find((u) => u.email.toLowerCase() === lower);
    let user: StoredUser;
    if (existing) {
      existing.role = 'admin';
      existing.passwordHash = passwordHash;
      existing.mustResetPassword = false;
      user = existing;
    } else {
      user = {
        id: crypto.randomUUID(),
        email: lower,
        passwordHash,
        role: 'admin',
        tokenValidAfter: 0,
        createdAt: new Date().toISOString(),
      };
      db.users.push(user);
    }
    this.pushLog(db, log);
    this.write(db);
    return user;
  }

  async setAdminPasscodeOverride(
    userId: string,
    newHash: string,
    rotatedAt: number,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<void> {
    const db = this.read();
    if (userId === 'env-admin') {
      db.adminPasscodeOverrideHash = newHash;
    } else {
      const adminUser = db.users.find((u) => u.id === userId && u.role === 'admin');
      if (adminUser) {
        adminUser.passwordHash = newHash;
        adminUser.tokenValidAfter = rotatedAt;
      }
      if (db.adminPasscodeOverrideHash) db.adminPasscodeOverrideHash = newHash;
    }
    db.tokenValidAfter = rotatedAt;
    this.pushLog(db, log);
    this.write(db);
  }

  async isTokenRevoked(jti: string): Promise<boolean> {
    if (!jti) return false;
    const db = this.read();
    const exp = db.revokedTokens?.[jti];
    return typeof exp === 'number' && exp > Date.now();
  }

  async revokeToken(jti: string, expiresAt: number): Promise<void> {
    if (!jti || !Number.isFinite(expiresAt)) return;
    const db = this.read();
    const now = Date.now();
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries(db.revokedTokens || {})) {
      if (typeof v === 'number' && v > now) next[k] = v;
    }
    if (expiresAt > now) {
      next[jti] = expiresAt;
    }
    db.revokedTokens = next;
    this.write(db);
  }

  async getAdminMfaConfig(): Promise<AdminMfaConfig> {
    const db = this.read();
    return (
      db.adminMfa || {
        enabled: false,
        encryptedSecret: null,
        pendingEncryptedSecret: null,
        lastUsedStep: 0,
      }
    );
  }

  async setPendingAdminMfaSecret(encryptedSecret: string | null): Promise<void> {
    const db = this.read();
    const cur = await this.getAdminMfaConfig();
    db.adminMfa = {
      ...cur,
      pendingEncryptedSecret: encryptedSecret,
    };
    this.write(db);
  }

  async enableAdminMfa(
    encryptedSecret: string,
    lastUsedStep: number,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<void> {
    const db = this.read();
    db.adminMfa = {
      enabled: true,
      encryptedSecret,
      pendingEncryptedSecret: null,
      lastUsedStep,
    };
    this.pushLog(db, log);
    this.write(db);
  }

  async disableAdminMfa(log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<void> {
    const db = this.read();
    db.adminMfa = {
      enabled: false,
      encryptedSecret: null,
      pendingEncryptedSecret: null,
      lastUsedStep: 0,
    };
    this.pushLog(db, log);
    this.write(db);
  }

  async recordAdminMfaStep(step: number): Promise<void> {
    const db = this.read();
    const cur = await this.getAdminMfaConfig();
    if (step > cur.lastUsedStep) {
      db.adminMfa = { ...cur, lastUsedStep: step };
      this.write(db);
    }
  }

  async createPasswordReset(record: PasswordResetRecord): Promise<void> {
    const db = this.read();
    const now = Date.now();
    const next: Record<string, PasswordResetRecord> = {};
    for (const [k, r] of Object.entries(db.passwordResets || {})) {
      if (r && r.expiresAt > now && r.userId !== record.userId) {
        next[k] = r;
      }
    }
    next[record.tokenHash] = record;
    db.passwordResets = next;
    this.write(db);
  }

  async consumePasswordReset(tokenHash: string): Promise<PasswordResetRecord | null> {
    if (!tokenHash) return null;
    const db = this.read();
    const now = Date.now();
    const found = db.passwordResets?.[tokenHash] || null;
    if (db.passwordResets && tokenHash in db.passwordResets) {
      delete db.passwordResets[tokenHash];
      for (const [k, r] of Object.entries(db.passwordResets)) {
        if (!r || r.expiresAt <= now) delete db.passwordResets[k];
      }
      this.write(db);
    }
    if (!found || found.expiresAt <= now) return null;
    return found;
  }

  async createLoginOtp(record: LoginOtpRecord): Promise<void> {
    const db = this.read();
    const now = Date.now();
    const next: Record<string, LoginOtpRecord> = {};
    for (const [k, r] of Object.entries(db.loginOtps || {})) {
      if (r && !r.consumed && r.expiresAt > now && r.userId !== record.userId) {
        next[k] = r;
      }
    }
    next[record.id] = record;
    db.loginOtps = next;
    this.write(db);
  }

  async getLoginOtp(id: string): Promise<LoginOtpRecord | null> {
    if (!id) return null;
    const db = this.read();
    return db.loginOtps?.[id] || null;
  }

  async incrementLoginOtpAttempt(id: string): Promise<{ attempts: number; locked: boolean }> {
    const db = this.read();
    const cur = db.loginOtps?.[id];
    if (!cur) return { attempts: 5, locked: true };
    cur.attempts += 1;
    const locked = cur.attempts >= 5;
    if (locked) cur.consumed = true;
    db.loginOtps![id] = cur;
    this.write(db);
    return { attempts: cur.attempts, locked };
  }

  async updateLoginOtpForResend(
    id: string,
    newCodeHash: string,
    lastSentAt: number,
    expiresAt: number,
  ): Promise<boolean> {
    const db = this.read();
    const cur = db.loginOtps?.[id];
    if (!cur || cur.consumed) return false;
    cur.codeHash = newCodeHash;
    cur.lastSentAt = lastSentAt;
    cur.expiresAt = expiresAt;
    cur.resends += 1;
    cur.attempts = 0;
    db.loginOtps![id] = cur;
    this.write(db);
    return true;
  }

  async consumeLoginOtp(id: string): Promise<LoginOtpRecord | null> {
    if (!id) return null;
    const db = this.read();
    const now = Date.now();
    const cur = db.loginOtps?.[id];
    if (!cur || cur.consumed || cur.expiresAt <= now) return null;
    cur.consumed = true;
    db.loginOtps![id] = cur;
    this.write(db);
    return cur;
  }

  async upsertFocusArea(item: FocusArea, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    const db = this.read();
    const idx = db.focusAreas.findIndex((x) => x.id === item.id);
    if (idx >= 0) db.focusAreas[idx] = item;
    else db.focusAreas.push(item);
    this.pushLog(db, log);
    this.write(db);
    return item;
  }

  async deleteFocusArea(
    id: string,
    logBuilder: (existing: FocusArea) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    const db = this.read();
    const existing = db.focusAreas.find((x) => x.id === id) || null;
    if (!existing) return null;
    db.focusAreas = db.focusAreas.filter((x) => x.id !== id);
    this.pushLog(db, logBuilder(existing));
    this.write(db);
    return existing;
  }

  async upsertProject(item: ProjectItem, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    const db = this.read();
    const normalized = normalizeProjectRecord(item);
    const idx = db.projects.findIndex((x) => x.id === normalized.id);
    if (idx >= 0) db.projects[idx] = normalized;
    else db.projects.push(normalized);
    this.pushLog(db, log);
    this.write(db);
    return normalized;
  }

  async deleteProject(
    id: string,
    logBuilder: (existing: ProjectItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    const db = this.read();
    const existing = db.projects.find((x) => x.id === id) || null;
    if (!existing) return null;
    db.projects = db.projects.filter((x) => x.id !== id);
    this.pushLog(db, logBuilder(existing));
    this.write(db);
    return existing;
  }

  async upsertTeamMember(item: TeamMember, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    const db = this.read();
    const idx = db.team.findIndex((x) => x.id === item.id);
    if (idx >= 0) db.team[idx] = item;
    else db.team.push(item);
    this.pushLog(db, log);
    this.write(db);
    return item;
  }

  async deleteTeamMember(
    id: string,
    logBuilder: (existing: TeamMember) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    const db = this.read();
    const existing = db.team.find((x) => x.id === id) || null;
    if (!existing) return null;
    db.team = db.team.filter((x) => x.id !== id);
    this.pushLog(db, logBuilder(existing));
    this.write(db);
    return existing;
  }

  async upsertPartner(item: PartnerItem, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    const db = this.read();
    const idx = db.partners.findIndex((x) => x.id === item.id);
    if (idx >= 0) db.partners[idx] = item;
    else db.partners.push(item);
    this.pushLog(db, log);
    this.write(db);
    return item;
  }

  async deletePartner(
    id: string,
    logBuilder: (existing: PartnerItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    const db = this.read();
    const existing = db.partners.find((x) => x.id === id) || null;
    if (!existing) return null;
    db.partners = db.partners.filter((x) => x.id !== id);
    this.pushLog(db, logBuilder(existing));
    this.write(db);
    return existing;
  }

  async getVolunteerByPublicId(volunteerId: string): Promise<VolunteerRecord | null> {
    const upper = volunteerId.toUpperCase();
    return this.read().volunteers.find((v) => v.volunteer_id.toUpperCase() === upper) || null;
  }

  async getVolunteerById(id: string): Promise<VolunteerRecord | null> {
    return this.read().volunteers.find((v) => v.id === id) || null;
  }

  async getVolunteerByUserId(userId: string): Promise<VolunteerRecord | null> {
    return this.read().volunteers.find((v) => v.user_id === userId) || null;
  }

  async getVolunteerByPhotoUrl(photoUrl: string): Promise<VolunteerRecord | null> {
    return this.read().volunteers.find((v) => v.photo_url === photoUrl) || null;
  }

  async applyVolunteer(input: {
    existingUserId?: string;
    existingEmail?: string;
    newUser?: StoredUser;
    fullName: string;
    phone: string;
    normalizedPhone: string;
    city: string;
    roleTitle: string;
    motivation: string;
    photoUrl: string;
  }) {
    const db = this.read();
    if (
      input.normalizedPhone.length >= 7 &&
      db.volunteers.some((v) => normalizePhoneForMatch(v.phone) === input.normalizedPhone)
    ) {
      return {
        ok: false as const,
        status: 409,
        error:
          'A volunteer application with this phone number already exists. Please log in to check your status.',
      };
    }

    let userId = input.existingUserId || '';
    let email = input.existingEmail || '';

    if (input.newUser) {
      const lower = input.newUser.email.toLowerCase();
      if (
        db.users.some((u) => u.email.toLowerCase() === lower) ||
        db.volunteers.some((v) => v.email.toLowerCase() === lower)
      ) {
        return {
          ok: false as const,
          status: 409,
          error: 'An account or application with this email already exists. Please log in first.',
        };
      }
      db.users.push(input.newUser);
      userId = input.newUser.id;
      email = input.newUser.email;
    } else {
      if (
        db.volunteers.some(
          (v) => v.user_id === userId || v.email.toLowerCase() === email.toLowerCase(),
        )
      ) {
        return {
          ok: false as const,
          status: 409,
          error: 'A volunteer application is already linked to this account.',
        };
      }
    }

    let seq = db.nextVolunteerNumber;
    while (db.volunteers.some((v) => v.volunteer_id === formatVolunteerId(seq))) {
      seq += 1;
    }
    db.nextVolunteerNumber = seq + 1;
    const volunteerId = formatVolunteerId(seq);
    const nowIso = new Date().toISOString();

    const record: VolunteerRecord = {
      id: crypto.randomUUID(),
      volunteer_id: volunteerId,
      user_id: userId,
      email,
      full_name: input.fullName.slice(0, 120),
      phone: input.phone.slice(0, 30),
      city: input.city,
      role_title: input.roleTitle.slice(0, 100),
      motivation: input.motivation.slice(0, 1500),
      photo_url: input.photoUrl,
      status: 'Pending',
      member_since: nowIso,
      created_at: nowIso,
    };
    db.volunteers.unshift(record);
    this.write(db);
    return { ok: true as const, volunteer: record };
  }

  async updateMyVolunteer(
    userId: string,
    patch: {
      full_name: string;
      phone: string;
      city: string;
      role_title: string;
      motivation: string;
      photo_url: string;
    },
  ): Promise<VolunteerRecord | null> {
    const db = this.read();
    const vol = db.volunteers.find((v) => v.user_id === userId);
    if (!vol) return null;
    vol.full_name = patch.full_name.slice(0, 120);
    vol.phone = patch.phone.slice(0, 30);
    vol.city = ['Islamabad', 'Peshawar', 'Other'].includes(patch.city) ? patch.city : vol.city;
    vol.role_title = patch.role_title.slice(0, 100);
    vol.motivation = patch.motivation.slice(0, 1500);
    vol.photo_url = patch.photo_url;
    this.write(db);
    return vol;
  }

  async updateVolunteerStatus(
    id: string,
    status: VolunteerStatus,
    logBuilder: (vol: VolunteerRecord) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    const db = this.read();
    const vol = db.volunteers.find((v) => v.id === id);
    if (!vol) return null;
    const log = logBuilder({ ...vol });
    vol.status = status;
    this.pushLog(db, log);
    this.write(db);
    return vol;
  }

  async findRecentDuplicateInquiry(email: string, cleanMessageLower: string, withinMs: number) {
    const db = this.read();
    const lowerEmail = email.toLowerCase();
    return db.inquiries.some(
      (inq) =>
        inq.email.toLowerCase() === lowerEmail &&
        inq.message.trim().toLowerCase() === cleanMessageLower &&
        Date.now() - new Date(inq.createdAt).getTime() < withinMs,
    );
  }

  async createInquiry(inquiry: ContactInquiryItem) {
    const db = this.read();
    db.inquiries.unshift(inquiry);
    this.write(db);
  }

  async updateInquiryStatus(
    id: string,
    status: InquiryStatus,
    updatedAt: string,
    logBuilder: (inq: ContactInquiryItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    const db = this.read();
    const inq = db.inquiries.find((i) => i.id === id);
    if (!inq) return null;
    inq.status = status;
    inq.updatedAt = updatedAt;
    this.pushLog(db, logBuilder(inq));
    this.write(db);
    return inq;
  }

  async deleteInquiry(
    id: string,
    logBuilder: (inq: ContactInquiryItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    const db = this.read();
    const existing = db.inquiries.find((i) => i.id === id);
    if (!existing) return null;
    db.inquiries = db.inquiries.filter((i) => i.id !== id);
    this.pushLog(db, logBuilder(existing));
    this.write(db);
    return existing;
  }

  async getActivityLogs() {
    return this.read().activityLogs;
  }

  async appendActivityLog(entry: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    const db = this.read();
    this.pushLog(db, entry);
    this.write(db);
  }

  async registerMediaAsset(asset: MediaAssetRecord) {
    const db = this.read();
    const idx = db.mediaAssets.findIndex((m) => m.id === asset.id || m.fileId === asset.fileId);
    if (idx >= 0) db.mediaAssets[idx] = asset;
    else db.mediaAssets.unshift(asset);
    this.write(db);
  }

  async getMediaAssetById(id: string) {
    return this.read().mediaAssets.find((m) => m.id === id) || null;
  }

  async findMediaAssetByUrlOrFileId(urlOrFileId: string) {
    return (
      this.read().mediaAssets.find(
        (m) => m.url === urlOrFileId || m.fileId === urlOrFileId || m.id === urlOrFileId,
      ) || null
    );
  }

  async listMediaAssets() {
    return this.read().mediaAssets;
  }

  async deleteMediaAssetRecord(id: string) {
    const db = this.read();
    db.mediaAssets = db.mediaAssets.filter((m) => m.id !== id);
    this.write(db);
  }

  async isRateLimited(key: string, maxRequests: number, windowMs: number): Promise<boolean> {
    const db = this.read();
    const now = Date.now();
    // Periodically prune stale rate-limit records older than 24h without lockouts
    for (const [k, rec] of Object.entries(db.rateLimits)) {
      if (
        k !== key &&
        rec &&
        rec.lockedUntil <= now &&
        now - (rec.updatedAt || 0) > 24 * 60 * 60 * 1000
      ) {
        delete db.rateLimits[k];
      }
    }
    const existing = db.rateLimits[key];
    const recent = (existing?.timestamps || []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      db.rateLimits[key] = {
        key,
        failures: existing?.failures || 0,
        firstFailureAt: existing?.firstFailureAt || 0,
        lockedUntil: existing?.lockedUntil || 0,
        timestamps: recent,
        updatedAt: now,
      };
      this.write(db);
      return true;
    }
    recent.push(now);
    db.rateLimits[key] = {
      key,
      failures: existing?.failures || 0,
      firstFailureAt: existing?.firstFailureAt || 0,
      lockedUntil: existing?.lockedUntil || 0,
      timestamps: recent,
      updatedAt: now,
    };
    this.write(db);
    return false;
  }

  async consumeTokenBucket(
    key: string,
    maxTokens = DEFAULT_TOKEN_BUCKET_CAPACITY,
    refillIntervalMs = DEFAULT_TOKEN_BUCKET_REFILL_MS,
  ): Promise<TokenBucketResult> {
    const db = this.read();
    if (!db.tokenBuckets) db.tokenBuckets = {};
    const now = Date.now();
    // Periodically prune stale full buckets older than 24h
    for (const [k, b] of Object.entries(db.tokenBuckets)) {
      if (k !== key && b && now - (b.updatedAt || 0) > 24 * 60 * 60 * 1000) {
        delete db.tokenBuckets[k];
      }
    }
    const refillRatePerSec = 1 / Math.max(0.001, refillIntervalMs / 1000);
    const existing = db.tokenBuckets[key];
    let tokens = maxTokens;
    if (existing) {
      const elapsedSec = Math.max(0, (now - (existing.lastRefillAt || now)) / 1000);
      tokens = Math.min(maxTokens, existing.tokens + elapsedSec * refillRatePerSec);
    }

    if (tokens < 1) {
      const needed = 1 - tokens;
      const retryAfterSeconds = Math.max(1, Math.ceil(needed / refillRatePerSec));
      db.tokenBuckets[key] = {
        key,
        tokens,
        maxTokens,
        refillRatePerSec,
        lastRefillAt: now,
        updatedAt: now,
      };
      this.write(db);
      return {
        allowed: false,
        tokensRemaining: 0,
        retryAfterSeconds,
        maxTokens,
      };
    }

    const nextTokens = Math.max(0, tokens - 1);
    db.tokenBuckets[key] = {
      key,
      tokens: nextTokens,
      maxTokens,
      refillRatePerSec,
      lastRefillAt: now,
      updatedAt: now,
    };
    this.write(db);
    return {
      allowed: true,
      tokensRemaining: Math.floor(nextTokens),
      retryAfterSeconds: 0,
      maxTokens,
    };
  }

  async getLoginLockoutStatus(key: string): Promise<LockoutStatus> {
    const db = this.read();
    const now = Date.now();
    const entry = db.rateLimits[key];
    if (!entry) {
      return {
        locked: false,
        retryAfterSeconds: 0,
        remainingAttempts: MAX_FAILED_ATTEMPTS,
        failures: 0,
        captchaRequired: false,
      };
    }
    const lastActiveAt = entry.updatedAt || entry.firstFailureAt || 0;
    if (lastActiveAt > 0 && entry.lockedUntil <= now && now - lastActiveAt > LOCKOUT_WINDOW_MS) {
      delete db.rateLimits[key];
      this.write(db);
      return {
        locked: false,
        retryAfterSeconds: 0,
        remainingAttempts: MAX_FAILED_ATTEMPTS,
        failures: 0,
        captchaRequired: false,
      };
    }
    const failures = entry.failures || 0;
    if (entry.lockedUntil > now) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
        remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures),
        failures,
        captchaRequired: failures >= CAPTCHA_TRIGGER_FAILURES,
      };
    }
    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures),
      failures,
      captchaRequired: failures >= CAPTCHA_TRIGGER_FAILURES,
    };
  }

  async recordFailedLoginAttempt(key: string): Promise<LockoutStatus> {
    const db = this.read();
    const now = Date.now();
    const prev = db.rateLimits[key];
    const lastActiveAt = prev ? prev.updatedAt || prev.firstFailureAt || 0 : 0;
    const resetWindow = !prev || lastActiveAt === 0 || now - lastActiveAt > LOCKOUT_WINDOW_MS;
    const failures = resetWindow ? 1 : prev.failures + 1;
    const backoffSeconds = computeBackoffSeconds(failures);
    const entry: RateLimitRecord = {
      key,
      failures,
      firstFailureAt: resetWindow ? now : prev.firstFailureAt,
      lockedUntil: now + backoffSeconds * 1000,
      timestamps: prev?.timestamps || [],
      updatedAt: now,
    };
    db.rateLimits[key] = entry;
    this.write(db);
    return {
      locked: true,
      retryAfterSeconds: backoffSeconds,
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures),
      failures,
      captchaRequired: failures >= CAPTCHA_TRIGGER_FAILURES,
    };
  }

  async clearLoginLockout(key: string): Promise<void> {
    const db = this.read();
    if (db.rateLimits[key]) {
      delete db.rateLimits[key];
      this.write(db);
    }
  }

  async claimVolunteerNotification(
    volunteerId: string,
  ): Promise<{ claimed: boolean; reason?: 'already_sent' | 'in_flight' }> {
    const db = this.read();
    if (!db.volunteerNotifications) db.volunteerNotifications = {};
    const existing = db.volunteerNotifications[volunteerId];
    if (existing?.status === 'sent') {
      return { claimed: false, reason: 'already_sent' };
    }
    if (
      existing?.status === 'pending' &&
      Date.now() - new Date(existing.lastAttemptAt).getTime() < 60_000
    ) {
      return { claimed: false, reason: 'in_flight' };
    }
    db.volunteerNotifications[volunteerId] = {
      volunteerId,
      status: 'pending',
      attempts: (existing?.attempts || 0) + 1,
      lastAttemptAt: new Date().toISOString(),
    };
    this.write(db);
    return { claimed: true };
  }

  async completeVolunteerNotification(
    volunteerId: string,
    result: { status: 'sent' | 'failed'; sentAt?: string; messageId?: string; error?: string },
  ): Promise<void> {
    const db = this.read();
    if (!db.volunteerNotifications) db.volunteerNotifications = {};
    const existing = db.volunteerNotifications[volunteerId];
    db.volunteerNotifications[volunteerId] = {
      volunteerId,
      status: result.status,
      attempts: existing?.attempts || 1,
      lastAttemptAt: existing?.lastAttemptAt || new Date().toISOString(),
      sentAt: result.status === 'sent' ? result.sentAt || new Date().toISOString() : undefined,
      messageId: result.status === 'sent' ? result.messageId : undefined,
      error: result.status === 'failed' ? (result.error || 'Delivery failed').slice(0, 500) : undefined,
    };
    this.write(db);
  }

  async exportFullState() {
    const db = this.read();
    return {
      settings: db.settings,
      focusAreas: db.focusAreas,
      projects: db.projects,
      team: db.team,
      partners: db.partners,
      volunteers: db.volunteers,
      nextVolunteerNumber: db.nextVolunteerNumber,
      inquiries: db.inquiries,
      activityLogs: db.activityLogs,
      mediaAssets: db.mediaAssets,
      users: db.users,
      adminPasscodeOverrideHash: db.adminPasscodeOverrideHash || null,
      tokenValidAfter: db.tokenValidAfter || 0,
    };
  }

  async savePreRestoreSnapshot(label: string): Promise<string> {
    this.ensureTargetDirs();
    const db = this.read();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `pre-restore-${label}-${stamp}-${crypto.randomBytes(3).toString('hex')}.json`;
    const target = path.resolve(this.backupsDir, filename);
    if (target.startsWith(this.backupsDir + path.sep)) {
      fs.writeFileSync(target, JSON.stringify(db, null, 2), 'utf8');
    }
    return filename;
  }

  async restoreFromBackup(
    input: RestoreInput,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    const db = this.read();
    let accountsRequiringReset = 0;

    let nextUsers = db.users;
    if (Array.isArray(input.users)) {
      nextUsers = input.users;
    } else if (input.markExistingUnlinkedReset) {
      // Flag any existing matching volunteer accounts or note unlinked records cleanly
      const linkedUserIds = new Set(db.users.map((u) => u.id));
      accountsRequiringReset = input.volunteers.filter((v) => !linkedUserIds.has(v.user_id)).length;
    }

    const nextDb: DatabaseState = {
      ...db,
      settings: input.settings,
      focusAreas: input.focusAreas,
      projects: input.projects,
      team: input.team,
      partners: input.partners,
      volunteers: input.volunteers,
      nextVolunteerNumber: input.nextVolunteerNumber,
      inquiries: input.inquiries,
      activityLogs: input.activityLogs,
      mediaAssets: Array.isArray(input.mediaAssets) ? input.mediaAssets : db.mediaAssets,
      users: nextUsers,
      adminPasscodeOverrideHash:
        input.adminPasscodeOverrideHash !== undefined
          ? input.adminPasscodeOverrideHash
          : db.adminPasscodeOverrideHash,
      tokenValidAfter:
        input.tokenValidAfter !== undefined ? input.tokenValidAfter : db.tokenValidAfter,
      restoreInProgress: false,
    };
    this.pushLog(nextDb, log);
    this.write(nextDb);
    return {
      counts: {
        volunteers: nextDb.volunteers.length,
        inquiries: nextDb.inquiries.length,
        projects: nextDb.projects.length,
      },
      accountsRequiringReset,
    };
  }
}

export function buildPostgresSslConfig(databaseUrl: string):
  | {
      rejectUnauthorized: boolean;
      ca?: string;
    }
  | undefined {
  const isProd = process.env.NODE_ENV === 'production' || process.env.CONTEXT === 'production';
  const sslModeEnv = (process.env.PGSSLMODE || '').trim().toLowerCase();
  const needsSsl =
    /neon\.tech|supabase\.co|sslmode=(require|verify-ca|verify-full)/i.test(databaseUrl) ||
    sslModeEnv === 'require' ||
    sslModeEnv === 'verify-ca' ||
    sslModeEnv === 'verify-full' ||
    (isProd && Boolean(databaseUrl) && !/sslmode=disable/i.test(databaseUrl));

  if (!needsSsl) return undefined;

  let ca: string | undefined;
  const inlineCa = process.env.DATABASE_CA_CERT?.trim();
  const caPath = process.env.PGSSLROOTCERT?.trim();
  if (inlineCa) {
    ca = inlineCa.replace(/\\n/g, '\n');
  } else if (caPath && fs.existsSync(caPath)) {
    ca = fs.readFileSync(caPath, 'utf8');
  }

  const allowSelfSignedInDev =
    !isProd && process.env.PGSSL_ALLOW_SELF_SIGNED === 'true';

  return {
    rejectUnauthorized: !allowSelfSignedInDev,
    ...(ca ? { ca } : {}),
  };
}

class PostgresRepository implements DataRepository {
  readonly kind = 'postgres' as const;
  private pool: Pool;
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private publicSiteCache: { data: SiteData; expiresAt: number } | null = null;
  private publicSiteInFlight: Promise<SiteData> | null = null;
  private static readonly PUBLIC_SITE_CACHE_TTL_MS = 60_000;

  private invalidatePublicSiteCache(): void {
    this.publicSiteCache = null;
    this.publicSiteInFlight = null;
  }

  constructor(databaseUrl: string) {
    const ssl = buildPostgresSslConfig(databaseUrl);
    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 5,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 8000,
      ssl,
    });
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (!this.initPromise) {
      this.initPromise = this.runInit();
    }
    return this.initPromise;
  }

  private async runInit(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(SCHEMA_SQL);
      await client.query('BEGIN');
      const stateRes = await client.query('SELECT id FROM app_state WHERE id = 1');
      if (stateRes.rowCount === 0) {
        await client.query(
          `INSERT INTO app_state (id, settings, next_volunteer_number, token_valid_after, restore_in_progress)
           VALUES (1, $1::jsonb, 1, 0, FALSE)`,
          [JSON.stringify(DEFAULT_SETTINGS)],
        );
      } else {
        await client.query(
          `UPDATE app_state
           SET settings = settings || $1::jsonb,
               updated_at = NOW()
           WHERE id = 1
             AND settings->>'donation_bank' = $2
             AND settings->>'donation_account_title' = $3
             AND settings->>'donation_iban' = $4`,
          [
            JSON.stringify({
              donation_bank: DEFAULT_SETTINGS.donation_bank,
              donation_account_title: DEFAULT_SETTINGS.donation_account_title,
              donation_iban: DEFAULT_SETTINGS.donation_iban,
            }),
            'Bank of Punjab (BOP)',
            'Helping Hands Foundation',
            'Bk31bpun6020331374900010',
          ],
        );
        await client.query(
          `UPDATE app_state
           SET settings = settings
             || CASE
                  WHEN COALESCE(settings->>'instagram_url', '') IN ('', $1)
                    THEN jsonb_build_object('instagram_url', $2::text)
                  ELSE '{}'::jsonb
                END
             || CASE
                  WHEN COALESCE(settings->>'facebook_url', '') IN ('', $3)
                    THEN jsonb_build_object('facebook_url', $4::text)
                  ELSE '{}'::jsonb
                END
             || CASE
                  WHEN COALESCE(settings->>'linkedin_url', '') IN ('', $5)
                    THEN jsonb_build_object('linkedin_url', $6::text)
                  ELSE '{}'::jsonb
                END,
               updated_at = NOW()
           WHERE id = 1
             AND (
               COALESCE(settings->>'instagram_url', '') IN ('', $1)
               OR COALESCE(settings->>'facebook_url', '') IN ('', $3)
               OR COALESCE(settings->>'linkedin_url', '') IN ('', $5)
             )`,
          [
            'https://www.instagram.com/helpinghandsislamabad?avpt=amd3dGI1Zmp2eWFx',
            DEFAULT_SETTINGS.instagram_url,
            'https://www.facebook.com/share/p/1HWh4n9qCF/',
            DEFAULT_SETTINGS.facebook_url,
            'https://www.linkedin.com',
            DEFAULT_SETTINGS.linkedin_url,
          ],
        );
      }

      const faCount = await client.query('SELECT COUNT(*)::int AS c FROM focus_areas');
      if (faCount.rows[0].c === 0) {
        for (const f of DEFAULT_FOCUS_AREAS) {
          await client.query(
            `INSERT INTO focus_areas (id, title, description, icon, image_url, status, display_order, active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
            [f.id, f.title, f.description, f.icon, f.image_url, f.status, f.display_order, f.active],
          );
        }
      }

      const projCount = await client.query('SELECT COUNT(*)::int AS c FROM projects');
      if (projCount.rows[0].c === 0) {
        for (const rawProject of DEFAULT_PROJECTS) {
          const p = normalizeProjectRecord(rawProject);
          await client.query(
            `INSERT INTO projects (id, title, category, status, location, period, summary, description, image_url, gallery_images, funded, display_order, active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13) ON CONFLICT (id) DO NOTHING`,
            [
              p.id,
              p.title,
              p.category,
              p.status,
              p.location,
              p.period,
              p.summary,
              p.description,
              p.image_url,
              JSON.stringify(p.gallery_images ?? []),
              p.funded ?? null,
              p.display_order,
              p.active,
            ],
          );
        }
      }

      const teamCount = await client.query('SELECT COUNT(*)::int AS c FROM team_members');
      if (teamCount.rows[0].c === 0) {
        for (const t of DEFAULT_TEAM) {
          await client.query(
            `INSERT INTO team_members (id, name, role, category, photo_url, bio, email, linkedin, location, display_order, active)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (id) DO NOTHING`,
            [
              t.id,
              t.name,
              t.role,
              t.category,
              t.photo_url,
              t.bio,
              t.email ?? null,
              t.linkedin ?? null,
              t.location,
              t.display_order,
              t.active,
            ],
          );
        }
      }

      const partnerCount = await client.query('SELECT COUNT(*)::int AS c FROM partners');
      if (partnerCount.rows[0].c === 0) {
        for (const p of DEFAULT_PARTNERS) {
          await client.query(
            `INSERT INTO partners (id, name, logo_url, website_url, display_order, active)
             VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
            [p.id, p.name, p.logo_url ?? null, p.website_url ?? null, p.display_order, p.active],
          );
        }
      }
      await client.query('COMMIT');
      this.initialized = true;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      this.initPromise = null;
      throw err;
    } finally {
      client.release();
    }
  }

  private mapVolunteerRow(r: Record<string, unknown>): VolunteerRecord {
    return {
      id: String(r.id),
      volunteer_id: String(r.volunteer_id),
      user_id: String(r.user_id),
      email: String(r.email),
      full_name: String(r.full_name),
      phone: String(r.phone),
      city: String(r.city),
      role_title: String(r.role_title),
      motivation: String(r.motivation),
      photo_url: String(r.photo_url || ''),
      status: r.status as VolunteerStatus,
      member_since:
        r.member_since instanceof Date ? r.member_since.toISOString() : String(r.member_since),
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    };
  }

  private mapProjectRow(r: Record<string, unknown>): ProjectItem {
    const gallery = normalizeProjectGallery(r.image_url, r.gallery_images, {
      promoteUnknownCover: true,
    });
    return {
      id: String(r.id),
      title: String(r.title || ''),
      category: String(r.category || 'Community Support'),
      status: String(r.status || 'Ongoing'),
      location: String(r.location || ''),
      period: String(r.period || ''),
      summary: String(r.summary || ''),
      description: String(r.description || ''),
      image_url: gallery.image_url,
      gallery_images: gallery.gallery_images,
      funded:
        r.funded === null || r.funded === undefined ? null : Number(r.funded),
      display_order: Number(r.display_order ?? 0),
      active: Boolean(r.active),
    };
  }

  private mapInquiryRow(r: Record<string, unknown>): ContactInquiryItem {
    return {
      id: String(r.id),
      name: String(r.name),
      email: String(r.email),
      subject: String(r.subject),
      message: String(r.message),
      status: r.status as InquiryStatus,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      updatedAt: r.updated_at
        ? r.updated_at instanceof Date
          ? r.updated_at.toISOString()
          : String(r.updated_at)
        : undefined,
    };
  }

  private mapMediaRow(r: Record<string, unknown>): MediaAssetRecord {
    return {
      id: String(r.id),
      fileId: String(r.file_id),
      provider: (r.provider as 'imagekit' | 'local') || 'imagekit',
      url: String(r.url),
      providerPath: String(r.provider_path || ''),
      originalName: String(r.original_name || ''),
      mimeType: String(r.mime_type),
      byteSize: Number(r.byte_size),
      sha256: String(r.sha256 || ''),
      visibility: (r.visibility as 'public' | 'private_volunteer') || 'public',
      ownerUserId: r.owner_user_id ? String(r.owner_user_id) : null,
      entityType: r.entity_type ? String(r.entity_type) : null,
      entityId: r.entity_id ? String(r.entity_id) : null,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    };
  }

  private async insertActivityLog(
    querier: { query: (sql: string, params?: unknown[]) => Promise<unknown> },
    entry: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await querier.query(
      `INSERT INTO activity_logs (id, actor_email, action, category, target, details, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        crypto.randomUUID(),
        entry.actorEmail,
        entry.action,
        entry.category,
        entry.target,
        entry.details ?? null,
        new Date().toISOString(),
      ],
    );
  }

  async getPublicSiteData(): Promise<SiteData> {
    const now = Date.now();
    if (this.publicSiteCache && this.publicSiteCache.expiresAt > now) {
      return this.publicSiteCache.data;
    }
    if (this.publicSiteInFlight) {
      return this.publicSiteInFlight;
    }
    const req = (async (): Promise<SiteData> => {
      await this.init();
      const [stateRes, faRes, projRes, teamRes, partnerRes] = await Promise.all([
        this.pool.query('SELECT settings FROM app_state WHERE id = 1'),
        this.pool.query(
          'SELECT * FROM focus_areas WHERE active = TRUE ORDER BY display_order ASC',
        ),
        this.pool.query('SELECT * FROM projects WHERE active = TRUE ORDER BY display_order ASC'),
        this.pool.query(
          'SELECT * FROM team_members WHERE active = TRUE ORDER BY display_order ASC',
        ),
        this.pool.query('SELECT * FROM partners WHERE active = TRUE ORDER BY display_order ASC'),
      ]);
      const data: SiteData = {
        settings: { ...DEFAULT_SETTINGS, ...(stateRes.rows[0]?.settings || {}) },
        focusAreas: faRes.rows,
        projects: projRes.rows.map((r) => this.mapProjectRow(r)),
        team: teamRes.rows,
        partners: partnerRes.rows,
      };
      this.publicSiteCache = {
        data,
        expiresAt: Date.now() + PostgresRepository.PUBLIC_SITE_CACHE_TTL_MS,
      };
      return data;
    })().finally(() => {
      if (this.publicSiteInFlight === req) {
        this.publicSiteInFlight = null;
      }
    });
    this.publicSiteInFlight = req;
    return req;
  }

  async getAdminDashboardData() {
    await this.init();
    const [stateRes, faRes, projRes, teamRes, partnerRes, volRes, inqRes, logRes, mediaRes] =
      await Promise.all([
        this.pool.query('SELECT settings FROM app_state WHERE id = 1'),
        this.pool.query('SELECT * FROM focus_areas ORDER BY display_order ASC'),
        this.pool.query('SELECT * FROM projects ORDER BY display_order ASC'),
        this.pool.query('SELECT * FROM team_members ORDER BY display_order ASC'),
        this.pool.query('SELECT * FROM partners ORDER BY display_order ASC'),
        this.pool.query('SELECT * FROM volunteers ORDER BY created_at DESC'),
        this.pool.query('SELECT * FROM inquiries ORDER BY created_at DESC'),
        this.pool.query('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 500'),
        this.pool.query('SELECT * FROM media_assets ORDER BY created_at DESC'),
      ]);
    return {
      settings: { ...DEFAULT_SETTINGS, ...(stateRes.rows[0]?.settings || {}) },
      focusAreas: faRes.rows,
      projects: projRes.rows.map((r) => this.mapProjectRow(r)),
      team: teamRes.rows,
      partners: partnerRes.rows,
      volunteers: volRes.rows.map((r) => this.mapVolunteerRow(r)),
      inquiries: inqRes.rows.map((r) => this.mapInquiryRow(r)),
      activityLogs: logRes.rows.map((r) => ({
        id: String(r.id),
        actorEmail: String(r.actor_email),
        action: String(r.action),
        category: r.category,
        target: String(r.target),
        details: r.details ? String(r.details) : undefined,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      })),
      mediaAssets: mediaRes.rows.map((r) => this.mapMediaRow(r)),
    };
  }

  async getSettings(): Promise<SiteSettings> {
    await this.init();
    const res = await this.pool.query('SELECT settings FROM app_state WHERE id = 1');
    return { ...DEFAULT_SETTINGS, ...(res.rows[0]?.settings || {}) };
  }

  async updateSettings(
    settings: SiteSettings,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<SiteSettings> {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE app_state SET settings = $1::jsonb, updated_at = NOW() WHERE id = 1',
        [JSON.stringify(settings)],
      );
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return settings;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async getAuthConfig() {
    await this.init();
    const [stateRes, adminRes] = await Promise.all([
      this.pool.query(
        'SELECT admin_passcode_override_hash, token_valid_after FROM app_state WHERE id = 1',
      ),
      this.pool.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1"),
    ]);
    return {
      adminPasscodeOverrideHash: stateRes.rows[0]?.admin_passcode_override_hash || null,
      tokenValidAfter: Number(stateRes.rows[0]?.token_valid_after || 0),
      hasAdminUser: (adminRes.rowCount || 0) > 0,
    };
  }

  async isRestoreInProgress(): Promise<boolean> {
    await this.init();
    const res = await this.pool.query('SELECT restore_in_progress FROM app_state WHERE id = 1');
    return Boolean(res.rows[0]?.restore_in_progress);
  }

  async setRestoreInProgress(value: boolean): Promise<void> {
    await this.init();
    await this.pool.query(
      'UPDATE app_state SET restore_in_progress = $1, updated_at = NOW() WHERE id = 1',
      [value],
    );
  }

  private mapUserRow(r: Record<string, unknown>): StoredUser {
    return {
      id: String(r.id),
      email: String(r.email),
      passwordHash: String(r.password_hash),
      role: r.role as 'volunteer' | 'admin',
      mustResetPassword: Boolean(r.must_reset_password),
      tokenValidAfter: Number(r.token_valid_after || 0),
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    };
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    await this.init();
    const res = await this.pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [
      email,
    ]);
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  async getUserById(id: string): Promise<StoredUser | null> {
    await this.init();
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? this.mapUserRow(res.rows[0]) : null;
  }

  async createUser(user: StoredUser): Promise<StoredUser> {
    await this.init();
    await this.pool.query(
      `INSERT INTO users (id, email, password_hash, role, must_reset_password, token_valid_after, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        user.id,
        user.email.toLowerCase(),
        user.passwordHash,
        user.role,
        Boolean(user.mustResetPassword),
        Number(user.tokenValidAfter || 0),
        user.createdAt,
      ],
    );
    return user;
  }

  async updateUserPasswordHash(
    userId: string,
    passwordHash: string,
    clearMustReset = true,
    rotatedAt?: number,
  ): Promise<void> {
    await this.init();
    await this.pool.query(
      `UPDATE users
       SET password_hash = $1,
           must_reset_password = CASE WHEN $2 THEN FALSE ELSE must_reset_password END,
           token_valid_after = CASE WHEN $4::bigint > 0 THEN GREATEST(token_valid_after, $4::bigint) ELSE token_valid_after END
       WHERE id = $3`,
      [passwordHash, clearMustReset, userId, Number(rotatedAt || 0)],
    );
  }

  async claimAdmin(
    email: string,
    passwordHash: string,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<StoredUser> {
    await this.init();
    const lower = email.toLowerCase();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query(
        'SELECT * FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
        [lower],
      );
      let user: StoredUser;
      if (existing.rows[0]) {
        await client.query(
          `UPDATE users SET role = 'admin', password_hash = $1, must_reset_password = FALSE WHERE id = $2`,
          [passwordHash, existing.rows[0].id],
        );
        user = {
          ...this.mapUserRow(existing.rows[0]),
          role: 'admin',
          passwordHash,
          mustResetPassword: false,
        };
      } else {
        user = {
          id: crypto.randomUUID(),
          email: lower,
          passwordHash,
          role: 'admin',
          tokenValidAfter: 0,
          createdAt: new Date().toISOString(),
        };
        await client.query(
          `INSERT INTO users (id, email, password_hash, role, must_reset_password, token_valid_after, created_at)
           VALUES ($1, $2, $3, 'admin', FALSE, 0, $4)`,
          [user.id, user.email, user.passwordHash, user.createdAt],
        );
      }
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
      return user;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async setAdminPasscodeOverride(
    userId: string,
    newHash: string,
    rotatedAt: number,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<void> {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (userId === 'env-admin') {
        await client.query(
          'UPDATE app_state SET admin_passcode_override_hash = $1, token_valid_after = $2, updated_at = NOW() WHERE id = 1',
          [newHash, rotatedAt],
        );
      } else {
        await client.query(
          "UPDATE users SET password_hash = $1, must_reset_password = FALSE, token_valid_after = $3 WHERE id = $2 AND role = 'admin'",
          [newHash, userId, rotatedAt],
        );
        await client.query(
          `UPDATE app_state
           SET token_valid_after = $1,
               admin_passcode_override_hash = CASE WHEN admin_passcode_override_hash IS NOT NULL THEN $2 ELSE NULL END,
               updated_at = NOW()
           WHERE id = 1`,
          [rotatedAt, newHash],
        );
      }
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async isTokenRevoked(jti: string): Promise<boolean> {
    if (!jti) return false;
    await this.init();
    const res = await this.pool.query(
      'SELECT expires_at FROM revoked_tokens WHERE jti = $1 AND expires_at > $2 LIMIT 1',
      [jti, Date.now()],
    );
    return (res.rowCount || 0) > 0;
  }

  async revokeToken(jti: string, expiresAt: number): Promise<void> {
    if (!jti || !Number.isFinite(expiresAt)) return;
    await this.init();
    const now = Date.now();
    await this.pool.query('DELETE FROM revoked_tokens WHERE expires_at <= $1', [now]);
    if (expiresAt > now) {
      await this.pool.query(
        `INSERT INTO revoked_tokens (jti, expires_at) VALUES ($1, $2)
         ON CONFLICT (jti) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
        [jti, expiresAt],
      );
    }
  }

  async getAdminMfaConfig(): Promise<AdminMfaConfig> {
    await this.init();
    const res = await this.pool.query(
      'SELECT admin_mfa_enabled, admin_mfa_secret, admin_mfa_pending_secret, admin_mfa_last_step FROM app_state WHERE id = 1',
    );
    const row = res.rows[0];
    return {
      enabled: Boolean(row?.admin_mfa_enabled),
      encryptedSecret: row?.admin_mfa_secret ? String(row.admin_mfa_secret) : null,
      pendingEncryptedSecret: row?.admin_mfa_pending_secret
        ? String(row.admin_mfa_pending_secret)
        : null,
      lastUsedStep: Number(row?.admin_mfa_last_step || 0),
    };
  }

  async setPendingAdminMfaSecret(encryptedSecret: string | null): Promise<void> {
    await this.init();
    await this.pool.query(
      'UPDATE app_state SET admin_mfa_pending_secret = $1, updated_at = NOW() WHERE id = 1',
      [encryptedSecret],
    );
  }

  async enableAdminMfa(
    encryptedSecret: string,
    lastUsedStep: number,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ): Promise<void> {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE app_state
         SET admin_mfa_enabled = TRUE,
             admin_mfa_secret = $1,
             admin_mfa_pending_secret = NULL,
             admin_mfa_last_step = $2,
             updated_at = NOW()
         WHERE id = 1`,
        [encryptedSecret, lastUsedStep],
      );
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async disableAdminMfa(log: Omit<ActivityLogEntry, 'id' | 'createdAt'>): Promise<void> {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE app_state
         SET admin_mfa_enabled = FALSE,
             admin_mfa_secret = NULL,
             admin_mfa_pending_secret = NULL,
             admin_mfa_last_step = 0,
             updated_at = NOW()
         WHERE id = 1`,
      );
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async recordAdminMfaStep(step: number): Promise<void> {
    await this.init();
    await this.pool.query(
      'UPDATE app_state SET admin_mfa_last_step = GREATEST(admin_mfa_last_step, $1) WHERE id = 1',
      [step],
    );
  }

  async createPasswordReset(record: PasswordResetRecord): Promise<void> {
    await this.init();
    const now = Date.now();
    await this.pool.query('DELETE FROM password_resets WHERE expires_at <= $1 OR user_id = $2', [
      now,
      record.userId,
    ]);
    await this.pool.query(
      `INSERT INTO password_resets (token_hash, user_id, email, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [record.tokenHash, record.userId, record.email, record.expiresAt, record.createdAt],
    );
  }

  async consumePasswordReset(tokenHash: string): Promise<PasswordResetRecord | null> {
    if (!tokenHash) return null;
    await this.init();
    const now = Date.now();
    const res = await this.pool.query(
      'DELETE FROM password_resets WHERE token_hash = $1 RETURNING *',
      [tokenHash],
    );
    await this.pool.query('DELETE FROM password_resets WHERE expires_at <= $1', [now]);
    const row = res.rows[0];
    if (!row) return null;
    const expiresAt = Number(row.expires_at);
    if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
    return {
      tokenHash: String(row.token_hash),
      userId: String(row.user_id),
      email: String(row.email),
      expiresAt,
      createdAt: Number(row.created_at),
    };
  }

  async createLoginOtp(record: LoginOtpRecord): Promise<void> {
    await this.init();
    const now = Date.now();
    await this.pool.query('DELETE FROM login_otps WHERE expires_at <= $1 OR user_id = $2', [
      now,
      record.userId,
    ]);
    await this.pool.query(
      `INSERT INTO login_otps (id, user_id, email, code_hash, attempts, resends, last_sent_at, expires_at, consumed, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        record.id,
        record.userId,
        record.email,
        record.codeHash,
        record.attempts,
        record.resends,
        record.lastSentAt,
        record.expiresAt,
        record.consumed,
        record.createdAt,
      ],
    );
  }

  async getLoginOtp(id: string): Promise<LoginOtpRecord | null> {
    if (!id) return null;
    await this.init();
    const res = await this.pool.query('SELECT * FROM login_otps WHERE id = $1', [id]);
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      userId: String(row.user_id),
      email: String(row.email),
      codeHash: String(row.code_hash),
      attempts: Number(row.attempts || 0),
      resends: Number(row.resends || 0),
      lastSentAt: Number(row.last_sent_at),
      expiresAt: Number(row.expires_at),
      consumed: Boolean(row.consumed),
      createdAt: Number(row.created_at),
    };
  }

  async incrementLoginOtpAttempt(id: string): Promise<{ attempts: number; locked: boolean }> {
    await this.init();
    const res = await this.pool.query(
      `UPDATE login_otps
       SET attempts = attempts + 1,
           consumed = CASE WHEN attempts + 1 >= 5 THEN TRUE ELSE consumed END
       WHERE id = $1
       RETURNING attempts, consumed`,
      [id],
    );
    const row = res.rows[0];
    if (!row) return { attempts: 5, locked: true };
    const attempts = Number(row.attempts || 0);
    return { attempts, locked: Boolean(row.consumed) || attempts >= 5 };
  }

  async updateLoginOtpForResend(
    id: string,
    newCodeHash: string,
    lastSentAt: number,
    expiresAt: number,
  ): Promise<boolean> {
    await this.init();
    const res = await this.pool.query(
      `UPDATE login_otps
       SET code_hash = $2,
           last_sent_at = $3,
           expires_at = $4,
           resends = resends + 1,
           attempts = 0
       WHERE id = $1 AND consumed = FALSE`,
      [id, newCodeHash, lastSentAt, expiresAt],
    );
    return (res.rowCount || 0) > 0;
  }

  async consumeLoginOtp(id: string): Promise<LoginOtpRecord | null> {
    if (!id) return null;
    await this.init();
    const now = Date.now();
    const res = await this.pool.query(
      `UPDATE login_otps
       SET consumed = TRUE
       WHERE id = $1 AND consumed = FALSE AND expires_at > $2
       RETURNING *`,
      [id, now],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: String(row.id),
      userId: String(row.user_id),
      email: String(row.email),
      codeHash: String(row.code_hash),
      attempts: Number(row.attempts || 0),
      resends: Number(row.resends || 0),
      lastSentAt: Number(row.last_sent_at),
      expiresAt: Number(row.expires_at),
      consumed: true,
      createdAt: Number(row.created_at),
    };
  }

  async upsertFocusArea(item: FocusArea, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO focus_areas (id, title, description, icon, image_url, status, display_order, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title, description = EXCLUDED.description, icon = EXCLUDED.icon,
           image_url = EXCLUDED.image_url, status = EXCLUDED.status,
           display_order = EXCLUDED.display_order, active = EXCLUDED.active`,
        [
          item.id,
          item.title,
          item.description,
          item.icon,
          item.image_url,
          item.status,
          item.display_order,
          item.active,
        ],
      );
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return item;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteFocusArea(
    id: string,
    logBuilder: (existing: FocusArea) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query('DELETE FROM focus_areas WHERE id = $1 RETURNING *', [id]);
      if (!res.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const existing = res.rows[0] as FocusArea;
      await this.insertActivityLog(client, logBuilder(existing));
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return existing;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async upsertProject(item: ProjectItem, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    await this.init();
    const normalized = normalizeProjectRecord(item);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO projects (id, title, category, status, location, period, summary, description, image_url, gallery_images, funded, display_order, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title, category = EXCLUDED.category, status = EXCLUDED.status,
           location = EXCLUDED.location, period = EXCLUDED.period, summary = EXCLUDED.summary,
           description = EXCLUDED.description, image_url = EXCLUDED.image_url,
           gallery_images = EXCLUDED.gallery_images,
           funded = EXCLUDED.funded, display_order = EXCLUDED.display_order, active = EXCLUDED.active`,
        [
          normalized.id,
          normalized.title,
          normalized.category,
          normalized.status,
          normalized.location,
          normalized.period,
          normalized.summary,
          normalized.description,
          normalized.image_url,
          JSON.stringify(normalized.gallery_images ?? []),
          normalized.funded ?? null,
          normalized.display_order,
          normalized.active,
        ],
      );
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return normalized;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteProject(
    id: string,
    logBuilder: (existing: ProjectItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query('DELETE FROM projects WHERE id = $1 RETURNING *', [id]);
      if (!res.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const existing = this.mapProjectRow(res.rows[0]);
      await this.insertActivityLog(client, logBuilder(existing));
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return existing;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async upsertTeamMember(item: TeamMember, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO team_members (id, name, role, category, photo_url, bio, email, linkedin, location, display_order, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name, role = EXCLUDED.role, category = EXCLUDED.category,
           photo_url = EXCLUDED.photo_url, bio = EXCLUDED.bio, email = EXCLUDED.email,
           linkedin = EXCLUDED.linkedin, location = EXCLUDED.location,
           display_order = EXCLUDED.display_order, active = EXCLUDED.active`,
        [
          item.id,
          item.name,
          item.role,
          item.category,
          item.photo_url,
          item.bio,
          item.email ?? null,
          item.linkedin ?? null,
          item.location,
          item.display_order,
          item.active,
        ],
      );
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return item;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteTeamMember(
    id: string,
    logBuilder: (existing: TeamMember) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query('DELETE FROM team_members WHERE id = $1 RETURNING *', [id]);
      if (!res.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const existing = res.rows[0] as TeamMember;
      await this.insertActivityLog(client, logBuilder(existing));
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return existing;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async upsertPartner(item: PartnerItem, log: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO partners (id, name, logo_url, website_url, display_order, active)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name, logo_url = EXCLUDED.logo_url, website_url = EXCLUDED.website_url,
           display_order = EXCLUDED.display_order, active = EXCLUDED.active`,
        [
          item.id,
          item.name,
          item.logo_url ?? null,
          item.website_url ?? null,
          item.display_order,
          item.active,
        ],
      );
      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return item;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async deletePartner(
    id: string,
    logBuilder: (existing: PartnerItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query('DELETE FROM partners WHERE id = $1 RETURNING *', [id]);
      if (!res.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const existing = res.rows[0] as PartnerItem;
      await this.insertActivityLog(client, logBuilder(existing));
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return existing;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async getVolunteerByPublicId(volunteerId: string) {
    await this.init();
    const res = await this.pool.query(
      'SELECT * FROM volunteers WHERE UPPER(volunteer_id) = UPPER($1) LIMIT 1',
      [volunteerId],
    );
    return res.rows[0] ? this.mapVolunteerRow(res.rows[0]) : null;
  }

  async getVolunteerById(id: string) {
    await this.init();
    const res = await this.pool.query('SELECT * FROM volunteers WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? this.mapVolunteerRow(res.rows[0]) : null;
  }

  async getVolunteerByUserId(userId: string) {
    await this.init();
    const res = await this.pool.query('SELECT * FROM volunteers WHERE user_id = $1 LIMIT 1', [
      userId,
    ]);
    return res.rows[0] ? this.mapVolunteerRow(res.rows[0]) : null;
  }

  async getVolunteerByPhotoUrl(photoUrl: string) {
    await this.init();
    const res = await this.pool.query('SELECT * FROM volunteers WHERE photo_url = $1 LIMIT 1', [
      photoUrl,
    ]);
    return res.rows[0] ? this.mapVolunteerRow(res.rows[0]) : null;
  }

  async applyVolunteer(input: {
    existingUserId?: string;
    existingEmail?: string;
    newUser?: StoredUser;
    fullName: string;
    phone: string;
    normalizedPhone: string;
    city: string;
    roleTitle: string;
    motivation: string;
    photoUrl: string;
  }) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (input.normalizedPhone.length >= 7) {
        const phoneDup = await client.query(
          'SELECT id FROM volunteers WHERE normalized_phone = $1 LIMIT 1',
          [input.normalizedPhone],
        );
        if ((phoneDup.rowCount || 0) > 0) {
          await client.query('ROLLBACK');
          return {
            ok: false as const,
            status: 409,
            error:
              'A volunteer application with this phone number already exists. Please log in to check your status.',
          };
        }
      }

      let userId = input.existingUserId || '';
      let email = input.existingEmail || '';

      if (input.newUser) {
        const dup = await client.query(
          `SELECT id FROM users WHERE LOWER(email) = LOWER($1)
           UNION ALL
           SELECT id FROM volunteers WHERE LOWER(email) = LOWER($1)
           LIMIT 1`,
          [input.newUser.email],
        );
        if ((dup.rowCount || 0) > 0) {
          await client.query('ROLLBACK');
          return {
            ok: false as const,
            status: 409,
            error: 'An account or application with this email already exists. Please log in first.',
          };
        }
        await client.query(
          `INSERT INTO users (id, email, password_hash, role, must_reset_password, created_at)
           VALUES ($1, $2, $3, 'volunteer', FALSE, $4)`,
          [
            input.newUser.id,
            input.newUser.email.toLowerCase(),
            input.newUser.passwordHash,
            input.newUser.createdAt,
          ],
        );
        userId = input.newUser.id;
        email = input.newUser.email.toLowerCase();
      } else {
        const linked = await client.query(
          'SELECT id FROM volunteers WHERE user_id = $1 OR LOWER(email) = LOWER($2) LIMIT 1',
          [userId, email],
        );
        if ((linked.rowCount || 0) > 0) {
          await client.query('ROLLBACK');
          return {
            ok: false as const,
            status: 409,
            error: 'A volunteer application is already linked to this account.',
          };
        }
      }

      const seqRes = await client.query(
        'SELECT next_volunteer_number FROM app_state WHERE id = 1 FOR UPDATE',
      );
      let seq = Number(seqRes.rows[0]?.next_volunteer_number || 1);
      // Guard against imported gaps
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const candidate = formatVolunteerId(seq);
        const taken = await client.query(
          'SELECT id FROM volunteers WHERE UPPER(volunteer_id) = UPPER($1) LIMIT 1',
          [candidate],
        );
        if ((taken.rowCount || 0) === 0) break;
        seq += 1;
      }
      await client.query(
        'UPDATE app_state SET next_volunteer_number = $1, updated_at = NOW() WHERE id = 1',
        [seq + 1],
      );

      const volunteerId = formatVolunteerId(seq);
      const nowIso = new Date().toISOString();
      const record: VolunteerRecord = {
        id: crypto.randomUUID(),
        volunteer_id: volunteerId,
        user_id: userId,
        email,
        full_name: input.fullName.slice(0, 120),
        phone: input.phone.slice(0, 30),
        city: input.city,
        role_title: input.roleTitle.slice(0, 100),
        motivation: input.motivation.slice(0, 1500),
        photo_url: input.photoUrl,
        status: 'Pending',
        member_since: nowIso,
        created_at: nowIso,
      };
      await client.query(
        `INSERT INTO volunteers
         (id, volunteer_id, user_id, email, full_name, phone, normalized_phone, city, role_title, motivation, photo_url, status, member_since, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          record.id,
          record.volunteer_id,
          record.user_id,
          record.email,
          record.full_name,
          record.phone,
          input.normalizedPhone,
          record.city,
          record.role_title,
          record.motivation,
          record.photo_url,
          record.status,
          record.member_since,
          record.created_at,
        ],
      );
      await client.query('COMMIT');
      return { ok: true as const, volunteer: record };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async updateMyVolunteer(
    userId: string,
    patch: {
      full_name: string;
      phone: string;
      city: string;
      role_title: string;
      motivation: string;
      photo_url: string;
    },
  ) {
    await this.init();
    const res = await this.pool.query(
      `UPDATE volunteers
       SET full_name = $1, phone = $2, normalized_phone = $3,
           city = CASE WHEN $4 IN ('Islamabad', 'Peshawar', 'Other') THEN $4 ELSE city END,
           role_title = $5, motivation = $6, photo_url = $7
       WHERE user_id = $8
       RETURNING *`,
      [
        patch.full_name.slice(0, 120),
        patch.phone.slice(0, 30),
        normalizePhoneForMatch(patch.phone),
        patch.city,
        patch.role_title.slice(0, 100),
        patch.motivation.slice(0, 1500),
        patch.photo_url,
        userId,
      ],
    );
    return res.rows[0] ? this.mapVolunteerRow(res.rows[0]) : null;
  }

  async updateVolunteerStatus(
    id: string,
    status: VolunteerStatus,
    logBuilder: (vol: VolunteerRecord) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const cur = await client.query('SELECT * FROM volunteers WHERE id = $1 LIMIT 1', [id]);
      if (!cur.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const prevVol = this.mapVolunteerRow(cur.rows[0]);
      const updated = await client.query(
        'UPDATE volunteers SET status = $1 WHERE id = $2 RETURNING *',
        [status, id],
      );
      await this.insertActivityLog(client, logBuilder(prevVol));
      await client.query('COMMIT');
      return this.mapVolunteerRow(updated.rows[0]);
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async findRecentDuplicateInquiry(email: string, cleanMessageLower: string, withinMs: number) {
    await this.init();
    const sinceIso = new Date(Date.now() - withinMs).toISOString();
    const res = await this.pool.query(
      `SELECT id FROM inquiries
       WHERE LOWER(email) = LOWER($1) AND LOWER(TRIM(message)) = $2 AND created_at > $3
       LIMIT 1`,
      [email, cleanMessageLower, sinceIso],
    );
    return (res.rowCount || 0) > 0;
  }

  async createInquiry(inquiry: ContactInquiryItem) {
    await this.init();
    await this.pool.query(
      `INSERT INTO inquiries (id, name, email, subject, message, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        inquiry.id,
        inquiry.name,
        inquiry.email,
        inquiry.subject,
        inquiry.message,
        inquiry.status,
        inquiry.createdAt,
      ],
    );
  }

  async updateInquiryStatus(
    id: string,
    status: InquiryStatus,
    updatedAt: string,
    logBuilder: (inq: ContactInquiryItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        'UPDATE inquiries SET status = $1, updated_at = $2 WHERE id = $3 RETURNING *',
        [status, updatedAt, id],
      );
      if (!res.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const inq = this.mapInquiryRow(res.rows[0]);
      await this.insertActivityLog(client, logBuilder(inq));
      await client.query('COMMIT');
      return inq;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async deleteInquiry(
    id: string,
    logBuilder: (inq: ContactInquiryItem) => Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await this.init();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query('DELETE FROM inquiries WHERE id = $1 RETURNING *', [id]);
      if (!res.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const inq = this.mapInquiryRow(res.rows[0]);
      await this.insertActivityLog(client, logBuilder(inq));
      await client.query('COMMIT');
      return inq;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async getActivityLogs() {
    await this.init();
    const res = await this.pool.query(
      'SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 500',
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      actorEmail: String(r.actor_email),
      action: String(r.action),
      category: r.category,
      target: String(r.target),
      details: r.details ? String(r.details) : undefined,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));
  }

  async appendActivityLog(entry: Omit<ActivityLogEntry, 'id' | 'createdAt'>) {
    await this.init();
    await this.insertActivityLog(this.pool, entry);
  }

  async registerMediaAsset(asset: MediaAssetRecord) {
    await this.init();
    await this.pool.query(
      `INSERT INTO media_assets (id, file_id, provider, url, provider_path, original_name, mime_type, byte_size, sha256, visibility, owner_user_id, entity_type, entity_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       ON CONFLICT (file_id) DO UPDATE SET
         url = EXCLUDED.url, sha256 = EXCLUDED.sha256, visibility = EXCLUDED.visibility`,
      [
        asset.id,
        asset.fileId,
        asset.provider,
        asset.url,
        asset.providerPath,
        asset.originalName,
        asset.mimeType,
        asset.byteSize,
        asset.sha256,
        asset.visibility,
        asset.ownerUserId ?? null,
        asset.entityType ?? null,
        asset.entityId ?? null,
        asset.createdAt,
      ],
    );
  }

  async getMediaAssetById(id: string) {
    await this.init();
    const res = await this.pool.query('SELECT * FROM media_assets WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? this.mapMediaRow(res.rows[0]) : null;
  }

  async findMediaAssetByUrlOrFileId(urlOrFileId: string) {
    await this.init();
    const res = await this.pool.query(
      'SELECT * FROM media_assets WHERE url = $1 OR file_id = $1 OR id = $1 LIMIT 1',
      [urlOrFileId],
    );
    return res.rows[0] ? this.mapMediaRow(res.rows[0]) : null;
  }

  async listMediaAssets() {
    await this.init();
    const res = await this.pool.query('SELECT * FROM media_assets ORDER BY created_at DESC');
    return res.rows.map((r) => this.mapMediaRow(r));
  }

  async deleteMediaAssetRecord(id: string) {
    await this.init();
    await this.pool.query('DELETE FROM media_assets WHERE id = $1', [id]);
  }

  async isRateLimited(key: string, maxRequests: number, windowMs: number): Promise<boolean> {
    await this.init();
    const now = Date.now();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        'SELECT timestamps_json FROM rate_limits WHERE key = $1 FOR UPDATE',
        [key],
      );
      let timestamps: number[] = [];
      if (res.rows[0]?.timestamps_json) {
        try {
          timestamps = JSON.parse(String(res.rows[0].timestamps_json)) as number[];
        } catch {
          timestamps = [];
        }
      }
      const recent = timestamps.filter((t) => now - t < windowMs);
      if (recent.length >= maxRequests) {
        await client.query(
          `INSERT INTO rate_limits (key, timestamps_json, updated_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (key) DO UPDATE SET timestamps_json = EXCLUDED.timestamps_json, updated_at = EXCLUDED.updated_at`,
          [key, JSON.stringify(recent), now],
        );
        await client.query('COMMIT');
        return true;
      }
      recent.push(now);
      await client.query(
        `INSERT INTO rate_limits (key, timestamps_json, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET timestamps_json = EXCLUDED.timestamps_json, updated_at = EXCLUDED.updated_at`,
        [key, JSON.stringify(recent), now],
      );
      await client.query('COMMIT');
      return false;
    } catch {
      await client.query('ROLLBACK').catch(() => {});
      return false;
    } finally {
      client.release();
    }
  }

  async consumeTokenBucket(
    key: string,
    maxTokens = DEFAULT_TOKEN_BUCKET_CAPACITY,
    refillIntervalMs = DEFAULT_TOKEN_BUCKET_REFILL_MS,
  ): Promise<TokenBucketResult> {
    await this.init();
    const now = Date.now();
    const refillRatePerSec = 1 / Math.max(0.001, refillIntervalMs / 1000);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        'SELECT tokens, max_tokens, refill_rate_per_sec, last_refill_at FROM token_buckets WHERE key = $1 FOR UPDATE',
        [key],
      );
      let tokens = maxTokens;
      const row = res.rows[0];
      if (row) {
        const lastRefillAt = Number(row.last_refill_at || now);
        const curTokens = Number(row.tokens ?? maxTokens);
        const elapsedSec = Math.max(0, (now - lastRefillAt) / 1000);
        tokens = Math.min(maxTokens, curTokens + elapsedSec * refillRatePerSec);
      }

      if (tokens < 1) {
        const needed = 1 - tokens;
        const retryAfterSeconds = Math.max(1, Math.ceil(needed / refillRatePerSec));
        await client.query(
          `INSERT INTO token_buckets (key, tokens, max_tokens, refill_rate_per_sec, last_refill_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (key) DO UPDATE SET
             tokens = EXCLUDED.tokens,
             max_tokens = EXCLUDED.max_tokens,
             refill_rate_per_sec = EXCLUDED.refill_rate_per_sec,
             last_refill_at = EXCLUDED.last_refill_at,
             updated_at = EXCLUDED.updated_at`,
          [key, tokens, maxTokens, refillRatePerSec, now, now],
        );
        await client.query('COMMIT');
        return {
          allowed: false,
          tokensRemaining: 0,
          retryAfterSeconds,
          maxTokens,
        };
      }

      const nextTokens = Math.max(0, tokens - 1);
      await client.query(
        `INSERT INTO token_buckets (key, tokens, max_tokens, refill_rate_per_sec, last_refill_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (key) DO UPDATE SET
           tokens = EXCLUDED.tokens,
           max_tokens = EXCLUDED.max_tokens,
           refill_rate_per_sec = EXCLUDED.refill_rate_per_sec,
           last_refill_at = EXCLUDED.last_refill_at,
           updated_at = EXCLUDED.updated_at`,
        [key, nextTokens, maxTokens, refillRatePerSec, now, now],
      );
      await client.query('COMMIT');
      return {
        allowed: true,
        tokensRemaining: Math.floor(nextTokens),
        retryAfterSeconds: 0,
        maxTokens,
      };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async getLoginLockoutStatus(key: string): Promise<LockoutStatus> {
    await this.init();
    const now = Date.now();
    const res = await this.pool.query(
      'SELECT failures, first_failure_at, locked_until, updated_at FROM rate_limits WHERE key = $1',
      [key],
    );
    const row = res.rows[0];
    if (!row) {
      return {
        locked: false,
        retryAfterSeconds: 0,
        remainingAttempts: MAX_FAILED_ATTEMPTS,
        failures: 0,
        captchaRequired: false,
      };
    }
    const lockedUntil = Number(row.locked_until || 0);
    const firstFailureAt = Number(row.first_failure_at || 0);
    const updatedAt = Number(row.updated_at || firstFailureAt || 0);
    const failures = Number(row.failures || 0);
    if (updatedAt > 0 && lockedUntil <= now && now - updatedAt > LOCKOUT_WINDOW_MS) {
      await this.pool.query(
        'UPDATE rate_limits SET failures = 0, first_failure_at = 0, locked_until = 0, updated_at = $2 WHERE key = $1',
        [key, now],
      );
      return {
        locked: false,
        retryAfterSeconds: 0,
        remainingAttempts: MAX_FAILED_ATTEMPTS,
        failures: 0,
        captchaRequired: false,
      };
    }
    if (lockedUntil > now) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntil - now) / 1000)),
        remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures),
        failures,
        captchaRequired: failures >= CAPTCHA_TRIGGER_FAILURES,
      };
    }
    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures),
      failures,
      captchaRequired: failures >= CAPTCHA_TRIGGER_FAILURES,
    };
  }

  async recordFailedLoginAttempt(key: string): Promise<LockoutStatus> {
    await this.init();
    const now = Date.now();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        'SELECT failures, first_failure_at, updated_at FROM rate_limits WHERE key = $1 FOR UPDATE',
        [key],
      );
      const row = res.rows[0];
      const prevFirst = Number(row?.first_failure_at || 0);
      const prevUpdated = Number(row?.updated_at || prevFirst || 0);
      const prevFailures = Number(row?.failures || 0);
      const resetWindow = !row || prevUpdated === 0 || now - prevUpdated > LOCKOUT_WINDOW_MS;
      const failures = resetWindow ? 1 : prevFailures + 1;
      const firstFailureAt = resetWindow ? now : prevFirst;
      const backoffSeconds = computeBackoffSeconds(failures);
      const lockedUntil = now + backoffSeconds * 1000;

      await client.query(
        `INSERT INTO rate_limits (key, failures, first_failure_at, locked_until, updated_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (key) DO UPDATE SET
           failures = EXCLUDED.failures,
           first_failure_at = EXCLUDED.first_failure_at,
           locked_until = EXCLUDED.locked_until,
           updated_at = EXCLUDED.updated_at`,
        [key, failures, firstFailureAt, lockedUntil, now],
      );
      await client.query('COMMIT');
      return {
        locked: true,
        retryAfterSeconds: backoffSeconds,
        remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - failures),
        failures,
        captchaRequired: failures >= CAPTCHA_TRIGGER_FAILURES,
      };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async clearLoginLockout(key: string): Promise<void> {
    await this.init();
    await this.pool.query(
      'UPDATE rate_limits SET failures = 0, first_failure_at = 0, locked_until = 0, updated_at = $2 WHERE key = $1',
      [key, Date.now()],
    );
  }

  async claimVolunteerNotification(
    volunteerId: string,
  ): Promise<{ claimed: boolean; reason?: 'already_sent' | 'in_flight' }> {
    await this.init();
    const res = await this.pool.query(
      `INSERT INTO volunteer_notifications (volunteer_id, status, attempts, last_attempt_at)
       VALUES ($1, 'pending', 1, NOW())
       ON CONFLICT (volunteer_id) DO UPDATE
       SET status = 'pending',
           attempts = volunteer_notifications.attempts + 1,
           last_attempt_at = NOW(),
           error = NULL
       WHERE volunteer_notifications.status <> 'sent'
         AND (
           volunteer_notifications.status <> 'pending'
           OR volunteer_notifications.last_attempt_at < NOW() - INTERVAL '60 seconds'
         )
       RETURNING status`,
      [volunteerId],
    );
    if ((res.rowCount || 0) > 0) {
      return { claimed: true };
    }
    const existing = await this.pool.query(
      'SELECT status FROM volunteer_notifications WHERE volunteer_id = $1 LIMIT 1',
      [volunteerId],
    );
    return {
      claimed: false,
      reason: existing.rows[0]?.status === 'sent' ? 'already_sent' : 'in_flight',
    };
  }

  async completeVolunteerNotification(
    volunteerId: string,
    result: { status: 'sent' | 'failed'; sentAt?: string; messageId?: string; error?: string },
  ): Promise<void> {
    await this.init();
    await this.pool.query(
      `UPDATE volunteer_notifications
       SET status = $2,
           sent_at = $3,
           message_id = $4,
           error = $5
       WHERE volunteer_id = $1`,
      [
        volunteerId,
        result.status,
        result.status === 'sent' ? result.sentAt || new Date().toISOString() : null,
        result.status === 'sent' ? result.messageId || null : null,
        result.status === 'failed' ? (result.error || 'Delivery failed').slice(0, 500) : null,
      ],
    );
  }

  async exportFullState() {
    await this.init();
    const [stateRes, faRes, projRes, teamRes, partnerRes, volRes, inqRes, logRes, mediaRes, userRes] =
      await Promise.all([
        this.pool.query('SELECT * FROM app_state WHERE id = 1'),
        this.pool.query('SELECT * FROM focus_areas ORDER BY display_order ASC'),
        this.pool.query('SELECT * FROM projects ORDER BY display_order ASC'),
        this.pool.query('SELECT * FROM team_members ORDER BY display_order ASC'),
        this.pool.query('SELECT * FROM partners ORDER BY display_order ASC'),
        this.pool.query('SELECT * FROM volunteers ORDER BY created_at DESC'),
        this.pool.query('SELECT * FROM inquiries ORDER BY created_at DESC'),
        this.pool.query('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 500'),
        this.pool.query('SELECT * FROM media_assets ORDER BY created_at DESC'),
        this.pool.query('SELECT * FROM users ORDER BY created_at ASC'),
      ]);
    const st = stateRes.rows[0];
    return {
      settings: { ...DEFAULT_SETTINGS, ...(st?.settings || {}) },
      focusAreas: faRes.rows,
      projects: projRes.rows.map((r) => this.mapProjectRow(r)),
      team: teamRes.rows,
      partners: partnerRes.rows,
      volunteers: volRes.rows.map((r) => this.mapVolunteerRow(r)),
      nextVolunteerNumber: Number(st?.next_volunteer_number || 1),
      inquiries: inqRes.rows.map((r) => this.mapInquiryRow(r)),
      activityLogs: logRes.rows.map((r) => ({
        id: String(r.id),
        actorEmail: String(r.actor_email),
        action: String(r.action),
        category: r.category,
        target: String(r.target),
        details: r.details ? String(r.details) : undefined,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      })),
      mediaAssets: mediaRes.rows.map((r) => this.mapMediaRow(r)),
      users: userRes.rows.map((r) => this.mapUserRow(r)),
      adminPasscodeOverrideHash: st?.admin_passcode_override_hash || null,
      tokenValidAfter: Number(st?.token_valid_after || 0),
    };
  }

  async savePreRestoreSnapshot(label: string): Promise<string> {
    const full = await this.exportFullState();
    const id = `snap-${label}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    await this.pool.query(
      'INSERT INTO pre_restore_snapshots (id, label, payload_json) VALUES ($1, $2, $3::jsonb)',
      [id, label, JSON.stringify(full)],
    );
    // Keep latest 10 snapshots
    await this.pool.query(
      `DELETE FROM pre_restore_snapshots
       WHERE id NOT IN (SELECT id FROM pre_restore_snapshots ORDER BY created_at DESC LIMIT 10)`,
    );
    return id;
  }

  async restoreFromBackup(
    input: RestoreInput,
    log: Omit<ActivityLogEntry, 'id' | 'createdAt'>,
  ) {
    await this.init();
    const client = await this.pool.connect();
    let accountsRequiringReset = 0;
    try {
      await client.query('BEGIN');

      await client.query('DELETE FROM focus_areas');
      for (const f of input.focusAreas) {
        await client.query(
          `INSERT INTO focus_areas (id, title, description, icon, image_url, status, display_order, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            f.id,
            f.title,
            f.description,
            f.icon,
            f.image_url,
            f.status,
            f.display_order,
            f.active,
          ],
        );
      }

      await client.query('DELETE FROM projects');
      for (const rawProject of input.projects) {
        const p = normalizeProjectRecord(rawProject);
        await client.query(
          `INSERT INTO projects (id, title, category, status, location, period, summary, description, image_url, gallery_images, funded, display_order, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13)`,
          [
            p.id,
            p.title,
            p.category,
            p.status,
            p.location,
            p.period,
            p.summary,
            p.description,
            p.image_url,
            JSON.stringify(p.gallery_images ?? []),
            p.funded ?? null,
            p.display_order,
            p.active,
          ],
        );
      }

      await client.query('DELETE FROM team_members');
      for (const t of input.team) {
        await client.query(
          `INSERT INTO team_members (id, name, role, category, photo_url, bio, email, linkedin, location, display_order, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            t.id,
            t.name,
            t.role,
            t.category,
            t.photo_url,
            t.bio,
            t.email ?? null,
            t.linkedin ?? null,
            t.location,
            t.display_order,
            t.active,
          ],
        );
      }

      await client.query('DELETE FROM partners');
      for (const p of input.partners) {
        await client.query(
          `INSERT INTO partners (id, name, logo_url, website_url, display_order, active)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [p.id, p.name, p.logo_url ?? null, p.website_url ?? null, p.display_order, p.active],
        );
      }

      await client.query('DELETE FROM volunteers');
      for (const v of input.volunteers) {
        await client.query(
          `INSERT INTO volunteers (id, volunteer_id, user_id, email, full_name, phone, normalized_phone, city, role_title, motivation, photo_url, status, member_since, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [
            v.id,
            v.volunteer_id,
            v.user_id,
            v.email,
            v.full_name,
            v.phone,
            normalizePhoneForMatch(v.phone),
            v.city,
            v.role_title,
            v.motivation,
            v.photo_url || '',
            v.status,
            v.member_since,
            v.created_at,
          ],
        );
      }

      await client.query('DELETE FROM inquiries');
      for (const i of input.inquiries) {
        await client.query(
          `INSERT INTO inquiries (id, name, email, subject, message, status, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            i.id,
            i.name,
            i.email,
            i.subject,
            i.message,
            i.status,
            i.createdAt,
            i.updatedAt ?? null,
          ],
        );
      }

      if (Array.isArray(input.mediaAssets)) {
        await client.query('DELETE FROM media_assets');
        for (const m of input.mediaAssets) {
          await client.query(
            `INSERT INTO media_assets (id, file_id, provider, url, provider_path, original_name, mime_type, byte_size, sha256, visibility, owner_user_id, entity_type, entity_id, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
            [
              m.id,
              m.fileId,
              m.provider,
              m.url,
              m.providerPath,
              m.originalName,
              m.mimeType,
              m.byteSize,
              m.sha256,
              m.visibility,
              m.ownerUserId ?? null,
              m.entityType ?? null,
              m.entityId ?? null,
              m.createdAt,
            ],
          );
        }
      }

      if (Array.isArray(input.users)) {
        await client.query('DELETE FROM users');
        for (const u of input.users) {
          await client.query(
            `INSERT INTO users (id, email, password_hash, role, must_reset_password, token_valid_after, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              u.id,
              u.email.toLowerCase(),
              u.passwordHash,
              u.role,
              Boolean(u.mustResetPassword),
              Number(u.tokenValidAfter || 0),
              u.createdAt,
            ],
          );
        }
      } else if (input.markExistingUnlinkedReset) {
        const existingUsers = await client.query('SELECT id FROM users');
        const userIdSet = new Set(existingUsers.rows.map((r) => String(r.id)));
        accountsRequiringReset = input.volunteers.filter((v) => !userIdSet.has(v.user_id)).length;
      }

      await client.query('DELETE FROM activity_logs');
      for (const a of input.activityLogs) {
        await client.query(
          `INSERT INTO activity_logs (id, actor_email, action, category, target, details, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [a.id, a.actorEmail, a.action, a.category, a.target, a.details ?? null, a.createdAt],
        );
      }

      await client.query(
        `UPDATE app_state
         SET settings = $1::jsonb,
             next_volunteer_number = $2,
             admin_passcode_override_hash = COALESCE($3, admin_passcode_override_hash),
             token_valid_after = COALESCE($4, token_valid_after),
             restore_in_progress = FALSE,
             updated_at = NOW()
         WHERE id = 1`,
        [
          JSON.stringify(input.settings),
          input.nextVolunteerNumber,
          input.adminPasscodeOverrideHash ?? null,
          input.tokenValidAfter ?? null,
        ],
      );

      await this.insertActivityLog(client, log);
      await client.query('COMMIT');
      this.invalidatePublicSiteCache();
      return {
        counts: {
          volunteers: input.volunteers.length,
          inquiries: input.inquiries.length,
          projects: input.projects.length,
        },
        accountsRequiringReset,
      };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
}

let cachedRepo: DataRepository | null = null;

export function validateDatabaseUrl(databaseUrl: string | undefined): {
  configured: boolean;
  valid: boolean;
  issues: string[];
  host?: string;
  databaseName?: string;
  isNeon?: boolean;
  sslMode?: string;
} {
  const raw = (databaseUrl || '').trim();
  if (!raw) {
    return { configured: false, valid: false, issues: ['DATABASE_URL is missing.'] };
  }
  const issues: string[] = [];
  let host: string | undefined;
  let databaseName: string | undefined;
  let sslMode: string | undefined;
  let isNeon = false;

  if (!/^postgres(ql)?:\/\//i.test(raw)) {
    issues.push('DATABASE_URL must start with postgres:// or postgresql://.');
    return { configured: true, valid: false, issues };
  }

  try {
    const parsed = new URL(raw);
    host = parsed.hostname;
    databaseName = parsed.pathname.replace(/^\/+/, '');
    sslMode = parsed.searchParams.get('sslmode') || undefined;
    isNeon = /\.neon\.tech$/i.test(host);

    if (!host) issues.push('DATABASE_URL is missing a hostname.');
    if (!databaseName) issues.push('DATABASE_URL is missing a database name.');
    if (!parsed.username || !parsed.password) {
      issues.push('DATABASE_URL is missing database credentials.');
    }
    if (/sslmode=disable/i.test(raw)) {
      issues.push('DATABASE_URL specifies sslmode=disable, which violates production TLS policy.');
    }
  } catch {
    issues.push('DATABASE_URL is malformed and could not be parsed as a URI.');
  }

  return {
    configured: true,
    valid: issues.length === 0,
    issues,
    ...(host ? { host } : {}),
    ...(databaseName ? { databaseName } : {}),
    ...(sslMode ? { sslMode } : {}),
    isNeon,
  };
}

export function assertProductionStorageConfig(): void {
  const isProd = process.env.NODE_ENV === 'production' || process.env.CONTEXT === 'production';
  if (!isProd) return;

  const dbCheck = validateDatabaseUrl(process.env.DATABASE_URL);
  if (!dbCheck.valid) {
    throw new Error(
      `FATAL STORAGE CONFIGURATION ERROR: ${dbCheck.issues.join(' ')} Production refuses to fall back to local JSON storage.`,
    );
  }
  if (dbCheck.host && /^(localhost|127\.0\.0\.1)$/i.test(dbCheck.host)) {
    throw new Error(
      'FATAL STORAGE CONFIGURATION ERROR: Production DATABASE_URL cannot target localhost/127.0.0.1.',
    );
  }
  assertProductionMediaConfig();
}

export function getRepository(): DataRepository {
  if (cachedRepo) return cachedRepo;
  const dbUrl = process.env.DATABASE_URL?.trim();
  const isProd = process.env.NODE_ENV === 'production' || process.env.CONTEXT === 'production';
  if (dbUrl && /^postgres(ql)?:\/\//i.test(dbUrl)) {
    cachedRepo = new PostgresRepository(dbUrl);
  } else {
    if (isProd) {
      throw new Error(
        'FATAL STORAGE CONFIGURATION ERROR: DATABASE_URL is missing or invalid. Production refuses to fall back to local JSON storage.',
      );
    }
    cachedRepo = new LocalJsonRepository();
  }
  return cachedRepo;
}
