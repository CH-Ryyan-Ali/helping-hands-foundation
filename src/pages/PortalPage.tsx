import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock3,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  ShieldCheck,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { VolunteerIdCard3D } from '../components/VolunteerIdCard3D';
import { VolunteerPhoto } from '../components/VolunteerPhoto';
import { SITE_CONTACT } from '../data/siteConstants';
import { useApp } from '../context/AppContext';
import { apiFetch, uploadImageFile } from '../lib/api';
import { Link, useRouter } from '../lib/router';
import { ThemeStyle } from '../lib/theme';
import type { AuthUser, VolunteerRecord } from '../types';

export function PortalHeader({
  user,
  logoUrl,
}: {
  user: AuthUser | null;
  logoUrl?: string;
}) {
  const { logout } = useApp();
  const { location, navigate } = useRouter();
  const isAdminRoute = location.pathname.replace(/\/+$/, '') === '/admin';

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="border-b border-ink/8 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3.5 sm:gap-3 sm:px-8 sm:py-4">
        <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
          <BrandLogo logoUrl={logoUrl} imageClassName="h-10 w-14 sm:h-11 sm:w-16" />
        </Link>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isAdminRoute ? (
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-ink/12 px-3 py-1.5 text-[11.5px] font-semibold text-ink/65 transition hover:border-maroon/40 hover:text-maroon sm:px-3.5 sm:py-2 sm:text-[12px]"
            >
              View site
            </Link>
          ) : (
            user?.role === 'admin' && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-full border border-maroon/20 px-3 py-1.5 text-[11.5px] font-semibold text-maroon transition hover:border-maroon/45 hover:bg-maroon-soft sm:px-3.5 sm:py-2 sm:text-[12px]"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Admin panel
              </Link>
            )
          )}
          <span className="hidden max-w-[180px] truncate text-[12px] text-ink/40 sm:block">
            {user?.email}
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold text-ink/50 transition hover:text-maroon sm:px-3 sm:py-2 sm:text-[12px]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}

function formatMonthYear(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function EditVolunteerModal({
  volunteer,
  onClose,
  onSaved,
}: {
  volunteer: VolunteerRecord;
  onClose: () => void;
  onSaved: (next: VolunteerRecord) => void;
}) {
  const { toast } = useApp();
  const [fullName, setFullName] = useState(volunteer.full_name || '');
  const [phone, setPhone] = useState(volunteer.phone || '');
  const [city, setCity] = useState(volunteer.city || 'Islamabad');
  const [roleTitle, setRoleTitle] = useState(volunteer.role_title || '');
  const [motivation, setMotivation] = useState(volunteer.motivation || '');
  const [photoUrl, setPhotoUrl] = useState(volunteer.photo_url || '');
  const [localPreview, setLocalPreview] = useState('');
  const previewRef = useRef('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const inputClass =
    'mt-1.5 h-11 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    setError('');
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.trim().length < 6 || !/^[+\d\s()-]{6,24}$/.test(phone.trim())) {
      setError('Please enter a valid contact number.');
      return;
    }
    if (roleTitle.trim().length < 2) {
      setError('Please enter your post or role.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ volunteer: VolunteerRecord }>('/api/volunteers/me', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim(),
          city,
          role_title: roleTitle.trim(),
          motivation: motivation.trim(),
          photo_url: photoUrl,
        }),
      });
      toast.success('Volunteer profile updated');
      onSaved(res.volunteer);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save your changes. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-ink/40 hover:bg-bone hover:text-maroon"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="font-heading text-lg font-extrabold tracking-tight text-ink">
          Edit your information
        </h2>
        <p className="mt-1 text-[13px] text-ink/55">
          Changes appear on your portal and on your 3D ID card straight away.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45">
              Profile photo
            </span>
            <div className="mt-1.5 flex items-center gap-3">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-bone">
                <VolunteerPhoto
                  src={localPreview || photoUrl}
                  alt="Profile preview"
                  className="h-full w-full object-cover"
                  fallback={
                    <div className="grid h-full w-full place-items-center text-ink/25">
                      <Upload className="h-4 w-4" />
                    </div>
                  }
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink/12 px-4 py-2 text-[12.5px] font-semibold text-ink/65 transition hover:border-maroon/40 hover:text-maroon">
                {uploading ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploading ? 'Uploading…' : 'Change photo'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setUploading(true);
                    setError('');
                    try {
                      const url = await uploadImageFile(file, 'private_volunteer');
                      if (previewRef.current) {
                        URL.revokeObjectURL(previewRef.current);
                      }
                      const objUrl = URL.createObjectURL(file);
                      previewRef.current = objUrl;
                      setLocalPreview(objUrl);
                      setPhotoUrl(url);
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "We couldn't upload that photo. Try a smaller image.",
                      );
                    } finally {
                      setUploading(false);
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-name"
                className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
              >
                Full name
              </label>
              <input
                id="edit-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="edit-phone"
                className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
              >
                Phone / WhatsApp
              </label>
              <input
                id="edit-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-city"
                className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
              >
                Chapter
              </label>
              <select
                id="edit-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={inputClass}
              >
                <option value="Islamabad">Islamabad</option>
                <option value="Peshawar">Peshawar</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="edit-role"
                className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
              >
                Post / role
              </label>
              <input
                id="edit-role"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-motivation"
              className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
            >
              About you
            </label>
            <textarea
              id="edit-motivation"
              value={motivation}
              onChange={(e) => setMotivation(e.target.value)}
              rows={3}
              className="mt-1.5 w-full resize-none rounded-xl border border-ink/12 bg-white px-3.5 py-3 text-sm text-ink outline-none transition focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] leading-snug text-maroon">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 transition hover:border-maroon/35 hover:text-maroon"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
            >
              {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              Save changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ApprovedVolunteerView({
  volunteer,
  onUpdated,
}: {
  volunteer: VolunteerRecord;
  onUpdated: (v: VolunteerRecord) => void;
}) {
  const [editing, setEditing] = useState(false);
  const joined = formatMonthYear(volunteer.member_since);
  const initials = (volunteer.full_name || '')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const cardData = {
    name: volunteer.full_name,
    role: volunteer.role_title,
    id: volunteer.volunteer_id,
    chapter: `${volunteer.city} Chapter`,
    joined,
    photo: volunteer.photo_url,
    timeline: [
      { date: joined, label: `Joined ${volunteer.city} chapter` },
      { date: 'Active', label: 'Portal access granted' },
    ],
  };

  const infoBoxes = [
    { icon: Calendar, label: 'Member since', value: joined },
    { icon: MapPin, label: 'Chapter', value: volunteer.city },
  ];

  return (
    <>
      <section className="relative overflow-hidden bg-maroon-deep">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full bg-[radial-gradient(circle_at_center,hsl(var(--gold)/0.2),transparent_65%)]"
        />
        <div className="relative mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border-2 border-gold/50 bg-white/10 sm:h-28 sm:w-28">
              <VolunteerPhoto
                src={volunteer.photo_url}
                alt={volunteer.full_name}
                className="h-full w-full object-cover"
                fallback={
                  <div className="grid h-full w-full place-items-center font-heading text-2xl font-extrabold text-gold">
                    {initials || 'HH'}
                  </div>
                }
              />
            </div>

            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gold px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#3b2a05]">
                <ShieldCheck className="h-3 w-3" />
                {volunteer.status} volunteer
              </span>
              <h1 className="mt-3 font-heading text-[2rem] font-extrabold leading-tight tracking-[-0.02em] text-white sm:text-[2.6rem]">
                {volunteer.full_name}
              </h1>
              <p className="mt-1 text-[15px] font-medium text-gold">{volunteer.role_title}</p>
              <p className="mt-1.5 text-[12.5px] text-white/45">
                {volunteer.city} chapter · Member since {joined}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/25 px-5 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:border-gold/60 hover:text-gold"
            >
              <Pencil className="h-4 w-4" />
              Edit information
            </button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-5 sm:px-8">
        <div className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-ink/8 bg-ink/8">
          {infoBoxes.map((box) => (
            <div key={box.label} className="bg-white px-5 py-5">
              <box.icon className="h-4 w-4 text-gold" strokeWidth={1.8} />
              <p className="mt-2.5 font-heading text-xl font-extrabold tracking-tight text-ink">
                {box.value}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink/40">
                {box.label}
              </p>
            </div>
          ))}
        </div>

        <section className="py-10">
          <div className="rounded-3xl border border-ink/8 bg-white p-6 sm:p-9">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="h-px w-8 bg-gold" />
                <span className="font-heading text-[10px] font-bold uppercase tracking-[0.2em] text-maroon">
                  Digital volunteer ID
                </span>
              </div>
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink/35">
                Move to tilt · click to flip
              </p>
            </div>

            <div className="mt-7 rounded-2xl bg-bone p-6 sm:p-10">
              <VolunteerIdCard3D volunteer={cardData} />
            </div>

            <p className="mt-5 text-[12.5px] leading-relaxed text-ink/45">
              This card is issued by Helping Hands Foundation and updates the moment you edit your
              profile. Show the QR panel at any chapter event for check-in.
            </p>
          </div>
        </section>
      </div>

      {editing && (
        <EditVolunteerModal
          volunteer={volunteer}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setEditing(false);
            onUpdated(updated);
          }}
        />
      )}
    </>
  );
}

const STATUS_COPY = {
  Pending: {
    title: 'Your application is under review',
    body: "An administrator reviews every application before portal access is granted. You'll see your ID card here as soon as you're approved.",
    badge: 'Pending approval',
  },
  Rejected: {
    title: "Your application wasn't approved",
    body: 'This can happen when a chapter is at capacity. Write to us and our team will explain what to do next.',
    badge: 'Not approved',
  },
};

function PendingOrRejectedView({
  volunteer,
  justSubmitted = false,
}: {
  volunteer: VolunteerRecord;
  justSubmitted?: boolean;
}) {
  const copy = volunteer.status === 'Rejected' ? STATUS_COPY.Rejected : STATUS_COPY.Pending;
  const initials = (volunteer.full_name || '')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="mx-auto max-w-3xl px-5 py-12 sm:px-8">
      {justSubmitted && volunteer.status === 'Pending' && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold-soft px-4 py-3.5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#7a5c11]" />
          <p className="text-[13.5px] leading-relaxed text-ink/80">
            Application submitted — your ID{' '}
            <span className="font-mono font-semibold text-maroon">{volunteer.volunteer_id}</span>{' '}
            is reserved while our team reviews your details. Your digital Volunteer ID Card and QR
            verification will activate here once approved.
          </p>
        </div>
      )}
      <div className="overflow-hidden rounded-3xl border border-ink/8 bg-white">
        <div className="flex flex-wrap items-center gap-4 border-b border-ink/8 bg-bone/60 p-6 sm:p-8">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-white">
            <VolunteerPhoto
              src={volunteer.photo_url}
              alt={volunteer.full_name}
              className="h-full w-full object-cover"
              fallback={
                <div className="grid h-full w-full place-items-center font-heading text-lg font-extrabold text-maroon/40">
                  {initials || 'HH'}
                </div>
              }
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-lg font-bold text-ink">
              {volunteer.full_name}
            </p>
            <p className="text-[13px] text-maroon">{volunteer.role_title}</p>
            <p className="mt-0.5 break-all font-mono text-[11.5px] text-ink/45">
              {volunteer.volunteer_id} · {volunteer.email}
            </p>
          </div>
          <span
            className={`ml-auto shrink-0 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] ${
              volunteer.status === 'Rejected'
                ? 'bg-red-50 text-red-600'
                : 'bg-gold-soft text-[#7a5c11]'
            }`}
          >
            {copy.badge}
          </span>
        </div>

        <div className="p-6 sm:p-8">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-gold/30 bg-gold-soft text-gold">
            <Clock3 className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <h1 className="mt-4 font-heading text-xl font-extrabold tracking-tight text-ink">
            {copy.title}
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ink/60">{copy.body}</p>

          <dl className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-ink/8 bg-bone/50 px-4 py-3">
              <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
                Chapter
              </dt>
              <dd className="mt-0.5 text-sm font-medium text-ink/75">{volunteer.city}</dd>
            </div>
            <div className="rounded-xl border border-ink/8 bg-bone/50 px-4 py-3">
              <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/40">
                Application date
              </dt>
              <dd className="mt-0.5 text-sm font-medium text-ink/75">
                {formatMonthYear(volunteer.member_since)}
              </dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-full border border-ink/12 px-5 py-2.5 text-[13px] font-semibold text-ink/65 transition hover:border-maroon/35 hover:text-maroon"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to the website
            </Link>
            <a
              href={`mailto:${SITE_CONTACT.email}`}
              className="inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-maroon-deep"
            >
              <Mail className="h-4 w-4" />
              Contact the team
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function NoApplicationView() {
  return (
    <div className="mx-auto max-w-xl px-5 py-20 sm:px-8">
      <div className="rounded-3xl border border-ink/8 bg-white p-8 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl border border-gold/30 bg-gold-soft text-gold">
          <UserPlus className="h-5 w-5" strokeWidth={1.8} />
        </span>
        <h1 className="mt-5 font-heading text-xl font-extrabold tracking-tight text-ink">
          No volunteer application yet
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ink/55">
          Your account is ready, but we don't have an application linked to it. Submit one and
          your portal will appear here once it's approved.
        </p>
        <Link
          to="/join"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-3 text-sm font-semibold text-white transition hover:bg-maroon-deep"
        >
          Apply to volunteer
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

export function PortalPage() {
  const { siteData, user, loadingAuth } = useApp();
  const { location, navigate } = useRouter();
  const [volunteer, setVolunteer] = useState<VolunteerRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const justSubmitted = new URLSearchParams(location.search).get('submitted') === '1';

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ volunteer: VolunteerRecord | null }>('/api/volunteers/me');
      setVolunteer(res.volunteer);
    } catch {
      setVolunteer(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loadingAuth) return;
    if (!user) {
      navigate('/login?returnTo=/portal', { replace: true });
      return;
    }
    loadProfile();
  }, [loadingAuth, user, navigate, loadProfile]);

  if (loadingAuth || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bone">
        <LoaderCircle className="h-7 w-7 animate-spin text-maroon/60" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bone">
      {siteData && <ThemeStyle settings={siteData.settings} />}
      <PortalHeader user={user} logoUrl={siteData?.settings.logo_url} />
      <main id="main-content">
        {!volunteer ? (
          <NoApplicationView />
        ) : volunteer.status === 'Approved' ? (
          <ApprovedVolunteerView volunteer={volunteer} onUpdated={setVolunteer} />
        ) : (
          <PendingOrRejectedView volunteer={volunteer} justSubmitted={justSubmitted} />
        )}
      </main>
    </div>
  );
}
