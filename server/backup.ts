import crypto from 'crypto';
import {
  decryptCredentialsEnvelope,
  encryptCredentialsEnvelope,
} from './auth.ts';
import { signImageKitUrl } from './media.ts';
import type { DataRepository, RestoreInput } from './repository.ts';
import type { MediaAssetRecord, StoredUser } from './types.ts';
import type {
  ActivityLogEntry,
  ContactInquiryItem,
  FocusArea,
  InquiryStatus,
  PartnerItem,
  ProjectItem,
  SiteSettings,
  TeamMember,
  VolunteerRecord,
} from '../src/types.ts';
import { normalizeProjectGallery } from '../src/lib/projectGallery.ts';

export function computeBackupChecksum(payloadData: unknown): string {
  const normalized = JSON.parse(JSON.stringify(payloadData));
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex');
}

export interface BackupDataPayload {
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
}

export interface CredentialsPayload {
  users: StoredUser[];
  adminPasscodeOverrideHash: string | null;
  tokenValidAfter: number;
}

export interface ExportedBackupEnvelope {
  version: 1 | 2;
  app: 'helping-hands-foundation';
  exportedAt: string;
  checksum: string;
  data: BackupDataPayload;
  credentialsEnvelope?: {
    alg: 'aes-256-gcm-scrypt';
    salt: string;
    iv: string;
    tag: string;
    ciphertext: string;
  };
}

export async function createBackupExport(params: {
  repo: DataRepository;
  actorEmail: string;
  includeCredentials?: boolean;
  passphrase?: string;
}): Promise<ExportedBackupEnvelope> {
  const { repo, actorEmail, includeCredentials = false, passphrase = '' } = params;
  if (includeCredentials && passphrase.trim().length < 8) {
    throw new Error('Passphrase of at least 8 characters is required for encrypted credential backup.');
  }

  const exportedAt = new Date().toISOString();
  await repo.appendActivityLog({
    actorEmail,
    action: includeCredentials
      ? 'Exported full database backup (with encrypted credentials)'
      : 'Exported database backup',
    category: 'backup',
    target: `hhf-backup-${exportedAt.slice(0, 10)}.json`,
  });

  const full = await repo.exportFullState();
  const dataPayload: BackupDataPayload = JSON.parse(
    JSON.stringify({
      settings: full.settings,
      focusAreas: full.focusAreas,
      projects: full.projects,
      team: full.team,
      partners: full.partners,
      volunteers: full.volunteers,
      nextVolunteerNumber: full.nextVolunteerNumber,
      inquiries: full.inquiries,
      activityLogs: full.activityLogs,
      mediaAssets: full.mediaAssets,
    }),
  );
  const checksum = computeBackupChecksum(dataPayload);

  if (includeCredentials) {
    const credentialsPayload: CredentialsPayload = {
      users: full.users,
      adminPasscodeOverrideHash: full.adminPasscodeOverrideHash,
      tokenValidAfter: full.tokenValidAfter,
    };
    const credentialsEnvelope = await encryptCredentialsEnvelope(credentialsPayload, passphrase);
    return {
      version: 2,
      app: 'helping-hands-foundation',
      exportedAt,
      checksum,
      data: dataPayload,
      credentialsEnvelope,
    };
  }

  return {
    version: 1,
    app: 'helping-hands-foundation',
    exportedAt,
    checksum,
    data: dataPayload,
  };
}

export async function buildMediaManifest(repo: DataRepository, origin: string) {
  const full = await repo.exportFullState();
  const items = full.mediaAssets.map((asset) => {
    let downloadUrl = asset.url;
    if (asset.provider === 'imagekit') {
      downloadUrl =
        asset.visibility === 'private_volunteer'
          ? signImageKitUrl(asset.url, 300)
          : asset.url.split('?')[0];
    } else if (asset.provider === 'local') {
      downloadUrl = `${origin}/api/media/${asset.id}`;
    }
    return {
      ...asset,
      downloadUrl,
    };
  });

  return {
    exportedAt: new Date().toISOString(),
    count: items.length,
    totalBytes: items.reduce((acc, m) => acc + (m.byteSize || 0), 0),
    assets: items,
  };
}

function sanitizeBackupUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';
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

function sanitizeBackupStr(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

function isHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function remapUrl(url: string | null | undefined, remap?: Record<string, string>): string {
  const val = sanitizeBackupUrl(url || '');
  if (!val || !remap) return val;
  return sanitizeBackupUrl(remap[val] || val);
}

export async function restoreBackupPayload(params: {
  repo: DataRepository;
  body: Record<string, unknown>;
  actorEmail: string;
  passphrase?: string;
  mediaRemap?: Record<string, string>;
}): Promise<{
  ok: true;
  safetySnapshot: string;
  counts: { volunteers: number; inquiries: number; projects: number };
  credentialsRestored: boolean;
  accountsRequiringReset: number;
}> {
  const { repo, body, actorEmail, passphrase = '', mediaRemap } = params;

  if (
    body.app !== 'helping-hands-foundation' ||
    (body.version !== 1 && body.version !== 2) ||
    !body.checksum ||
    !body.data ||
    typeof body.data !== 'object'
  ) {
    throw Object.assign(
      new Error('Invalid backup file format. Expected a verified Helping Hands backup.'),
      { status: 400 },
    );
  }

  const expectedChecksum = computeBackupChecksum(body.data);
  if (expectedChecksum !== body.checksum) {
    throw Object.assign(
      new Error('Backup integrity check failed. The file appears modified or corrupted.'),
      { status: 400 },
    );
  }

  const d = body.data as Record<string, unknown>;
  if (
    !d.settings ||
    !Array.isArray(d.focusAreas) ||
    !Array.isArray(d.projects) ||
    !Array.isArray(d.team) ||
    !Array.isArray(d.partners) ||
    !Array.isArray(d.volunteers) ||
    !Array.isArray(d.inquiries) ||
    !Array.isArray(d.activityLogs)
  ) {
    throw Object.assign(new Error('Backup payload is missing required database tables.'), {
      status: 400,
    });
  }

  let decryptedCredentials: CredentialsPayload | null = null;
  if (body.credentialsEnvelope && typeof body.credentialsEnvelope === 'object') {
    if (!passphrase) {
      throw Object.assign(
        new Error('Passphrase is required to decrypt credentials in this v2 backup.'),
        { status: 400 },
      );
    }
    try {
      decryptedCredentials = await decryptCredentialsEnvelope<CredentialsPayload>(
        body.credentialsEnvelope as {
          alg?: string;
          salt?: string;
          iv?: string;
          tag?: string;
          ciphertext?: string;
        },
        passphrase,
      );
    } catch {
      throw Object.assign(new Error('Invalid decryption passphrase for credential envelope.'), {
        status: 400,
      });
    }
  }

  const currentSettings = await repo.getSettings();
  const rawSettings = d.settings as Record<string, unknown>;
  const nextSettings: SiteSettings = { ...currentSettings };
  const plainSettingKeys: (keyof SiteSettings)[] = [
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
  for (const key of plainSettingKeys) {
    if (typeof rawSettings[key] === 'string') {
      (nextSettings[key] as string) = sanitizeBackupStr(rawSettings[key], 1500);
    }
  }
  const colorKeys: (keyof SiteSettings)[] = [
    'primary_color',
    'accent_color',
    'background_color',
    'surface_color',
    'text_color',
  ];
  for (const ck of colorKeys) {
    if (isHexColor(rawSettings[ck])) {
      (nextSettings[ck] as string) = String(rawSettings[ck]).trim();
    }
  }
  if (typeof rawSettings.ga_measurement_id === 'string') {
    const ga = rawSettings.ga_measurement_id.trim();
    nextSettings.ga_measurement_id = /^G-[A-Z0-9]{4,20}$/i.test(ga) ? ga : '';
  }
  if (
    rawSettings.heading_font === 'sans' ||
    rawSettings.heading_font === 'grotesk' ||
    rawSettings.heading_font === 'serif'
  ) {
    nextSettings.heading_font = rawSettings.heading_font;
  }
  nextSettings.logo_url = remapUrl(
    typeof rawSettings.logo_url === 'string' ? rawSettings.logo_url : currentSettings.logo_url,
    mediaRemap,
  );
  nextSettings.hero_image_url =
    remapUrl(
      typeof rawSettings.hero_image_url === 'string'
        ? rawSettings.hero_image_url
        : currentSettings.hero_image_url,
      mediaRemap,
    ) || '/images/hero.png';
  nextSettings.donate_url = sanitizeBackupUrl(rawSettings.donate_url);
  for (const uk of ['instagram_url', 'tiktok_url', 'facebook_url', 'linkedin_url'] as const) {
    if (typeof rawSettings[uk] === 'string') {
      nextSettings[uk] = sanitizeBackupUrl(rawSettings[uk]);
    }
  }
  for (const bk of [
    'show_instagram',
    'show_tiktok',
    'show_facebook',
    'show_linkedin',
    'show_focus',
    'show_projects',
    'show_team',
    'show_sponsors',
    'show_contact',
  ] as const) {
    if (typeof rawSettings[bk] === 'boolean') {
      nextSettings[bk] = rawSettings[bk];
    }
  }

  const focusAreas: FocusArea[] = (d.focusAreas as Record<string, unknown>[])
    .filter((f) => f && typeof f === 'object')
    .slice(0, 100)
    .map((f, idx) => ({
      id: sanitizeBackupStr(f.id, 80, crypto.randomUUID()),
      title: sanitizeBackupStr(f.title, 160, 'Focus Area'),
      description: sanitizeBackupStr(f.description, 2000),
      icon: sanitizeBackupStr(f.icon, 40, 'heart'),
      image_url: remapUrl(typeof f.image_url === 'string' ? f.image_url : '', mediaRemap),
      status: sanitizeBackupStr(f.status, 60, 'Ongoing'),
      display_order: Number.isFinite(Number(f.display_order)) ? Number(f.display_order) : idx,
      active: f.active !== false,
    }));

  const projects: ProjectItem[] = (d.projects as Record<string, unknown>[])
    .filter((p) => p && typeof p === 'object')
    .slice(0, 200)
    .map((p, idx) => {
      const cover = remapUrl(typeof p.image_url === 'string' ? p.image_url : '', mediaRemap);
      const rawGallery = Array.isArray(p.gallery_images)
        ? p.gallery_images.map((g) => remapUrl(typeof g === 'string' ? g : '', mediaRemap))
        : undefined;
      const gallery = normalizeProjectGallery(cover, rawGallery, {
        promoteUnknownCover: true,
      });
      return {
        id: sanitizeBackupStr(p.id, 80, crypto.randomUUID()),
        title: sanitizeBackupStr(p.title, 200, 'Project'),
        category: sanitizeBackupStr(p.category, 80, 'Community Support'),
        status: sanitizeBackupStr(p.status, 60, 'Ongoing'),
        location: sanitizeBackupStr(p.location, 120),
        period: sanitizeBackupStr(p.period, 80),
        summary: sanitizeBackupStr(p.summary, 600),
        description: sanitizeBackupStr(p.description, 4000),
        image_url: gallery.image_url,
        gallery_images: gallery.gallery_images,
        funded:
          p.funded === null || p.funded === undefined || p.funded === ''
            ? null
            : Math.max(0, Math.min(100, Number(p.funded) || 0)),
        display_order: Number.isFinite(Number(p.display_order)) ? Number(p.display_order) : idx,
        active: p.active !== false,
      };
    });

  const team: TeamMember[] = (d.team as Record<string, unknown>[])
    .filter((t) => t && typeof t === 'object')
    .slice(0, 100)
    .map((t, idx) => ({
      id: sanitizeBackupStr(t.id, 80, crypto.randomUUID()),
      name: sanitizeBackupStr(t.name, 140, 'Team Member'),
      role: sanitizeBackupStr(t.role, 140, 'Member'),
      category: sanitizeBackupStr(t.category, 80, 'Core team'),
      photo_url: remapUrl(typeof t.photo_url === 'string' ? t.photo_url : '', mediaRemap),
      bio: sanitizeBackupStr(t.bio, 2000),
      email: typeof t.email === 'string' && t.email.trim() ? sanitizeBackupStr(t.email, 160) : null,
      linkedin: t.linkedin ? sanitizeBackupUrl(t.linkedin) || null : null,
      location: sanitizeBackupStr(t.location, 120),
      display_order: Number.isFinite(Number(t.display_order)) ? Number(t.display_order) : idx + 1,
      active: t.active !== false,
    }));

  const partners: PartnerItem[] = (d.partners as Record<string, unknown>[])
    .filter((p) => p && typeof p === 'object')
    .slice(0, 100)
    .map((p, idx) => ({
      id: sanitizeBackupStr(p.id, 80, crypto.randomUUID()),
      name: sanitizeBackupStr(p.name, 160, 'Partner'),
      logo_url: p.logo_url ? remapUrl(String(p.logo_url), mediaRemap) || null : null,
      website_url: p.website_url ? sanitizeBackupUrl(p.website_url) || null : null,
      display_order: Number.isFinite(Number(p.display_order)) ? Number(p.display_order) : idx,
      active: p.active !== false,
    }));

  const normalizeVolunteerStatus = (s: unknown) =>
    s === 'Pending' || s === 'Approved' || s === 'Rejected' ? s : 'Pending';
  const volunteers: VolunteerRecord[] = (d.volunteers as Record<string, unknown>[])
    .filter((v) => v && typeof v === 'object')
    .slice(0, 5000)
    .map((v) => ({
      id: sanitizeBackupStr(v.id, 80, crypto.randomUUID()),
      volunteer_id: sanitizeBackupStr(v.volunteer_id, 40),
      user_id: sanitizeBackupStr(v.user_id, 80),
      email: sanitizeBackupStr(v.email, 160).toLowerCase(),
      full_name: sanitizeBackupStr(v.full_name, 120),
      phone: sanitizeBackupStr(v.phone, 30),
      city: ['Islamabad', 'Peshawar', 'Other'].includes(String(v.city || ''))
        ? String(v.city)
        : 'Other',
      role_title: sanitizeBackupStr(v.role_title, 100),
      motivation: sanitizeBackupStr(v.motivation, 1500),
      photo_url: remapUrl(typeof v.photo_url === 'string' ? v.photo_url : '', mediaRemap),
      status: normalizeVolunteerStatus(v.status),
      member_since: sanitizeBackupStr(v.member_since, 40, new Date().toISOString()),
      created_at: sanitizeBackupStr(v.created_at, 40, new Date().toISOString()),
    }));

  const mediaAssets: MediaAssetRecord[] | undefined = Array.isArray(d.mediaAssets)
    ? (d.mediaAssets as Record<string, unknown>[])
        .filter((m) => m && typeof m === 'object')
        .map((m) => ({
          id: sanitizeBackupStr(m.id, 80, crypto.randomUUID()),
          fileId: sanitizeBackupStr(m.fileId, 160),
          provider: m.provider === 'imagekit' ? ('imagekit' as const) : ('local' as const),
          url: remapUrl(typeof m.url === 'string' ? m.url : '', mediaRemap),
          providerPath: sanitizeBackupStr(m.providerPath, 240),
          originalName: sanitizeBackupStr(m.originalName, 120, 'upload'),
          mimeType: sanitizeBackupStr(m.mimeType, 60, 'image/jpeg'),
          byteSize: Number.isFinite(Number(m.byteSize)) ? Math.max(0, Number(m.byteSize)) : 0,
          sha256: sanitizeBackupStr(m.sha256, 80),
          visibility:
            m.visibility === 'private_volunteer'
              ? ('private_volunteer' as const)
              : ('public' as const),
          ownerUserId: typeof m.ownerUserId === 'string' ? sanitizeBackupStr(m.ownerUserId, 80) : null,
          entityType: typeof m.entityType === 'string' ? sanitizeBackupStr(m.entityType, 60) : null,
          entityId: typeof m.entityId === 'string' ? sanitizeBackupStr(m.entityId, 80) : null,
          createdAt: sanitizeBackupStr(m.createdAt, 40, new Date().toISOString()),
        }))
    : undefined;

  const normalizeInquiryStatus = (s: unknown): InquiryStatus =>
    s === 'Unread' || s === 'Read' || s === 'Replied' || s === 'Archived' ? s : 'Unread';
  const inquiries = (d.inquiries as Partial<ContactInquiryItem>[])
    .filter((i) => i && typeof i === 'object')
    .slice(0, 5000)
    .map((i) => ({
      id: sanitizeBackupStr(i.id, 80, crypto.randomUUID()),
      name: sanitizeBackupStr(i.name, 120),
      email: sanitizeBackupStr(i.email, 160),
      subject: sanitizeBackupStr(i.subject, 120, 'General enquiry'),
      message: sanitizeBackupStr(i.message, 2000),
      status: normalizeInquiryStatus(i.status),
      createdAt: sanitizeBackupStr(i.createdAt, 40, new Date().toISOString()),
      updatedAt: i.updatedAt ? sanitizeBackupStr(i.updatedAt, 40) : undefined,
    }));

  const validLogCats = new Set(['auth', 'volunteers', 'messages', 'content', 'theme', 'backup']);
  const activityLogs: ActivityLogEntry[] = (d.activityLogs as Record<string, unknown>[])
    .filter((a) => a && typeof a === 'object')
    .slice(0, 500)
    .map((a) => ({
      id: sanitizeBackupStr(a.id, 80, crypto.randomUUID()),
      actorEmail: sanitizeBackupStr(a.actorEmail, 160, 'system'),
      action: sanitizeBackupStr(a.action, 200),
      category: (validLogCats.has(String(a.category))
        ? String(a.category)
        : 'backup') as ActivityLogEntry['category'],
      target: sanitizeBackupStr(a.target, 200),
      details: typeof a.details === 'string' ? sanitizeBackupStr(a.details, 400) : undefined,
      createdAt: sanitizeBackupStr(a.createdAt, 40, new Date().toISOString()),
    }));

  const sanitizedUsers = decryptedCredentials?.users
    ? decryptedCredentials.users
        .filter(
          (u) =>
            u &&
            typeof u.id === 'string' &&
            typeof u.email === 'string' &&
            typeof u.passwordHash === 'string' &&
            (u.role === 'volunteer' || u.role === 'admin'),
        )
        .map((u) => ({
          id: sanitizeBackupStr(u.id, 80),
          email: sanitizeBackupStr(u.email, 160).toLowerCase(),
          passwordHash: u.passwordHash,
          role: u.role,
          mustResetPassword: Boolean(u.mustResetPassword),
          tokenValidAfter:
            typeof u.tokenValidAfter === 'number' && Number.isFinite(u.tokenValidAfter)
              ? u.tokenValidAfter
              : 0,
          createdAt: sanitizeBackupStr(u.createdAt, 40, new Date().toISOString()),
        }))
    : undefined;

  await repo.setRestoreInProgress(true);
  try {
    const safetySnapshot = await repo.savePreRestoreSnapshot('auto');
    const restoreInput: RestoreInput = {
      settings: nextSettings,
      focusAreas,
      projects,
      team,
      partners,
      volunteers,
      nextVolunteerNumber:
        typeof d.nextVolunteerNumber === 'number' && d.nextVolunteerNumber >= 1
          ? d.nextVolunteerNumber
          : volunteers.length + 1,
      inquiries,
      activityLogs,
      mediaAssets,
      users: sanitizedUsers,
      adminPasscodeOverrideHash: decryptedCredentials
        ? decryptedCredentials.adminPasscodeOverrideHash
        : undefined,
      tokenValidAfter: decryptedCredentials ? decryptedCredentials.tokenValidAfter : undefined,
      markExistingUnlinkedReset: !decryptedCredentials,
    };

    const result = await repo.restoreFromBackup(restoreInput, {
      actorEmail,
      action: decryptedCredentials
        ? 'Restored database & encrypted credentials from backup'
        : 'Restored database from content backup',
      category: 'backup',
      target: `Snapshot ${String(body.exportedAt || '').slice(0, 10) || 'upload'}`,
      details: `Safety backup: ${safetySnapshot}`,
    });

    return {
      ok: true,
      safetySnapshot,
      counts: result.counts,
      credentialsRestored: Boolean(decryptedCredentials),
      accountsRequiringReset: result.accountsRequiringReset,
    };
  } finally {
    await repo.setRestoreInProgress(false).catch(() => {});
  }
}
