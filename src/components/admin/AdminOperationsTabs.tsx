import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Clock3,
  Copy,
  Download,
  History,
  KeyRound,
  LoaderCircle,
  Lock,
  Mail,
  MailCheck,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/api';
import type {
  ActivityLogEntry,
  AuthUser,
  ContactInquiryItem,
  InquiryStatus,
} from '../../types';

const CARD_CLASS = 'rounded-2xl border border-ink/8 bg-white p-5 sm:p-6';
const INPUT_CLASS =
  'mt-1.5 h-11 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10';
const LABEL_CLASS = 'text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45';

export function escapeCsvCell(raw: unknown): string {
  let str = String(raw ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* ---------------- MESSAGES TAB ---------------- */

const MESSAGE_FILTERS: ('All' | InquiryStatus)[] = ['Unread', 'Read', 'Replied', 'Archived', 'All'];

const MESSAGE_BADGE: Record<InquiryStatus, string> = {
  Unread: 'bg-maroon-soft text-maroon',
  Read: 'bg-ink/8 text-ink/65',
  Replied: 'bg-emerald-50 text-emerald-700',
  Archived: 'bg-bone text-ink/45',
};

export function MessagesTab({
  inquiries,
  onChanged,
}: {
  inquiries: ContactInquiryItem[];
  onChanged: () => Promise<void>;
}) {
  const { toast } = useApp();
  const [filter, setFilter] = useState<'All' | InquiryStatus>('Unread');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [pendingDelete, setPendingDelete] = useState<ContactInquiryItem | null>(null);

  const unreadCount = inquiries.filter((i) => i.status === 'Unread').length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inquiries.filter((item) => {
      if (filter !== 'All' && item.status !== filter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q)
      );
    });
  }, [inquiries, filter, query]);

  const updateStatus = async (id: string, status: InquiryStatus) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/inquiries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`Message marked ${status.toLowerCase()}`);
      await onChanged();
    } catch {
      toast.error('Could not update message status');
    } finally {
      setBusyId('');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setBusyId(pendingDelete.id);
    try {
      await apiFetch(`/api/admin/inquiries/${pendingDelete.id}`, { method: 'DELETE' });
      toast.success('Message deleted');
      setPendingDelete(null);
      await onChanged();
    } catch {
      toast.error('Could not delete message');
    } finally {
      setBusyId('');
    }
  };

  const exportCsv = () => {
    const headers = ['Date', 'Status', 'Name', 'Email', 'Subject', 'Message'];
    const rows = filtered.map((m) =>
      [
        formatDateTime(m.createdAt),
        m.status,
        m.name,
        m.email,
        m.subject,
        m.message,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hhf-messages-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} message(s)`);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {MESSAGE_FILTERS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition ${
                filter === tab
                  ? 'border-maroon bg-maroon text-white'
                  : 'border-ink/10 bg-white text-ink/55 hover:border-maroon/30 hover:text-maroon'
              }`}
            >
              {tab}
              {tab === 'Unread' && unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-1.5 rounded-full border border-ink/12 bg-white px-4 py-2 text-[12px] font-semibold text-ink/65 transition hover:border-maroon/35 hover:text-maroon disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
      </div>

      <div className="relative mt-3">
        <label htmlFor="messages-search" className="sr-only">
          Search messages
        </label>
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35"
          aria-hidden="true"
        />
        <input
          id="messages-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by sender, email, subject or message…"
          className="h-10 w-full rounded-xl border border-ink/10 bg-white pl-10 pr-3.5 text-[13px] text-ink outline-none transition placeholder:text-ink/35 focus:border-maroon/40"
        />
      </div>

      <div className="mt-4 space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink/15 bg-white px-5 py-10 text-center text-[13px] text-ink/45">
            <p>No {filter === 'All' ? '' : filter.toLowerCase()} messages matching your search.</p>
            {(filter !== 'All' || query.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setFilter('All');
                  setQuery('');
                }}
                className="mt-3 inline-flex rounded-full border border-maroon/25 px-4 py-1.5 text-[12px] font-semibold text-maroon transition hover:bg-maroon-soft"
              >
                Show all messages
              </button>
            )}
          </div>
        ) : (
          filtered.map((msg) => (
            <article key={msg.id} className="rounded-2xl border border-ink/8 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-heading text-[15px] font-bold text-ink">{msg.name}</p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] ${
                        MESSAGE_BADGE[msg.status]
                      }`}
                    >
                      {msg.status}
                    </span>
                    <span className="text-[11px] text-ink/40">
                      {formatDateTime(msg.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] font-semibold text-maroon">{msg.subject}</p>
                  <a
                    href={`mailto:${msg.email}`}
                    className="mt-0.5 inline-block break-all text-[12px] text-ink/55 hover:text-maroon hover:underline"
                  >
                    {msg.email}
                  </a>
                  <p className="mt-2.5 whitespace-pre-line break-words text-[13px] leading-relaxed text-ink/70">
                    {msg.message}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {busyId === msg.id ? (
                    <span className="grid h-9 w-9 place-items-center">
                      <LoaderCircle className="h-4 w-4 animate-spin text-maroon/60" />
                    </span>
                  ) : (
                    <>
                      {msg.status !== 'Read' && (
                        <button
                          type="button"
                          onClick={() => updateStatus(msg.id, 'Read')}
                          className="inline-flex items-center gap-1 rounded-full border border-ink/12 px-3 py-1.5 text-[11.5px] font-semibold text-ink/65 transition hover:border-maroon/35 hover:text-maroon"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Read
                        </button>
                      )}
                      {msg.status !== 'Replied' && (
                        <button
                          type="button"
                          onClick={() => updateStatus(msg.id, 'Replied')}
                          className="inline-flex items-center gap-1 rounded-full bg-maroon px-3 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-maroon-deep"
                        >
                          <MailCheck className="h-3.5 w-3.5" />
                          Replied
                        </button>
                      )}
                      {msg.status !== 'Archived' && (
                        <button
                          type="button"
                          onClick={() => updateStatus(msg.id, 'Archived')}
                          className="inline-flex items-center gap-1 rounded-full border border-ink/12 px-3 py-1.5 text-[11.5px] font-semibold text-ink/55 transition hover:border-gold/50 hover:text-[#7a5c11]"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          Archive
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPendingDelete(msg)}
                        aria-label={`Delete message from ${msg.name}`}
                        className="grid h-8 w-8 place-items-center rounded-full border border-ink/12 text-ink/45 transition hover:border-red-300 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))
        )}
      </div>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete this message?"
        message={
          pendingDelete
            ? `This will permanently remove the enquiry from ${pendingDelete.name}. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete message"
        busy={Boolean(pendingDelete && busyId === pendingDelete.id)}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

/* ---------------- ACTIVITY LOG TAB ---------------- */

const LOG_CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'volunteers', label: 'Volunteers' },
  { key: 'content', label: 'Content' },
  { key: 'theme', label: 'Theme' },
  { key: 'messages', label: 'Messages' },
  { key: 'auth', label: 'Auth' },
  { key: 'backup', label: 'Backup' },
] as const;

export function ActivityLogTab({ logs }: { logs: ActivityLogEntry[] }) {
  const [category, setCategory] = useState<(typeof LOG_CATEGORIES)[number]['key']>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!q) return true;
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.target.toLowerCase().includes(q) ||
        entry.actorEmail.toLowerCase().includes(q) ||
        (entry.details || '').toLowerCase().includes(q)
      );
    });
  }, [logs, category, query]);

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {LOG_CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => setCategory(cat.key)}
            className={`rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition ${
              category === cat.key
                ? 'border-maroon bg-maroon text-white'
                : 'border-ink/10 bg-white text-ink/55 hover:border-maroon/30 hover:text-maroon'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="relative mt-3">
        <label htmlFor="activity-search" className="sr-only">
          Search activity log
        </label>
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35"
          aria-hidden="true"
        />
        <input
          id="activity-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search actions, targets or admin email…"
          className="h-10 w-full rounded-xl border border-ink/10 bg-white pl-10 pr-3.5 text-[13px] text-ink outline-none transition placeholder:text-ink/35 focus:border-maroon/40"
        />
      </div>

      <div className="mt-4 space-y-2">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink/15 bg-white px-5 py-10 text-center text-[13px] text-ink/45">
            <p>No recorded admin activity matches this filter yet.</p>
            {(category !== 'all' || query.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setCategory('all');
                  setQuery('');
                }}
                className="mt-3 inline-flex rounded-full border border-maroon/25 px-4 py-1.5 text-[12px] font-semibold text-maroon transition hover:bg-maroon-soft"
              >
                Show all activity
              </button>
            )}
          </div>
        ) : (
          filtered.map((entry) => (
            <article
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/8 bg-white px-4 py-3.5"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-bone text-maroon">
                  <History className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13.5px] font-bold text-ink">{entry.action}</p>
                    <span className="rounded-full bg-gold-soft px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-[#7a5c11]">
                      {entry.category}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-[12px] text-ink/60">
                    {entry.target}
                    {entry.details ? ` · ${entry.details}` : ''}
                  </p>
                  <p className="mt-0.5 break-all text-[11px] text-ink/40">By {entry.actorEmail}</p>
                </div>
              </div>
              <p className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-ink/45 tabular-nums">
                <Clock3 className="h-3.5 w-3.5" />
                {formatDateTime(entry.createdAt)}
              </p>
            </article>
          ))
        )}
      </div>
    </div>
  );
}

/* ---------------- SECURITY & BACKUP TAB ---------------- */

interface ParsedBackupPreview {
  rawPayload: Record<string, unknown>;
  exportedAt: string;
  volunteersCount: number;
  projectsCount: number;
  inquiriesCount: number;
  hasCredentialsEnvelope: boolean;
}

interface SecurityStatusResponse {
  sessionSecretConfiguredInEnv: boolean;
  sessionSecretStrong: boolean;
  mfaEnabled: boolean;
  hasPendingMfa: boolean;
  mfaRecoveryCodesRemaining?: number;
  storageKind: string;
  securityAlerts: ActivityLogEntry[];
}

export function SecurityBackupTab({ onRestored }: { onRestored: () => Promise<void> }) {
  const { user, setAuthUser, refreshSite, toast } = useApp();

  // Security posture & alerts
  const [secStatus, setSecStatus] = useState<SecurityStatusResponse | null>(null);
  const [secStatusError, setSecStatusError] = useState('');

  // TOTP 2FA
  const [mfaSetupData, setMfaSetupData] = useState<{
    secret: string;
    qrDataUrl: string;
  } | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState('');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[] | null>(null);
  const [mfaRegenPasscode, setMfaRegenPasscode] = useState('');
  const [mfaShowRegen, setMfaShowRegen] = useState(false);
  const [mfaDisablePasscode, setMfaDisablePasscode] = useState('');
  const [mfaShowDisable, setMfaShowDisable] = useState(false);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaError, setMfaError] = useState('');

  // Passcode / password change
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // Backup & Restore
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [showV2BackupModal, setShowV2BackupModal] = useState(false);
  const [v2ConfirmPasscode, setV2ConfirmPasscode] = useState('');
  const [v2Passphrase, setV2Passphrase] = useState('');
  const [v2ConfirmPassphrase, setV2ConfirmPassphrase] = useState('');
  const [v2BackupBusy, setV2BackupBusy] = useState(false);
  const [v2BackupError, setV2BackupError] = useState('');
  const [restorePreview, setRestorePreview] = useState<ParsedBackupPreview | null>(null);
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [restoreConfirmPasscode, setRestoreConfirmPasscode] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const [restoreModalError, setRestoreModalError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadSecurityStatus = useCallback(async () => {
    try {
      const status = await apiFetch<SecurityStatusResponse>('/api/admin/security-status');
      setSecStatus(status);
      setSecStatusError('');
    } catch {
      setSecStatusError('Could not load runtime security status.');
    }
  }, []);

  useEffect(() => {
    loadSecurityStatus();
  }, [loadSecurityStatus]);

  const handleStartMfaSetup = async () => {
    setMfaError('');
    setMfaBusy(true);
    try {
      const res = await apiFetch<{ secret: string; qrDataUrl: string }>('/api/admin/mfa/setup', {
        method: 'POST',
      });
      setMfaSetupData(res);
      setMfaConfirmCode('');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Could not start 2FA setup.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleConfirmMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError('');
    if (!mfaConfirmCode.trim()) {
      setMfaError('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    setMfaBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; mfaEnabled: boolean; recoveryCodes?: string[] }>(
        '/api/admin/mfa/confirm',
        {
          method: 'POST',
          body: JSON.stringify({ code: mfaConfirmCode.trim() }),
        },
      );
      setMfaSetupData(null);
      setMfaConfirmCode('');
      if (Array.isArray(res.recoveryCodes) && res.recoveryCodes.length > 0) {
        setMfaRecoveryCodes(res.recoveryCodes);
      }
      toast.success('Two-factor authentication enabled — save your recovery codes');
      await loadSecurityStatus();
      await onRestored();
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRegenerateRecoveryCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError('');
    if (!mfaRegenPasscode) {
      setMfaError('Enter your current administrator password/passcode.');
      return;
    }
    setMfaBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; recoveryCodes: string[] }>(
        '/api/admin/mfa/recovery-codes',
        {
          method: 'POST',
          body: JSON.stringify({ currentPasscode: mfaRegenPasscode }),
        },
      );
      setMfaRecoveryCodes(res.recoveryCodes || []);
      setMfaShowRegen(false);
      setMfaRegenPasscode('');
      toast.success('New single-use 2FA recovery codes generated');
      await loadSecurityStatus();
      await onRestored();
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Could not regenerate recovery codes.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!mfaRecoveryCodes?.length) return;
    try {
      await navigator.clipboard.writeText(mfaRecoveryCodes.join('\n'));
      toast.success('Recovery codes copied to clipboard');
    } catch {
      toast.error('Copy blocked — please record the codes manually');
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError('');
    if (!mfaDisablePasscode) {
      setMfaError('Enter your current administrator password/passcode.');
      return;
    }
    setMfaBusy(true);
    try {
      await apiFetch('/api/admin/mfa/disable', {
        method: 'POST',
        body: JSON.stringify({ currentPasscode: mfaDisablePasscode }),
      });
      setMfaShowDisable(false);
      setMfaDisablePasscode('');
      setMfaRecoveryCodes(null);
      toast.success('Two-factor authentication disabled');
      await loadSecurityStatus();
      await onRestored();
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Could not disable 2FA.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (!currentPasscode) {
      setPwError('Enter your current passcode or password.');
      return;
    }
    if (newPasscode.length < 8) {
      setPwError('New passcode must be at least 8 characters long.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setPwError('New passcodes do not match.');
      return;
    }
    setPwBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        user: AuthUser;
        access_token: string;
      }>('/api/auth/admin-change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPasscode, newPasscode }),
      });
      setAuthUser(res.user, res.access_token);
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      toast.success('Administrator passcode updated and other sessions expired');
      await onRestored();
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Could not update passcode.');
    } finally {
      setPwBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    setDownloadingBackup(true);
    try {
      const backup = await apiFetch<Record<string, unknown>>('/api/admin/backup');
      const json = JSON.stringify(backup, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hhf-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Verified database backup downloaded');
      await onRestored();
    } catch {
      toast.error('Could not export database backup');
    } finally {
      setDownloadingBackup(false);
    }
  };

  const resetV2BackupModal = () => {
    setShowV2BackupModal(false);
    setV2ConfirmPasscode('');
    setV2Passphrase('');
    setV2ConfirmPassphrase('');
    setV2BackupError('');
  };

  const handleDownloadEncryptedV2Backup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (v2BackupBusy) return;
    setV2BackupError('');
    if (!v2ConfirmPasscode) {
      setV2BackupError('Enter your current administrator password/passcode.');
      return;
    }
    if (v2Passphrase.trim().length < 8) {
      setV2BackupError('Encryption passphrase must be at least 8 characters long.');
      return;
    }
    if (v2Passphrase !== v2ConfirmPassphrase) {
      setV2BackupError('Encryption passphrases do not match.');
      return;
    }

    setV2BackupBusy(true);
    try {
      const backup = await apiFetch<Record<string, unknown>>('/api/admin/backup', {
        method: 'POST',
        body: JSON.stringify({
          includeCredentials: true,
          confirmPasscode: v2ConfirmPasscode,
          passphrase: v2Passphrase,
        }),
      });
      const json = JSON.stringify(backup, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hhf-backup-v2-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      resetV2BackupModal();
      toast.success('Encrypted v2 database backup downloaded');
      await onRestored();
      await loadSecurityStatus();
    } catch (err) {
      setV2BackupError(
        err instanceof Error ? err.message : 'Could not export encrypted v2 backup.',
      );
      await loadSecurityStatus();
    } finally {
      setV2BackupBusy(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setRestoreError('');
    setRestoreModalError('');
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setRestoreError('Backup file must be smaller than 5 MB.');
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown> & {
        app?: string;
        version?: number;
        exportedAt?: string;
        checksum?: string;
        credentialsEnvelope?: unknown;
        data?: {
          volunteers?: unknown[];
          projects?: unknown[];
          inquiries?: unknown[];
        };
      };
      if (
        parsed.app !== 'helping-hands-foundation' ||
        (parsed.version !== 1 && parsed.version !== 2) ||
        !parsed.checksum ||
        !parsed.data
      ) {
        setRestoreError('Selected file is not a valid Helping Hands Foundation backup.');
        return;
      }
      setRestorePassphrase('');
      setRestoreConfirmPasscode('');
      setRestoreModalError('');
      setRestorePreview({
        rawPayload: parsed,
        exportedAt: parsed.exportedAt || 'Unknown date',
        volunteersCount: Array.isArray(parsed.data.volunteers) ? parsed.data.volunteers.length : 0,
        projectsCount: Array.isArray(parsed.data.projects) ? parsed.data.projects.length : 0,
        inquiriesCount: Array.isArray(parsed.data.inquiries) ? parsed.data.inquiries.length : 0,
        hasCredentialsEnvelope: Boolean(
          parsed.credentialsEnvelope && typeof parsed.credentialsEnvelope === 'object',
        ),
      });
    } catch {
      setRestoreError('Could not read that JSON backup file.');
    }
  };

  const confirmRestore = async () => {
    if (!restorePreview) return;
    setRestoreModalError('');
    if (!restoreConfirmPasscode) {
      setRestoreModalError('Enter your current administrator password/passcode to authorize restore.');
      return;
    }
    if (restorePreview.hasCredentialsEnvelope && !restorePassphrase.trim()) {
      setRestoreModalError('Enter the decryption passphrase for this encrypted v2 backup.');
      return;
    }
    setRestoring(true);
    try {
      await apiFetch('/api/admin/restore', {
        method: 'POST',
        body: JSON.stringify({
          ...restorePreview.rawPayload,
          confirmPasscode: restoreConfirmPasscode,
          ...(restorePassphrase.trim() ? { passphrase: restorePassphrase } : {}),
        }),
      });
      toast.success('Database restored cleanly (safety snapshot created)');
      setRestorePreview(null);
      setRestorePassphrase('');
      setRestoreConfirmPasscode('');
      setRestoreModalError('');
      await onRestored();
      await loadSecurityStatus();
      await refreshSite(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not restore backup.';
      setRestoreModalError(msg);
      await loadSecurityStatus();
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className={CARD_CLASS}>
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-gold/30 bg-gold-soft text-[#7a5c11]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-[15px] font-bold text-ink">Active session security</h2>
            <p className="mt-1 text-[12.5px] text-ink/55">
              Signed in as <span className="font-semibold text-ink">{user?.email}</span>.
              {user?.expiresAt
                ? ` Session expires ${formatDateTime(new Date(user.expiresAt).toISOString())}.`
                : ' Session expires automatically after 24 hours.'}
            </p>

            {secStatusError && (
              <p className="mt-2.5 text-[12px] text-maroon">{secStatusError}</p>
            )}

            {secStatus && (
              <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-ink/8 bg-bone/60 px-3.5 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
                    Signing key
                  </p>
                  <p className="mt-1 text-[12.5px] font-semibold text-ink">
                    {secStatus.sessionSecretConfiguredInEnv
                      ? secStatus.sessionSecretStrong
                        ? 'Configured (strong)'
                        : 'Configured (short)'
                      : 'Dev fallback (set env in prod)'}
                  </p>
                </div>
                <div className="rounded-xl border border-ink/8 bg-bone/60 px-3.5 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
                    Admin 2FA
                  </p>
                  <p className="mt-1 text-[12.5px] font-semibold text-ink">
                    {secStatus.mfaEnabled ? 'Authenticator enabled' : 'Not enabled'}
                  </p>
                </div>
                <div className="rounded-xl border border-ink/8 bg-bone/60 px-3.5 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
                    Storage mode
                  </p>
                  <p className="mt-1 text-[12.5px] font-semibold text-ink">
                    {secStatus.storageKind === 'postgres' ? 'PostgreSQL' : 'Local JSON (dev)'}
                  </p>
                </div>
              </div>
            )}

            {secStatus && secStatus.securityAlerts.length > 0 && (
              <div className="mt-4 rounded-xl border border-maroon/15 bg-maroon-soft/60 p-3.5">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-maroon">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Recent security events ({secStatus.securityAlerts.length})
                </div>
                <ul className="mt-2 space-y-1.5 text-[12px] text-ink/70">
                  {secStatus.securityAlerts.slice(0, 5).map((alert) => (
                    <li key={alert.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate font-medium">
                        {alert.action.replace(/^Security alert:\s*/i, '')} — {alert.target}
                      </span>
                      <span className="text-[11px] text-ink/45 tabular-nums">
                        {formatDateTime(alert.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={CARD_CLASS}>
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-gold/30 bg-gold-soft text-[#7a5c11]">
            <Smartphone className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <h2 className="font-heading text-[15px] font-bold text-ink">
              Two-Factor Authentication (Authenticator App)
            </h2>
            <p className="mt-1 text-[12.5px] text-ink/55">
              Require a 6-digit verification code from Google Authenticator, 1Password, or Bitwarden
              whenever signing into the Admin Panel.
            </p>
          </div>
        </div>

        {mfaError && (
          <p className="mt-4 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
            {mfaError}
          </p>
        )}

        {secStatus?.mfaEnabled ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11.5px] font-semibold text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                Two-factor authentication is active
              </p>
              <span className="text-[12px] text-ink/55">
                Single-use recovery codes remaining:{' '}
                <strong className="text-ink">
                  {secStatus.mfaRecoveryCodesRemaining ?? 0}
                </strong>
              </span>
            </div>

            {mfaRecoveryCodes && mfaRecoveryCodes.length > 0 && (
              <div className="rounded-2xl border border-gold/40 bg-gold-soft/70 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#7a5c11]">
                      Save your single-use recovery codes
                    </p>
                    <p className="mt-1 text-[12px] text-ink/70">
                      Store these offline in a password manager or printed safe copy. Each code works
                      once if you lose access to your authenticator app.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyRecoveryCodes}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-3 text-[12px] font-semibold text-ink transition hover:border-maroon/40 hover:text-maroon"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy all
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {mfaRecoveryCodes.map((rc) => (
                    <code
                      key={rc}
                      className="select-all rounded-lg border border-ink/10 bg-white px-2.5 py-1.5 text-center font-mono text-[12.5px] font-semibold text-ink"
                    >
                      {rc}
                    </code>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setMfaRecoveryCodes(null)}
                  className="mt-3 text-[12px] font-semibold text-maroon hover:underline"
                >
                  I have saved these recovery codes
                </button>
              </div>
            )}

            {!mfaShowDisable && !mfaShowRegen ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMfaShowRegen(true);
                    setMfaShowDisable(false);
                    setMfaError('');
                  }}
                  className="inline-flex h-10 items-center rounded-xl border border-ink/15 px-4 text-[13px] font-semibold text-ink/75 transition hover:border-maroon/35 hover:text-maroon"
                >
                  Regenerate recovery codes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMfaShowDisable(true);
                    setMfaShowRegen(false);
                    setMfaError('');
                  }}
                  className="inline-flex h-10 items-center rounded-xl border border-ink/15 px-4 text-[13px] font-semibold text-ink/70 transition hover:border-red-300 hover:text-red-700"
                >
                  Disable 2FA
                </button>
              </div>
            ) : mfaShowRegen ? (
              <form onSubmit={handleRegenerateRecoveryCodes} className="max-w-sm space-y-3">
                <div>
                  <label htmlFor="mfa-regen-pw" className={LABEL_CLASS}>
                    Confirm administrator password / passcode
                  </label>
                  <input
                    id="mfa-regen-pw"
                    type="password"
                    value={mfaRegenPasscode}
                    onChange={(e) => setMfaRegenPasscode(e.target.value)}
                    placeholder="Enter current credential"
                    className={INPUT_CLASS}
                  />
                </div>
                <p className="text-[11.5px] text-ink/55">
                  Regenerating replaces any previously unused recovery codes.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaShowRegen(false);
                      setMfaRegenPasscode('');
                      setMfaError('');
                    }}
                    className="inline-flex h-10 items-center rounded-xl border border-ink/15 px-4 text-[13px] font-semibold text-ink/60"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={mfaBusy}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-maroon px-4 text-[13px] font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                  >
                    {mfaBusy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                    Generate new codes
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleDisableMfa} className="max-w-sm space-y-3">
                <div>
                  <label htmlFor="mfa-disable-pw" className={LABEL_CLASS}>
                    Confirm administrator password / passcode
                  </label>
                  <input
                    id="mfa-disable-pw"
                    type="password"
                    value={mfaDisablePasscode}
                    onChange={(e) => setMfaDisablePasscode(e.target.value)}
                    placeholder="Enter current credential"
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaShowDisable(false);
                      setMfaDisablePasscode('');
                      setMfaError('');
                    }}
                    className="inline-flex h-10 items-center rounded-xl border border-ink/15 px-4 text-[13px] font-semibold text-ink/60"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={mfaBusy}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-maroon px-4 text-[13px] font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                  >
                    {mfaBusy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                    Confirm disable
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : mfaSetupData ? (
          <div className="mt-5 grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
            <img
              src={mfaSetupData.qrDataUrl}
              alt="Authenticator setup QR code"
              className="h-44 w-44 rounded-2xl border border-ink/10 bg-white p-2"
            />
            <form onSubmit={handleConfirmMfa} className="space-y-3">
              <div>
                <p className={LABEL_CLASS}>Manual setup key</p>
                <p className="mt-1 select-all break-all rounded-xl border border-ink/10 bg-bone/70 px-3 py-2 font-mono text-[12px] text-ink">
                  {mfaSetupData.secret}
                </p>
              </div>
              <div>
                <label htmlFor="mfa-confirm-code" className={LABEL_CLASS}>
                  Enter 6-digit verification code
                </label>
                <input
                  id="mfa-confirm-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={mfaConfirmCode}
                  onChange={(e) => setMfaConfirmCode(e.target.value)}
                  placeholder="123456"
                  className={`${INPUT_CLASS} max-w-[200px] font-mono tracking-[0.25em]`}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMfaSetupData(null);
                    setMfaConfirmCode('');
                    setMfaError('');
                  }}
                  className="inline-flex h-10 items-center rounded-xl border border-ink/15 px-4 text-[13px] font-semibold text-ink/60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mfaBusy}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-maroon px-5 text-[13px] font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {mfaBusy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  Verify &amp; activate
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="mt-4">
            <button
              type="button"
              onClick={handleStartMfaSetup}
              disabled={mfaBusy}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-maroon/25 bg-maroon-soft px-4 text-[13px] font-semibold text-maroon transition hover:bg-maroon hover:text-white disabled:opacity-60"
            >
              {mfaBusy && <LoaderCircle className="h-4 w-4 animate-spin" />}
              Set up authenticator 2FA
            </button>
          </div>
        )}
      </section>

      <section className={CARD_CLASS}>
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-maroon/20 bg-maroon-soft text-maroon">
            <KeyRound className="h-5 w-5" />
          </span>
          <div className="flex-1">
            <h2 className="font-heading text-[15px] font-bold text-ink">
              Change administrator passcode / password
            </h2>
            <p className="mt-1 text-[12.5px] text-ink/55">
              Updating your passcode hashes it securely on the server and automatically ends all
              older admin sessions.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangePasscode} className="mt-5 max-w-md space-y-3.5">
          <div>
            <label htmlFor="sec-current-pw" className={LABEL_CLASS}>
              Current passcode / password
            </label>
            <input
              id="sec-current-pw"
              type="password"
              autoComplete="current-password"
              maxLength={128}
              value={currentPasscode}
              onChange={(e) => setCurrentPasscode(e.target.value)}
              placeholder="Enter current credential"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="sec-new-pw" className={LABEL_CLASS}>
              New passcode / password
            </label>
            <input
              id="sec-new-pw"
              type="password"
              autoComplete="new-password"
              maxLength={128}
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              placeholder="At least 8 characters"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="sec-confirm-pw" className={LABEL_CLASS}>
              Confirm new passcode / password
            </label>
            <input
              id="sec-confirm-pw"
              type="password"
              autoComplete="new-password"
              maxLength={128}
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Repeat new credential"
              className={INPUT_CLASS}
            />
          </div>

          {pwError && (
            <p className="rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
              {pwError}
            </p>
          )}

          <button
            type="submit"
            disabled={pwBusy}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-maroon px-6 text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
          >
            {pwBusy ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            Update passcode
          </button>
        </form>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">
          Database backup &amp; recovery
        </h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-ink/55">
          Download a checksum-verified snapshot of website settings, pillars, projects, team,
          partners, volunteers, contact messages, and activity logs before making major changes.
          Restoring requires password confirmation and creates an automatic pre-restore snapshot on
          the server first.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              setV2BackupError('');
              setV2ConfirmPasscode('');
              setV2Passphrase('');
              setV2ConfirmPassphrase('');
              setShowV2BackupModal(true);
            }}
            disabled={downloadingBackup || v2BackupBusy}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-maroon px-5 text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            Download encrypted v2 backup
          </button>

          <button
            type="button"
            onClick={handleDownloadBackup}
            disabled={downloadingBackup || v2BackupBusy}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-ink/15 bg-bone/50 px-5 text-sm font-semibold text-ink/75 transition hover:border-maroon/40 hover:text-maroon disabled:opacity-60"
          >
            {downloadingBackup ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download verified backup (.json)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-ink/15 bg-bone/50 px-5 text-sm font-semibold text-ink/75 transition hover:border-maroon/40 hover:text-maroon"
          >
            <Upload className="h-4 w-4" />
            Restore from backup file
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleSelectRestoreFile}
            className="hidden"
          />
        </div>

        {restoreError && (
          <p className="mt-4 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
            {restoreError}
          </p>
        )}
      </section>

      {showV2BackupModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!v2BackupBusy) resetV2BackupModal();
          }}
        >
          <form
            onSubmit={handleDownloadEncryptedV2Backup}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-heading text-lg font-extrabold tracking-tight text-ink">
              Export encrypted v2 backup
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink/60">
              Exports all website content, volunteers, messages, activity logs, and AES-256-GCM
              encrypted user credentials without modifying database records. Store your encryption
              passphrase safely—it is required to decrypt credentials during restore.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="export-v2-confirm-passcode" className={LABEL_CLASS}>
                  Confirm administrator password / passcode
                </label>
                <input
                  id="export-v2-confirm-passcode"
                  type="password"
                  maxLength={128}
                  value={v2ConfirmPasscode}
                  onChange={(e) => setV2ConfirmPasscode(e.target.value)}
                  placeholder="Enter current administrator passcode"
                  autoFocus
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="export-v2-passphrase" className={LABEL_CLASS}>
                  Encryption passphrase (min. 8 characters)
                </label>
                <input
                  id="export-v2-passphrase"
                  type="password"
                  minLength={8}
                  maxLength={128}
                  value={v2Passphrase}
                  onChange={(e) => setV2Passphrase(e.target.value)}
                  placeholder="Choose a strong backup passphrase"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="export-v2-confirm-passphrase" className={LABEL_CLASS}>
                  Confirm encryption passphrase
                </label>
                <input
                  id="export-v2-confirm-passphrase"
                  type="password"
                  minLength={8}
                  maxLength={128}
                  value={v2ConfirmPassphrase}
                  onChange={(e) => setV2ConfirmPassphrase(e.target.value)}
                  placeholder="Re-enter backup passphrase"
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            {v2BackupError && (
              <p className="mt-3 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
                {v2BackupError}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={resetV2BackupModal}
                disabled={v2BackupBusy}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 transition hover:border-maroon/35 hover:text-maroon disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={v2BackupBusy}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-maroon px-5 text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
              >
                {v2BackupBusy ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                Download v2 backup (.json)
              </button>
            </div>
          </form>
        </div>
      )}

      {restorePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!restoring) {
              setRestorePreview(null);
              setRestoreModalError('');
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-heading text-lg font-extrabold tracking-tight text-ink">
              Restore database from backup?
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink/60">
              Backup exported {formatDateTime(restorePreview.exportedAt)} (
              {restorePreview.projectsCount} projects, {restorePreview.volunteersCount} volunteers,{' '}
              {restorePreview.inquiriesCount} messages). Your current database will be replaced after
              saving a safety snapshot.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="restore-confirm-passcode" className={LABEL_CLASS}>
                  Confirm administrator password / passcode
                </label>
                <input
                  id="restore-confirm-passcode"
                  type="password"
                  maxLength={128}
                  value={restoreConfirmPasscode}
                  onChange={(e) => setRestoreConfirmPasscode(e.target.value)}
                  placeholder="Enter current credential"
                  className={INPUT_CLASS}
                />
              </div>

              {restorePreview.hasCredentialsEnvelope && (
                <div>
                  <label htmlFor="restore-passphrase" className={LABEL_CLASS}>
                    Encrypted credentials passphrase
                  </label>
                  <input
                    id="restore-passphrase"
                    type="password"
                    maxLength={128}
                    value={restorePassphrase}
                    onChange={(e) => setRestorePassphrase(e.target.value)}
                    placeholder="Enter backup decryption passphrase"
                    className={INPUT_CLASS}
                  />
                </div>
              )}
            </div>

            {restoreModalError && (
              <p className="mt-3 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
                {restoreModalError}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRestorePreview(null);
                  setRestorePassphrase('');
                  setRestoreConfirmPasscode('');
                  setRestoreModalError('');
                }}
                disabled={restoring}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 transition hover:border-maroon/35 hover:text-maroon disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmRestore}
                disabled={restoring}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-maroon px-5 text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
              >
                {restoring && <LoaderCircle className="h-4 w-4 animate-spin" />}
                Restore backup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
