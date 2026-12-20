import React, { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Lock, LogIn, Mail, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  CaptchaChallenge,
  type CaptchaSubmission,
  useCountdown,
} from '../components/CaptchaChallenge';
import { useApp } from '../context/AppContext';
import { ApiError, apiFetch } from '../lib/api';
import { Link, useRouter } from '../lib/router';
import { ThemeStyle } from '../lib/theme';
import type { AuthUser } from '../types';

export function LoginPage() {
  const { siteData, setAuthUser, toast } = useApp();
  const { location, navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset' | 'mfa' | 'otp'>(() => {
    const p = new URLSearchParams(location.search);
    return p.get('resetToken') ? 'reset' : 'login';
  });
  const [resetToken, setResetToken] = useState(() => {
    const p = new URLSearchParams(location.search);
    return p.get('resetToken') || '';
  });
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');

  // Volunteer Gmail OTP verification state
  const [otpChallengeToken, setOtpChallengeToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendingOtp, setResendingOtp] = useState(false);

  // Anti-brute-force countdown & conditional CAPTCHA state
  const cooldown = useCountdown();
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaData, setCaptchaData] = useState<CaptchaSubmission>({});
  const [captchaRefreshKey, setCaptchaRefreshKey] = useState(0);

  const inFlightRef = useRef(false);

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

  const params = new URLSearchParams(location.search);
  const returnTo = params.get('returnTo') || '/portal';
  const safeReturnTo = /^\/(?!\/)/.test(returnTo) ? returnTo : '/portal';

  useEffect(() => {
    if (mode !== 'otp' || resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode, resendCooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || busy || cooldown.secondsLeft > 0) return;
    inFlightRef.current = true;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiFetch<{
        user?: AuthUser;
        access_token?: string;
        mfaRequired?: boolean;
        mfaChallengeToken?: string;
        otpRequired?: boolean;
        otpChallengeToken?: string;
        maskedEmail?: string;
        emailSent?: boolean;
        emailError?: string;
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
        setMode('mfa');
        setBusy(false);
        inFlightRef.current = false;
        return;
      }

      if (res.otpRequired && res.otpChallengeToken) {
        setOtpChallengeToken(res.otpChallengeToken);
        setOtpCode('');
        const targetEmail = res.maskedEmail || email.trim();
        setMaskedEmail(targetEmail);
        setMode('otp');
        if (res.emailSent === false) {
          setError(
            res.emailError ||
              'Verification email could not be sent right now. Try resending or contact the team.',
          );
          setResendCooldown(0);
        } else {
          setNotice(`We sent a 6-digit verification code to ${targetEmail}.`);
          setResendCooldown(45);
        }
        setBusy(false);
        inFlightRef.current = false;
        return;
      }

      if (res.user && res.access_token) {
        setAuthUser(res.user, res.access_token);
        navigate(res.user.role === 'admin' && safeReturnTo === '/portal' ? '/admin' : safeReturnTo);
        return;
      }
      setBusy(false);
      inFlightRef.current = false;
    } catch (err) {
      applySecurityError(err, 'Invalid email or password');
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = mfaCode.trim();
    if (busy || cooldown.secondsLeft > 0 || !mfaChallengeToken || !trimmed) return;
    setError('');
    setBusy(true);
    try {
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
      navigate('/admin');
    } catch (err) {
      applySecurityError(err, 'Invalid verification code.');
      setBusy(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = otpCode.replace(/\s+/g, '');
    if (busy || cooldown.secondsLeft > 0 || !otpChallengeToken) return;
    if (!/^\d{6}$/.test(cleaned)) {
      setError('Enter the 6-digit verification code sent to your email.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ user: AuthUser; access_token: string }>(
        '/api/auth/volunteer-otp/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            otpChallengeToken,
            code: cleaned,
            ...(captchaRequired ? captchaData : {}),
          }),
        },
      );
      resetSecurityChallenge();
      setAuthUser(res.user, res.access_token);
      navigate(safeReturnTo);
    } catch (err) {
      applySecurityError(err, 'Invalid verification code.');
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendingOtp || resendCooldown > 0 || !otpChallengeToken) return;
    setError('');
    setNotice('');
    setResendingOtp(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        maskedEmail?: string;
        emailSent?: boolean;
        emailError?: string;
        retryAfterSeconds?: number;
      }>('/api/auth/volunteer-otp/resend', {
        method: 'POST',
        body: JSON.stringify({ otpChallengeToken }),
      });
      if (res.emailSent === false) {
        setError(
          res.emailError || 'Verification email could not be sent right now. Please try again later.',
        );
      } else {
        setNotice(
          `A fresh 6-digit verification code was sent to ${res.maskedEmail || maskedEmail || 'your email'}.`,
        );
        setResendCooldown(res.retryAfterSeconds ?? 45);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification code.');
    } finally {
      setResendingOtp(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process recovery request.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || cooldown.secondsLeft > 0) return;
    setError('');
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          token: resetToken.trim(),
          newPassword,
          ...(captchaRequired ? captchaData : {}),
        }),
      });
      resetSecurityChallenge();
      toast.success('Password updated. Please log in.');
      setResetToken('');
      setNewPassword('');
      setConfirmNewPassword('');
      setMode('login');
      setNotice('Your password has been updated. Log in with your new password.');
    } catch (err) {
      applySecurityError(err, 'Invalid or expired reset link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-bone">
      {siteData && <ThemeStyle settings={siteData.settings} />}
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
        <div className="w-full max-w-md">
          <div className="mb-8 text-center">
            <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-maroon text-white">
              {mode === 'otp' || mode === 'mfa' ? (
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              ) : (
                <LogIn className="h-6 w-6" aria-hidden="true" />
              )}
            </div>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-ink">
              {mode === 'forgot'
                ? 'Reset password'
                : mode === 'reset'
                  ? 'Choose new password'
                  : mode === 'mfa'
                    ? 'Two-factor verification'
                    : mode === 'otp'
                      ? 'Verify your Gmail code'
                      : 'Welcome back'}
            </h1>
            <p className="mt-2 text-sm text-ink/55">
              {mode === 'forgot'
                ? 'Enter your volunteer account email to request a reset link'
                : mode === 'reset'
                  ? 'Enter your new volunteer account password below'
                  : mode === 'mfa'
                    ? 'Enter the 6-digit authenticator code or a single-use backup recovery code'
                    : mode === 'otp'
                      ? `Enter the 6-digit verification code sent to ${maskedEmail || 'your email'}`
                      : 'Log in to your account'}
            </p>
          </div>

          <div className="rounded-2xl border border-ink/8 bg-white p-8 shadow-sm">
            {error && (
              <p className="mb-4 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[13px] text-maroon">
                {error}
                {cooldown.secondsLeft > 0 && (
                  <span className="mt-1 block font-semibold">
                    Try again in {cooldown.secondsLeft}s.
                  </span>
                )}
              </p>
            )}
            {notice && (
              <p className="mb-4 rounded-xl bg-gold-soft px-3.5 py-2.5 text-[13px] text-[#6d4f0a]">
                {notice}
              </p>
            )}

            {mode === 'login' && (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-email"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Gmail / Email
                  </label>
                  <div className="relative mt-1.5">
                    <Mail
                      className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35"
                      aria-hidden="true"
                    />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      autoFocus
                      placeholder="you@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="h-12 w-full rounded-xl border border-ink/12 bg-white pl-10 pr-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="login-password"
                      className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setNotice('');
                        setMode('forgot');
                      }}
                      className="text-[11px] font-semibold text-maroon/80 hover:text-maroon hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative mt-1.5">
                    <Lock
                      className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      maxLength={128}
                      className="h-12 w-full rounded-xl border border-ink/12 bg-white pl-10 pr-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
                    />
                  </div>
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
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {busy
                    ? 'Checking credentials...'
                    : cooldown.secondsLeft > 0
                      ? `Wait ${cooldown.secondsLeft}s`
                      : 'Log in'}
                </button>
              </form>
            )}

            {mode === 'otp' && (
              <form onSubmit={handleOtpSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-otp-code"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    6-digit Gmail verification code
                  </label>
                  <input
                    id="login-otp-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoFocus
                    placeholder="000000"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                    className="mt-1.5 h-12 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-center font-mono text-lg tracking-[0.35em] text-ink outline-none transition focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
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
                  disabled={busy || cooldown.secondsLeft > 0 || otpCode.length !== 6}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {cooldown.secondsLeft > 0
                    ? `Wait ${cooldown.secondsLeft}s`
                    : 'Verify & open portal'}
                </button>

                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={resendingOtp || resendCooldown > 0}
                    className="inline-flex items-center gap-1.5 font-semibold text-maroon transition hover:underline disabled:cursor-not-allowed disabled:text-ink/35 disabled:no-underline"
                  >
                    {resendingOtp ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {resendCooldown > 0
                      ? `Resend code (${resendCooldown}s)`
                      : 'Resend code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNotice('');
                      setOtpChallengeToken('');
                      setOtpCode('');
                      setResendCooldown(0);
                      setMode('login');
                    }}
                    className="font-semibold text-ink/55 hover:text-maroon"
                  >
                    Back to login
                  </button>
                </div>
              </form>
            )}

            {mode === 'mfa' && (
              <form onSubmit={handleMfaSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-mfa-code"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Authenticator or recovery code
                  </label>
                  <input
                    id="login-mfa-code"
                    type="text"
                    autoComplete="one-time-code"
                    maxLength={16}
                    autoFocus
                    placeholder="123456 or XXXX-XXXX"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    required
                    className="mt-1.5 h-12 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-center font-mono text-base tracking-[0.2em] text-ink outline-none transition focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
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
                  disabled={busy || cooldown.secondsLeft > 0 || !mfaCode.trim()}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {cooldown.secondsLeft > 0
                    ? `Wait ${cooldown.secondsLeft}s`
                    : 'Verify & continue'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMfaChallengeToken('');
                    setMfaCode('');
                    setMode('login');
                  }}
                  className="w-full text-center text-xs font-semibold text-ink/55 hover:text-maroon"
                >
                  Back to password login
                </button>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Volunteer account email
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="mt-1.5 h-12 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  Send reset link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('login');
                  }}
                  className="w-full text-center text-xs font-semibold text-ink/55 hover:text-maroon"
                >
                  Back to login
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleResetSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="reset-new-pw"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    New password
                  </label>
                  <input
                    id="reset-new-pw"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    maxLength={128}
                    className="mt-1.5 h-12 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
                  />
                </div>
                <div>
                  <label
                    htmlFor="reset-confirm-pw"
                    className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="reset-confirm-pw"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Repeat password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                    maxLength={128}
                    className="mt-1.5 h-12 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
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
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
                >
                  {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {cooldown.secondsLeft > 0
                    ? `Wait ${cooldown.secondsLeft}s`
                    : 'Update password'}
                </button>
              </form>
            )}
          </div>

          <p className="mt-6 text-center text-sm text-ink/55">
            New volunteer?{' '}
            <Link to="/join" className="font-semibold text-maroon hover:underline">
              Join as a Volunteer
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export function RegisterPage() {
  const { siteData, setAuthUser } = useApp();
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cooldown = useCountdown();
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaData, setCaptchaData] = useState<CaptchaSubmission>({});
  const [captchaRefreshKey, setCaptchaRefreshKey] = useState(0);
  const inFlightRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || busy || cooldown.secondsLeft > 0) return;
    setError('');
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await apiFetch<{ user: AuthUser; access_token: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            ...(captchaRequired ? captchaData : {}),
          }),
        },
      );
      setAuthUser(res.user, res.access_token);
      navigate('/join');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
      if (err instanceof ApiError) {
        if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
          cooldown.start(err.retryAfterSeconds);
        }
        if (err.captchaRequired) {
          setCaptchaRequired(true);
          setCaptchaRefreshKey((k) => k + 1);
        }
      }
      setBusy(false);
      inFlightRef.current = false;
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-bone">
      {siteData && <ThemeStyle settings={siteData.settings} />}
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
        <div className="w-full max-w-md">
          <div className="mb-8 text-center">
            <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-maroon text-white">
              <UserPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-ink">
              Create a Volunteer Account
            </h1>
            <p className="mt-2 text-sm text-ink/55">
              Sign up to submit and track your volunteer application
            </p>
          </div>

          <div className="rounded-2xl border border-ink/8 bg-white p-8 shadow-sm">
            {error && (
              <p className="mb-4 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[13px] text-maroon">
                {error}
              </p>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="reg-email"
                  className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                >
                  Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="mt-1.5 h-12 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                >
                  Password
                </label>
                <input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="mt-1.5 h-12 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-confirm"
                  className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
                >
                  Confirm password
                </label>
                <input
                  id="reg-confirm"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Repeat password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                  className="mt-1.5 h-12 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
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
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
              >
                {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                {cooldown.secondsLeft > 0 ? `Wait ${cooldown.secondsLeft}s` : 'Create account'}
              </button>
            </form>
          </div>

          <p className="mt-6 text-center text-sm text-ink/55">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-maroon hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
