import type {
  ActivityLogEntry,
  ContactInquiryItem,
  FocusArea,
  PartnerItem,
  ProjectItem,
  SiteSettings,
  TeamMember,
  VolunteerRecord,
} from '../src/types.ts';

export interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
  role: 'volunteer' | 'admin';
  mustResetPassword?: boolean;
  tokenValidAfter?: number;
  createdAt: string;
}

export type MediaVisibility = 'public' | 'private_volunteer';

export interface MediaAssetRecord {
  id: string;
  fileId: string;
  provider: 'imagekit' | 'local';
  url: string;
  providerPath: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  visibility: MediaVisibility;
  ownerUserId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  variants?: {
    width?: number;
    height?: number;
    sm?: string;
    md?: string;
  };
  createdAt: string;
}

export interface RateLimitRecord {
  key: string;
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
  timestamps: number[];
  updatedAt: number;
}

export interface TokenBucketRecord {
  key: string;
  tokens: number;
  maxTokens: number;
  refillRatePerSec: number;
  lastRefillAt: number;
  updatedAt: number;
}

export type VolunteerNotificationStatus = 'pending' | 'sent' | 'failed';

export interface VolunteerNotificationRecord {
  volunteerId: string;
  status: VolunteerNotificationStatus;
  attempts: number;
  lastAttemptAt: string;
  sentAt?: string;
  messageId?: string;
  error?: string;
}

export interface PasswordResetRecord {
  tokenHash: string;
  userId: string;
  email: string;
  expiresAt: number;
  createdAt: number;
}

export interface LoginOtpRecord {
  id: string;
  userId: string;
  email: string;
  codeHash: string;
  attempts: number;
  resends: number;
  lastSentAt: number;
  expiresAt: number;
  consumed: boolean;
  createdAt: number;
}

export interface AdminMfaConfig {
  enabled: boolean;
  encryptedSecret: string | null;
  pendingEncryptedSecret: string | null;
  lastUsedStep: number;
}

export interface DatabaseState {
  settings: SiteSettings;
  focusAreas: FocusArea[];
  projects: ProjectItem[];
  team: TeamMember[];
  partners: PartnerItem[];
  volunteers: VolunteerRecord[];
  nextVolunteerNumber: number;
  users: StoredUser[];
  inquiries: ContactInquiryItem[];
  activityLogs: ActivityLogEntry[];
  mediaAssets: MediaAssetRecord[];
  rateLimits: Record<string, RateLimitRecord>;
  tokenBuckets?: Record<string, TokenBucketRecord>;
  volunteerNotifications?: Record<string, VolunteerNotificationRecord>;
  revokedTokens?: Record<string, number>;
  passwordResets?: Record<string, PasswordResetRecord>;
  loginOtps?: Record<string, LoginOtpRecord>;
  adminMfa?: AdminMfaConfig;
  adminPasscodeOverrideHash?: string | null;
  tokenValidAfter?: number;
  restoreInProgress?: boolean;
}
