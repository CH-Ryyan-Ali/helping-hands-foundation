import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, LoaderCircle, Lock, ShieldCheck } from 'lucide-react';
import { PortalHeader } from '../components/PortalHeader';
import { BrandLogo } from '../components/BrandLogo';

const AdminGrowthChart = lazy(() =>
  import('../components/admin/AdminGrowthChart').then((m) => ({ default: m.AdminGrowthChart })),
);
const ThemeTab = lazy(() =>
  import('../components/admin/AdminSections').then((m) => ({ default: m.ThemeTab })),
);
const ContentTab = lazy(() =>
  import('../components/admin/AdminSections').then((m) => ({ default: m.ContentTab })),
);
const FocusAreasTab = lazy(() =>
  import('../components/admin/AdminSections').then((m) => ({ default: m.FocusAreasTab })),
);
const ProjectsTab = lazy(() =>
  import('../components/admin/AdminSections').then((m) => ({ default: m.ProjectsTab })),
);
const TeamTab = lazy(() =>
  import('../components/admin/AdminSections').then((m) => ({ default: m.TeamTab })),
);
const PartnersTab = lazy(() =>
  import('../components/admin/AdminSections').then((m) => ({ default: m.PartnersTab })),
);
const VolunteersTab = lazy(() =>
  import('../components/admin/AdminSections').then((m) => ({ default: m.VolunteersTab })),
);
const MessagesTab = lazy(() =>
  import('../components/admin/AdminOperationsTabs').then((m) => ({ default: m.MessagesTab })),
);
const ActivityLogTab = lazy(() =>
  import('../components/admin/AdminOperationsTabs').then((m) => ({ default: m.ActivityLogTab })),
);
const SecurityBackupTab = lazy(() =>
  import('../components/admin/AdminOperationsTabs').then((m) => ({
    default: m.SecurityBackupTab,
  })),
);
import {
  CaptchaChallenge,
  type CaptchaSubmission,
  useCountdown,
} from '../components/CaptchaChallenge';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch } from '../lib/api';
import { Link } from '../lib/router';
import { ThemeStyle } from '../lib/theme';
import type {
  ActivityLogEntry,
  AuthUser,
  ContactInquiryItem,
  FocusArea,
  PartnerItem,
  ProjectItem,
  SiteSettings,
  TeamMember,
  VolunteerRecord,
} from '../types';

type AdminTab =
  | 'theme'
  | 'content'
  | 'focus'
  | 'projects'
  | 'team'
  | 'partners'
  | 'volunteers'
  | 'messages'
  | 'activity'
  | 'security';

const MENU_ITEMS: { key: AdminTab; label: string }[] = [
  { key: 'theme', label: 'Theme' },
  { key: 'content', label: 'Content' },
  { key: 'focus', label: 'Focus areas' },
  { key: 'projects', label: 'Projects' },
  { key: 'team', label: 'Team' },
  { key: 'partners', label: 'Partners' },
  { key: 'volunteers', label: 'Volunteers' },
];

const OPS_ITEMS: { key: AdminTab; label: string }[] = [
  { key: 'messages', label: 'Messages' },
  { key: 'activity', label: 'Activity log' },
  { key: 'security', label: 'Security & backup' },
];

function AdminSidebar({
  active,
  onChange,
  pending = 0,
  unreadMessages = 0,
}: {
  active: AdminTab;
  onChange: (tab: AdminTab) => void;
  pending?: number;
  unreadMessages?: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const [opsExpanded, setOpsExpanded] = useState(true);

  return (
    <aside className="w-full shrink-0 space-y-3 lg:w-1/5">
      <div className="rounded-2xl border border-ink/8 bg-white p-2.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 font-heading text-[13px] font-bold text-ink transition hover:bg-bone"
        >
          Website
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-ink/40 transition-transform ${
              expanded ? '' : '-rotate-90'
            }`}
          />
        </button>

        {expanded && (
          <nav className="mt-1 grid grid-cols-2 gap-1 lg:grid-cols-1" aria-label="Website sections">
            {MENU_ITEMS.map((item) => {
              const isActive = active === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onChange(item.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-[12.5px] font-semibold transition ${
                    isActive
                      ? 'bg-maroon text-white'
                      : 'text-ink/60 hover:bg-bone hover:text-maroon'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {item.key === 'volunteers' && pending > 0 && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-gold-soft text-[#7a5c11]'
                      }`}
                    >
                      {pending}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>

      <div className="rounded-2xl border border-ink/8 bg-white p-2.5">
        <button
          type="button"
          onClick={() => setOpsExpanded((v) => !v)}
          aria-expanded={opsExpanded}
          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 font-heading text-[13px] font-bold text-ink transition hover:bg-bone"
        >
          Operations
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-ink/40 transition-transform ${
              opsExpanded ? '' : '-rotate-90'
            }`}
          />
        </button>

        {opsExpanded && (
          <nav
            className="mt-1 grid grid-cols-2 gap-1 lg:grid-cols-1"
            aria-label="Operations and security sections"
          >
            {OPS_ITEMS.map((item) => {
              const isActive = active === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onChange(item.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-[12.5px] font-semibold transition ${
                    isActive
                      ? 'bg-maroon text-white'
                      : 'text-ink/60 hover:bg-bone hover:text-maroon'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {item.key === 'messages' && unreadMessages > 0 && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-maroon-soft text-maroon'
                      }`}
                    >
                      {unreadMessages}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </aside>
  );
}

interface AdminDataResponse {
  settings: SiteSettings;
  focusAreas: FocusArea[];
  projects: ProjectItem[];
  team: TeamMember[];
  partners: PartnerItem[];
  volunteers: VolunteerRecord[];
  inquiries: ContactInquiryItem[];
  activityLogs: ActivityLogEntry[];
}

type HeldDeleteKind = 'focus' | 'project' | 'team';

const UNDO_DELETE_DELAY_MS = 8000;

const HELD_DELETE_ENDPOINT: Record<HeldDeleteKind, string> = {
  focus: '/api/admin/focus-areas',
  project: '/api/admin/projects',
  team: '/api/admin/team',
};

const HELD_DELETE_LABEL: Record<HeldDeleteKind, string> = {
  focus: 'pillar',
  project: 'project',
  team: 'profile',
};

function AdminWorkspace() {
  const { refreshSite, toast } = useApp();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<AdminDataResponse | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('theme');
  const [heldKeys, setHeldKeys] = useState<Record<string, boolean>>({});
  const heldTimersRef = useRef<Map<string, number>>(new Map());

  const fetchAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<AdminDataResponse>('/api/admin/data');
      setData(res);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdminData();
  }, [fetchAdminData]);

  useEffect(() => {
    const timers = heldTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const holdDelete = useCallback(
    (kind: HeldDeleteKind, id: string, title: string) => {
      const key = `${kind}:${id}`;
      if (heldTimersRef.current.has(key)) return;

      setHeldKeys((prev) => ({ ...prev, [key]: true }));

      const timer = window.setTimeout(async () => {
        heldTimersRef.current.delete(key);
        try {
          await apiFetch(`${HELD_DELETE_ENDPOINT[kind]}/${id}`, { method: 'DELETE' });
          await fetchAdminData();
          await refreshSite(true);
        } catch (err) {
          toast.error(
            err instanceof Error
              ? err.message
              : `Could not remove that ${HELD_DELETE_LABEL[kind]}.`,
          );
        } finally {
          setHeldKeys((prev) => {
            if (!prev[key]) return prev;
            const next = { ...prev };
            delete next[key];
            return next;
          });
        }
      }, UNDO_DELETE_DELAY_MS);

      heldTimersRef.current.set(key, timer);

      toast.success(`"${title}" removed`, {
        durationMs: UNDO_DELETE_DELAY_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            const pendingTimer = heldTimersRef.current.get(key);
            if (pendingTimer !== undefined) {
              window.clearTimeout(pendingTimer);
              heldTimersRef.current.delete(key);
            }
            setHeldKeys((prev) => {
              if (!prev[key]) return prev;
              const next = { ...prev };
              delete next[key];
              return next;
            });
            toast.success(`Restored "${title}"`);
          },
        },
      });
    },
    [fetchAdminData, refreshSite, toast],
  );

  const visibleFocusAreas = useMemo(
    () => (data?.focusAreas || []).filter((area) => !heldKeys[`focus:${area.id}`]),
    [data?.focusAreas, heldKeys],
  );
  const visibleProjects = useMemo(
    () => (data?.projects || []).filter((proj) => !heldKeys[`project:${proj.id}`]),
    [data?.projects, heldKeys],
  );
  const visibleTeam = useMemo(
    () => (data?.team || []).filter((member) => !heldKeys[`team:${member.id}`]),
    [data?.team, heldKeys],
  );

  const pendingCount =
    data?.volunteers.filter((v) => v.status === 'Pending').length ?? 0;
  const unreadMessages =
    data?.inquiries.filter((m) => m.status === 'Unread').length ?? 0;

  return (
    <main id="main-content" className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-heading text-[10px] font-bold uppercase tracking-[0.2em] text-maroon">
            Administration
          </span>
          <h1 className="mt-2 font-heading text-[1.8rem] font-extrabold tracking-[-0.02em] text-ink">
            Admin panel
          </h1>
          <p className="mt-1 text-[13.5px] text-ink/50">
            Themes, content, pillars, projects, partners, team, volunteers and audit controls.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border px-3.5 py-1.5 text-[11px] font-semibold transition ${
              activeTab === 'security'
                ? 'border-maroon bg-maroon text-white'
                : 'border-ink/10 bg-white text-ink/70 hover:border-gold/50 hover:text-ink'
            }`}
          >
            <ShieldCheck
              className={`h-3.5 w-3.5 shrink-0 ${
                activeTab === 'security' ? 'text-gold' : 'text-emerald-700'
              }`}
              aria-hidden="true"
            />
            Security audited · Dec 2026
          </button>
          {unreadMessages > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              className="rounded-full bg-maroon-soft px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-maroon transition hover:bg-maroon/15"
            >
              {unreadMessages} unread message{unreadMessages === 1 ? '' : 's'}
            </button>
          )}
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('volunteers')}
              className="rounded-full bg-gold-soft px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#7a5c11] transition hover:bg-gold/25"
            >
              {pendingCount} awaiting approval
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-maroon-soft px-4 py-3 text-[13px] text-maroon">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchAdminData}
            className="rounded-full bg-maroon px-3.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-maroon-deep"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="mt-16 flex justify-center">
          <LoaderCircle className="h-6 w-6 animate-spin text-maroon/50" />
        </div>
      ) : !data ? null : (
        <>
          <Suspense
            fallback={
              <div className="mt-6 flex h-[340px] items-center justify-center rounded-2xl border border-ink/8 bg-white">
                <LoaderCircle className="h-5 w-5 animate-spin text-maroon/40" />
              </div>
            }
          >
            <AdminGrowthChart volunteers={data.volunteers} settings={data.settings} />
          </Suspense>
          <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
            <AdminSidebar
              active={activeTab}
              onChange={setActiveTab}
              pending={pendingCount}
              unreadMessages={unreadMessages}
            />
            <div className="min-w-0 flex-1">
              <Suspense
                fallback={
                  <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-ink/8 bg-white">
                    <LoaderCircle className="h-5 w-5 animate-spin text-maroon/40" />
                  </div>
                }
              >
                {activeTab === 'theme' && (
                  <ThemeTab settings={data.settings} onSaved={fetchAdminData} />
                )}
                {activeTab === 'content' && (
                  <ContentTab settings={data.settings} onSaved={fetchAdminData} />
                )}
                {activeTab === 'focus' && (
                  <FocusAreasTab
                    areas={visibleFocusAreas}
                    onChanged={fetchAdminData}
                    onHoldDelete={(area) => holdDelete('focus', area.id, area.title)}
                  />
                )}
                {activeTab === 'projects' && (
                  <ProjectsTab
                    projects={visibleProjects}
                    onChanged={fetchAdminData}
                    onHoldDelete={(proj) => holdDelete('project', proj.id, proj.title)}
                  />
                )}
                {activeTab === 'team' && (
                  <TeamTab
                    team={visibleTeam}
                    onChanged={fetchAdminData}
                    onHoldDelete={(member) => holdDelete('team', member.id, member.name)}
                  />
                )}
                {activeTab === 'partners' && (
                  <PartnersTab partners={data.partners} onChanged={fetchAdminData} />
                )}
                {activeTab === 'volunteers' && (
                  <VolunteersTab volunteers={data.volunteers} onChanged={fetchAdminData} />
                )}
                {activeTab === 'messages' && (
                  <MessagesTab inquiries={data.inquiries} onChanged={fetchAdminData} />
                )}
                {activeTab === 'activity' && (
                  <ActivityLogTab logs={data.activityLogs} />
                )}
                {activeTab === 'security' && (
                  <SecurityBackupTab onRestored={fetchAdminData} />
                )}
              </Suspense>
            </div>
          </div>
        </>
      )}
    </main>
  );
}

function AdminAuthGate() {
  const { siteData, setAuthUser, toast } = useApp();
  const [statusLoading, setStatusLoading] = useState(true);
  const [claimed, setClaimed] = useState(true);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passcode, setPasscode] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cooldown = useCountdown();
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaData, setCaptchaData] = useState<CaptchaSubmission>({});
  const [captchaRefreshKey, setCaptchaRefreshKey] = useState(0);

  const applySecurityError = (err: unknown, fallback: string) => {
    setError(err instanceof Error ? err.message : fallback);
    if (err instanceof ApiError) {
      if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        cooldown.start(err.retryAfterSeconds);
      }
      if (err.captchaRequired) {
        setCaptchaRequired(true);
        setCaptchaRefreshKey((k) => k + 1);
      }
    }
  };

  const resetSecurityChallenge = () => {
    setCaptchaRequired(false);
    setCaptchaData({});
    cooldown.clear();
  };

  useEffect(() => {
    apiFetch<{ claimed: boolean; hasEnvPasscode: boolean }>('/api/auth/admin-status')
      .then((res) => {
        setClaimed(res.claimed);
        setHasEnvPasscode(res.hasEnvPasscode);
      })
      .catch(() => {
        setClaimed(true);
      })
      .finally(() => setStatusLoading(false));
  }, []);

  const inputClass =
    'mt-1.5 h-11 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10';

  if (statusLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bone">
        <LoaderCircle className="h-7 w-7 animate-spin text-maroon/60" />
      </div>
    );
  }

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || cooldown.secondsLeft > 0) return;
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ user: AuthUser; access_token: string }>(
        '/api/auth/admin-claim',
        {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            ...(captchaRequired ? captchaData : {}),
          }),
        },
      );
      resetSecurityChallenge();
      setAuthUser(res.user, res.access_token);
      toast.success('Administrator account configured');
    } catch (err) {
      applySecurityError(err, 'Could not set up admin account.');
      setBusy(false);
    }
  };

  const handleEnvLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || cooldown.secondsLeft > 0) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{
        user?: AuthUser;
        access_token?: string;
        mfaRequired?: boolean;
        mfaChallengeToken?: string;
      }>('/api/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify({
          passcode,
          ...(captchaRequired ? captchaData : {}),
        }),
      });
      resetSecurityChallenge();
      if (res.mfaRequired && res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
        setMfaCode('');
        setBusy(false);
        return;
      }
      if (res.user && res.access_token) {
        setAuthUser(res.user, res.access_token);
      } else {
        setBusy(false);
      }
    } catch (err) {
      applySecurityError(err, 'Invalid admin passcode.');
      setBusy(false);
    }
  };

  const handleStandardLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || cooldown.secondsLeft > 0) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{
        user?: AuthUser;
        access_token?: string;
        mfaRequired?: boolean;
        mfaChallengeToken?: string;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(captchaRequired ? captchaData : {}),
        }),
      });
      resetSecurityChallenge();
      if (res.mfaRequired && res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
        setMfaCode('');
        setBusy(false);
        return;
      }
      if (!res.user || res.user.role !== 'admin') {
        setError('This account does not have administrator privileges.');
        setBusy(false);
        return;
      }
      if (res.access_token) {
        setAuthUser(res.user, res.access_token);
      } else {
        setBusy(false);
      }
    } catch (err) {
      applySecurityError(err, 'Invalid email or password.');
      setBusy(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || cooldown.secondsLeft > 0 || !mfaChallengeToken) return;
    setError('');
    setBusy(true);
    try {
      const trimmed = mfaCode.trim();
      const isSixDigits = /^\d{6}$/.test(trimmed.replace(/\s+/g, ''));
      const res = await apiFetch<{ user: AuthUser; access_token: string }>(
        '/api/auth/admin-mfa-verify',
        {
          method: 'POST',
          body: JSON.stringify({
            ...(isSixDigits
              ? { mfaChallengeToken, code: trimmed }
              : { mfaChallengeToken, recoveryCode: trimmed }),
            ...(captchaRequired ? captchaData : {}),
          }),
        },
      );
      resetSecurityChallenge();
      setAuthUser(res.user, res.access_token);
    } catch (err) {
      applySecurityError(err, 'Invalid verification code.');
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-bone">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between px-5 py-6 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandLogo logoUrl={siteData?.settings.logo_url} imageClassName="h-11 w-16" />
        </Link>
        <Link
          to="/"
          className="text-[13px] font-semibold text-ink/55 transition hover:text-maroon"
        >
          Back to site
        </Link>
      </header>

      <main id="main-content" className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md rounded-3xl border border-ink/8 bg-white p-7 shadow-sm sm:p-9">
          <span className="grid h-12 w-12 place-items-center rounded-xl border border-gold/30 bg-gold-soft text-gold">
            <ShieldCheck className="h-5 w-5" strokeWidth={1.8} />
          </span>

          {mfaChallengeToken ? (
            <>
              <h1 className="mt-4 font-heading text-xl font-extrabold tracking-tight text-ink">
                Two-factor verification
              </h1>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink/55">
                Enter the 6-digit verification code from your authenticator app, or a single-use
                backup recovery code, to open the admin panel.
              </p>

              {error && (
                <p className="mt-4 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
                  {error}
                  {cooldown.secondsLeft > 0 && (
                    <span className="mt-1 block font-semibold">
                      Try again in {cooldown.secondsLeft}s.
                    </span>
                  )}
                </p>
              )}

              <form onSubmit={handleMfaVerify} className="mt-5 space-y-3.5">
                <div>
                  <label
                    htmlFor="admin-mfa-code"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Authenticator or recovery code
                  </label>
                  <input
                    id="admin-mfa-code"
                    type="text"
                    autoComplete="one-time-code"
                    maxLength={16}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="123456 or XXXX-XXXX"
                    className={`${inputClass} text-center font-mono text-base tracking-[0.2em]`}
                  />
                </div>
                {captchaRequired && (
                  <CaptchaChallenge
                    refreshKey={captchaRefreshKey}
                    onChange={setCaptchaData}
                  />
                )}
                <button
                  type="submit"
                  disabled={busy || cooldown.secondsLeft > 0}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {cooldown.secondsLeft > 0
                    ? `Wait ${cooldown.secondsLeft}s`
                    : 'Verify & open console'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMfaChallengeToken('');
                    setMfaCode('');
                    setError('');
                  }}
                  className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-ink/12 text-[13px] font-semibold text-ink/60 transition hover:border-maroon/35 hover:text-maroon"
                >
                  Back to sign in
                </button>
              </form>
            </>
          ) : !claimed && !hasEnvPasscode ? (
            <>
              <h1 className="mt-4 font-heading text-xl font-extrabold tracking-tight text-ink">
                Set up administrator access
              </h1>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink/55">
                Claim the administrator account for Helping Hands Foundation. Once set, this form
                locks automatically.
              </p>

              {error && (
                <p className="mt-4 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
                  {error}
                </p>
              )}

              <form onSubmit={handleClaim} className="mt-5 space-y-3.5">
                <div>
                  <label
                    htmlFor="claim-email"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Admin email
                  </label>
                  <input
                    id="claim-email"
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@helpinghands.org.pk"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="claim-password"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Password
                  </label>
                  <input
                    id="claim-password"
                    type="password"
                    required
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="claim-confirm"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Confirm password
                  </label>
                  <input
                    id="claim-confirm"
                    type="password"
                    required
                    maxLength={128}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Repeat password"
                    className={inputClass}
                  />
                </div>
                {captchaRequired && (
                  <CaptchaChallenge
                    refreshKey={captchaRefreshKey}
                    onChange={setCaptchaData}
                  />
                )}
                <button
                  type="submit"
                  disabled={busy || cooldown.secondsLeft > 0}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {cooldown.secondsLeft > 0
                    ? `Wait ${cooldown.secondsLeft}s`
                    : 'Claim admin access'}
                </button>
              </form>
            </>
          ) : hasEnvPasscode ? (
            <>
              <h1 className="mt-4 font-heading text-xl font-extrabold tracking-tight text-ink">
                Admin sign in
              </h1>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink/55">
                Enter the administrator passcode to access the website console.
              </p>

              {error && (
                <p className="mt-4 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
                  {error}
                  {cooldown.secondsLeft > 0 && (
                    <span className="mt-1 block font-semibold">
                      Try again in {cooldown.secondsLeft}s.
                    </span>
                  )}
                </p>
              )}

              <form onSubmit={handleEnvLogin} className="mt-5 space-y-3.5">
                <div>
                  <label
                    htmlFor="admin-passcode"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Admin passcode
                  </label>
                  <input
                    id="admin-passcode"
                    type="password"
                    required
                    maxLength={128}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="••••••••"
                    className={inputClass}
                  />
                </div>
                {captchaRequired && (
                  <CaptchaChallenge
                    refreshKey={captchaRefreshKey}
                    onChange={setCaptchaData}
                  />
                )}
                <button
                  type="submit"
                  disabled={busy || cooldown.secondsLeft > 0}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {cooldown.secondsLeft > 0
                    ? `Wait ${cooldown.secondsLeft}s`
                    : 'Enter admin panel'}
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 className="mt-4 font-heading text-xl font-extrabold tracking-tight text-ink">
                Admin sign in
              </h1>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink/55">
                Sign in with your administrator email and password.
              </p>

              {error && (
                <p className="mt-4 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
                  {error}
                  {cooldown.secondsLeft > 0 && (
                    <span className="mt-1 block font-semibold">
                      Try again in {cooldown.secondsLeft}s.
                    </span>
                  )}
                </p>
              )}

              <form onSubmit={handleStandardLogin} className="mt-5 space-y-3.5">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Admin email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    required
                    maxLength={160}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@helpinghands.org.pk"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-password"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Password
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    required
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={inputClass}
                  />
                </div>
                {captchaRequired && (
                  <CaptchaChallenge
                    refreshKey={captchaRefreshKey}
                    onChange={setCaptchaData}
                  />
                )}
                <button
                  type="submit"
                  disabled={busy || cooldown.secondsLeft > 0}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {cooldown.secondsLeft > 0 ? `Wait ${cooldown.secondsLeft}s` : 'Sign in'}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export function AdminPage() {
  const { siteData, user, loadingAuth } = useApp();

  if (loadingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bone">
        <LoaderCircle className="h-7 w-7 animate-spin text-maroon/60" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {siteData && <ThemeStyle settings={siteData.settings} />}
        <AdminAuthGate />
      </>
    );
  }

  if (user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-bone">
        {siteData && <ThemeStyle settings={siteData.settings} />}
        <PortalHeader user={user} logoUrl={siteData?.settings.logo_url} />
        <div className="mx-auto max-w-md px-5 py-20 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl border border-gold/30 bg-gold-soft text-gold">
            <Lock className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <h1 className="mt-5 font-heading text-xl font-extrabold tracking-tight text-ink">
            Admins only
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ink/55">
            This area is limited to foundation administrators. Ask an existing admin to grant your
            account the admin role.
          </p>
          <Link
            to="/portal"
            className="mt-6 inline-flex rounded-full bg-maroon px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-maroon-deep"
          >
            Go to my portal
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bone">
      {siteData && <ThemeStyle settings={siteData.settings} />}
      <PortalHeader user={user} logoUrl={siteData?.settings.logo_url} />
      <AdminWorkspace />
    </div>
  );
}

export default AdminPage;
