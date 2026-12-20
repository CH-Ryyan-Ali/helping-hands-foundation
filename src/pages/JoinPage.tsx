import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  LoaderCircle,
  LogIn,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  CaptchaChallenge,
  type CaptchaSubmission,
  useCountdown,
} from '../components/CaptchaChallenge';
import { VOLUNTEER_ROLES } from '../data/siteConstants';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch, getUploadClaimToken, uploadImageFile } from '../lib/api';
import { Link, useRouter } from '../lib/router';
import { ThemeStyle } from '../lib/theme';
import type { AuthUser, VolunteerRecord } from '../types';

export function JoinPage() {
  const { siteData, loadingSite, user, loadingAuth, setAuthUser, toast } = useApp();
  const { navigate } = useRouter();

  const [step, setStep] = useState<'details' | 'photo' | 'account'>('details');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Islamabad');
  const [roleTitle, setRoleTitle] = useState(VOLUNTEER_ROLES[0]);
  const [motivation, setMotivation] = useState('');
  const [photo, setPhoto] = useState({ url: '', preview: '' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [existingApplication, setExistingApplication] = useState<VolunteerRecord | null>(null);
  const cooldown = useCountdown();
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaData, setCaptchaData] = useState<CaptchaSubmission>({});
  const [captchaRefreshKey, setCaptchaRefreshKey] = useState(0);
  const inFlightRef = useRef(false);
  const previewUrlRef = useRef('');

  const isLoggedIn = Boolean(user);
  const steps = isLoggedIn
    ? ['Your details', 'Photo & motivation']
    : ['Your details', 'Photo & motivation', 'Account'];
  const stepIndex = step === 'details' ? 0 : step === 'photo' ? 1 : 2;

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (loadingAuth || !user) {
      setExistingApplication(null);
      return;
    }
    let cancelled = false;
    apiFetch<{ volunteer: VolunteerRecord | null }>('/api/volunteers/me')
      .then((res) => {
        if (!cancelled && res.volunteer) {
          setExistingApplication(res.volunteer);
        }
      })
      .catch(() => {
        // ignore check failure
      });
    return () => {
      cancelled = true;
    };
  }, [loadingAuth, user]);

  const inputClass =
    'mt-1.5 h-11 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10';

  const submitApplication = async (includeAccount: boolean) => {
    if (inFlightRef.current || cooldown.secondsLeft > 0) return;
    inFlightRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        honeypot,
        full_name: fullName.trim(),
        phone: phone.trim(),
        city,
        role_title: roleTitle,
        motivation: motivation.trim(),
        photo_url: photo.url || '',
        ...(photo.url && getUploadClaimToken(photo.url)
          ? { photo_claim_token: getUploadClaimToken(photo.url) }
          : {}),
        ...(captchaRequired ? captchaData : {}),
      };
      if (includeAccount) {
        payload.email = email.trim();
        payload.password = password;
      }
      const res = await apiFetch<{
        volunteer: VolunteerRecord;
        access_token?: string;
        user: AuthUser;
      }>('/api/volunteers/apply', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCaptchaRequired(false);
      setCaptchaData({});
      cooldown.clear();
      if (res.access_token && res.user) {
        setAuthUser(res.user, res.access_token);
      }
      toast.success('Application submitted');
      navigate('/portal?submitted=1');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setError(msg || 'Please check the details you entered and try again.');
      if (err instanceof ApiError) {
        if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
          cooldown.start(err.retryAfterSeconds);
        }
        if (err.captchaRequired) {
          setCaptchaRequired(true);
          setCaptchaRefreshKey((k) => k + 1);
        }
      }
    } finally {
      setSubmitting(false);
      inFlightRef.current = false;
    }
  };

  const handleDetailsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.trim().length < 6 || !/^[+\d\s()-]{6,24}$/.test(phone.trim())) {
      setError('Please enter a valid contact number.');
      return;
    }
    setStep('photo');
  };

  const handlePhotoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    setError('');
    if (motivation.trim().length < 10) {
      setError('Tell us briefly why you want to join (at least 10 characters).');
      return;
    }
    if (isLoggedIn) {
      await submitApplication(false);
      return;
    }
    setStep('account');
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid Gmail or email address.');
      return;
    }
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    await submitApplication(true);
  };

  if (loadingSite || !siteData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bone">
        <LoaderCircle className="h-7 w-7 animate-spin text-maroon/60" />
      </div>
    );
  }

  const { settings } = siteData;
  const initials = (fullName || 'HH')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-screen bg-bone">
      <ThemeStyle settings={settings} />
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandLogo logoUrl={settings.logo_url} imageClassName="h-11 w-16" />
        </Link>
        <div className="flex items-center gap-3 sm:gap-5">
          {!isLoggedIn && (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-full border border-ink/12 bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-ink/75 transition hover:border-maroon/40 hover:text-maroon"
            >
              <LogIn className="h-3.5 w-3.5 text-maroon" />
              <span className="hidden sm:inline">Already have an account?</span> Login
            </Link>
          )}
          <Link
            to="/"
            className="text-[13px] font-semibold text-ink/50 transition hover:text-maroon"
          >
            Back to site
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-3xl px-5 pb-20 pt-2 sm:px-8">
        <div className="rounded-3xl border border-ink/8 bg-white p-6 shadow-[0_30px_70px_-50px_rgba(31,41,55,0.5)] sm:p-9">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-soft px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-maroon">
            <UserPlus className="h-3.5 w-3.5" />
            Volunteer application
          </span>

          <h1 className="mt-4 font-heading text-[1.8rem] font-extrabold leading-tight tracking-[-0.02em] text-ink sm:text-[2.1rem]">
            Join as a Volunteer
          </h1>
          <p className="mt-2 text-[14.5px] leading-relaxed text-ink/55">
            Tell us who you are and where you'd like to serve. Every application is reviewed by
            our team before portal access is granted.
          </p>

          {existingApplication ? (
            <div className="mt-6 rounded-2xl border border-gold/40 bg-gold-soft/50 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#7a5c11]" />
                <div>
                  <p className="font-heading text-[15px] font-bold text-ink">
                    You already have a volunteer application on file
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink/65">
                    ID{' '}
                    <span className="font-mono font-semibold text-maroon">
                      {existingApplication.volunteer_id}
                    </span>{' '}
                    is currently marked{' '}
                    <span className="font-semibold text-ink">{existingApplication.status}</span>.
                    Visit your Volunteer Portal to view your status or digital ID card.
                  </p>
                  <Link
                    to="/portal"
                    className="mt-4 inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-maroon-deep"
                  >
                    Go to Volunteer Portal
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-6 flex items-center gap-2" aria-label="Application steps">
                {steps.map((label, idx) => (
                  <div key={label} className="flex flex-1 items-center gap-2">
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[10px] font-bold transition ${
                        idx < stepIndex
                          ? 'bg-gold text-[#3b2a05]'
                          : idx === stepIndex
                            ? 'bg-maroon text-white'
                            : 'bg-ink/8 text-ink/40'
                      }`}
                    >
                      {idx < stepIndex ? <Check className="h-3 w-3" /> : idx + 1}
                    </span>
                    <span
                      className={`hidden text-[11px] font-semibold uppercase tracking-[0.1em] sm:block ${
                        idx === stepIndex ? 'text-maroon' : 'text-ink/35'
                      }`}
                    >
                      {label}
                    </span>
                    {idx < steps.length - 1 && (
                      <span className="h-px flex-1 bg-ink/10" aria-hidden="true" />
                    )}
                  </div>
                ))}
              </div>

              {error && (
                <p
                  role="alert"
                  className="mt-5 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[13px] leading-snug text-maroon"
                >
                  {error}
                  {cooldown.secondsLeft > 0 && (
                    <span className="mt-1 block font-semibold">
                      Try again in {cooldown.secondsLeft}s.
                    </span>
                  )}
                </p>
              )}

              {step === 'details' && (
                <form onSubmit={handleDetailsSubmit} className="mt-6 space-y-4">
                  <input
                    type="text"
                    name="company"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    className="sr-only"
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="join-name"
                        className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                      >
                        Full name
                      </label>
                      <input
                        id="join-name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your full name"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="join-phone"
                        className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                      >
                        Phone / WhatsApp
                      </label>
                      <input
                        id="join-phone"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+92 300 000 0000"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="join-city"
                        className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                      >
                        Chapter
                      </label>
                      <select
                        id="join-city"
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
                        htmlFor="join-role"
                        className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                      >
                        Preferred role
                      </label>
                      <select
                        id="join-role"
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value)}
                        className={inputClass}
                      >
                        {VOLUNTEER_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep"
                  >
                    Continue
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {!isLoggedIn && (
                    <p className="text-center text-[12.5px] text-ink/50">
                      Already have an account?{' '}
                      <Link to="/login" className="font-semibold text-maroon hover:underline">
                        Login
                      </Link>
                    </p>
                  )}
                </form>
              )}

              {step === 'photo' && (
                <form onSubmit={handlePhotoSubmit} className="mt-6 space-y-5">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45">
                      Profile photo
                    </span>
                    <div className="mt-2 flex flex-wrap items-center gap-4 rounded-2xl border border-ink/10 bg-bone/50 p-4">
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-white">
                        {photo.preview ? (
                          <img
                            src={photo.preview}
                            alt="Selected profile"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center text-ink/25">
                            <Upload className="h-5 w-5" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-1 flex-wrap items-center gap-2.5">
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink/12 bg-white px-4 py-2 text-[12.5px] font-semibold text-ink/70 transition hover:border-maroon/40 hover:text-maroon">
                          {uploading ? (
                            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          {uploading
                            ? 'Uploading…'
                            : photo.preview
                              ? 'Replace photo'
                              : 'Upload photo'}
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
                                if (previewUrlRef.current) {
                                  URL.revokeObjectURL(previewUrlRef.current);
                                }
                                const objectUrl = URL.createObjectURL(file);
                                previewUrlRef.current = objectUrl;
                                setPhoto({ url, preview: objectUrl });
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
                        {photo.url && (
                          <button
                            type="button"
                            onClick={() => {
                              if (previewUrlRef.current) {
                                URL.revokeObjectURL(previewUrlRef.current);
                                previewUrlRef.current = '';
                              }
                              setPhoto({ url: '', preview: '' });
                            }}
                            className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold text-ink/50 transition hover:text-maroon"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </button>
                        )}
                        <p className="w-full text-[11.5px] text-ink/45">
                          Shown on your digital Volunteer ID card and verification page.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="join-motivation"
                      className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                    >
                      Why do you want to join?
                    </label>
                    <textarea
                      id="join-motivation"
                      value={motivation}
                      onChange={(e) => setMotivation(e.target.value)}
                      rows={4}
                      placeholder="A few lines about your experience and what you'd like to work on."
                      className="mt-1.5 w-full resize-none rounded-xl border border-ink/12 bg-white px-3.5 py-3 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
                    />
                  </div>

                  {isLoggedIn && captchaRequired && (
                    <CaptchaChallenge
                      refreshKey={captchaRefreshKey}
                      onChange={setCaptchaData}
                    />
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setStep('details');
                      }}
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 transition hover:border-maroon/35 hover:text-maroon"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || uploading || (isLoggedIn && cooldown.secondsLeft > 0)}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                    >
                      {submitting && <LoaderCircle className="h-4 w-4 animate-spin" />}
                      {isLoggedIn
                        ? cooldown.secondsLeft > 0
                          ? `Wait ${cooldown.secondsLeft}s`
                          : 'Submit application'
                        : 'Continue'}
                      {!submitting && !isLoggedIn && <ArrowRight className="h-4 w-4" />}
                    </button>
                  </div>

                  {!isLoggedIn && (
                    <p className="text-center text-[12.5px] text-ink/50">
                      Already have an account?{' '}
                      <Link to="/login" className="font-semibold text-maroon hover:underline">
                        Login
                      </Link>
                    </p>
                  )}
                </form>
              )}

              {step === 'account' && (
                <form onSubmit={handleAccountSubmit} className="mt-6 space-y-4">
                  <div className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-bone/70 p-3.5">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-white">
                      {photo.preview ? (
                        <img
                          src={photo.preview}
                          alt={fullName}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center font-heading text-sm font-extrabold text-maroon/60">
                          {initials || 'HH'}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-heading text-sm font-bold text-ink">
                        {fullName}
                      </p>
                      <p className="truncate text-[12px] text-ink/55">
                        {city} Chapter · {roleTitle}
                      </p>
                    </div>
                  </div>

                  <p className="rounded-xl bg-bone px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink/60">
                    Enter your Gmail or email address and create a password. Next time you log in,
                    we will send a verification code to this email before opening your portal.
                  </p>

                  <div>
                    <label
                      htmlFor="join-email"
                      className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                    >
                      Gmail / Email address
                    </label>
                    <input
                      id="join-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className={inputClass}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="join-password"
                        className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                      >
                        Create password
                      </label>
                      <input
                        id="join-password"
                        type="password"
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="join-confirm"
                        className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                      >
                        Confirm password
                      </label>
                      <input
                        id="join-confirm"
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {captchaRequired && (
                    <CaptchaChallenge
                      refreshKey={captchaRefreshKey}
                      onChange={setCaptchaData}
                    />
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setStep('photo');
                      }}
                      className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 transition hover:border-maroon/35 hover:text-maroon"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || cooldown.secondsLeft > 0}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                    >
                      {submitting && <LoaderCircle className="h-4 w-4 animate-spin" />}
                      {cooldown.secondsLeft > 0
                        ? `Wait ${cooldown.secondsLeft}s`
                        : 'Complete registration'}
                    </button>
                  </div>

                  <p className="text-center text-[12.5px] text-ink/50">
                    Already have an account?{' '}
                    <Link to="/login" className="font-semibold text-maroon hover:underline">
                      Login
                    </Link>
                  </p>
                </form>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
