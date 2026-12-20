import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  MapPin,
  QrCode,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { VolunteerPhoto } from '../components/VolunteerPhoto';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import { Link, useRouter } from '../lib/router';
import { ThemeStyle } from '../lib/theme';
import type { PublicVolunteerVerification } from '../types';

function formatMonthYear(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function VerifyPage({ initialId = '' }: { initialId?: string }) {
  const { siteData } = useApp();
  const { location, navigate } = useRouter();
  const params = new URLSearchParams(location.search);
  const queryId = (initialId || params.get('id') || '').trim().toUpperCase();

  const [inputId, setInputId] = useState(queryId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicVolunteerVerification | null>(null);

  const runLookup = useCallback(async (idToVerify: string) => {
    const cleaned = idToVerify.trim().toUpperCase();
    if (!cleaned) {
      setResult(null);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<PublicVolunteerVerification>(
        `/api/volunteers/verify/${encodeURIComponent(cleaned)}`,
      );
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(
        err instanceof Error ? err.message : 'Could not verify this volunteer ID right now.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (queryId) {
      setInputId(queryId);
      runLookup(queryId);
    }
  }, [queryId, runLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputId.trim().toUpperCase();
    if (!cleaned) {
      setError('Enter a volunteer ID such as HHF-V-0001.');
      return;
    }
    navigate(`/verify?id=${encodeURIComponent(cleaned)}`, { replace: true });
    runLookup(cleaned);
  };

  return (
    <div className="min-h-screen bg-bone">
      {siteData && <ThemeStyle settings={siteData.settings} />}
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandLogo logoUrl={siteData?.settings.logo_url} imageClassName="h-11 w-16" />
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink/55 transition hover:text-maroon"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to site
        </Link>
      </header>

      <main id="main-content" className="mx-auto max-w-2xl px-5 pb-20 pt-2 sm:px-8">
        <div className="rounded-3xl border border-ink/8 bg-white p-6 shadow-[0_30px_70px_-50px_rgba(31,41,55,0.5)] sm:p-9">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-soft px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-maroon">
            <QrCode className="h-3.5 w-3.5" />
            Official ID Verification
          </span>

          <h1 className="mt-4 font-heading text-[1.75rem] font-extrabold leading-tight tracking-[-0.02em] text-ink sm:text-[2.1rem]">
            Verify a Helping Hands Volunteer
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ink/60">
            Scan the QR code on a volunteer ID card or enter the ID number below to confirm their
            active status directly from our foundation registry.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <label htmlFor="verify-id-input" className="sr-only">
                Volunteer ID number
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35"
                aria-hidden="true"
              />
              <input
                id="verify-id-input"
                value={inputId}
                onChange={(e) => setInputId(e.target.value.toUpperCase())}
                placeholder="HHF-V-0001"
                className="h-11 w-full rounded-xl border border-ink/12 bg-bone/40 pl-10 pr-3.5 font-mono text-sm uppercase text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:bg-white focus:ring-4 focus:ring-maroon/10"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-maroon px-6 text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
            >
              {loading && <LoaderCircle className="h-4 w-4 animate-spin" />}
              Verify ID
            </button>
          </form>

          {error && (
            <p className="mt-5 flex items-center gap-2 rounded-xl bg-maroon-soft px-4 py-3 text-[13px] text-maroon">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          {loading && !result && (
            <div className="mt-8 flex justify-center py-6">
              <LoaderCircle className="h-6 w-6 animate-spin text-maroon/60" />
            </div>
          )}

          {!loading && result && (
            <div className="mt-7">
              {result.verified ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-emerald-500/30 bg-white">
                      <VolunteerPhoto
                        src={result.photo_url}
                        alt={result.full_name || 'Verified volunteer'}
                        className="h-full w-full object-cover"
                        fallback={
                          <div className="grid h-full w-full place-items-center font-heading text-lg font-extrabold text-maroon/60">
                            {(result.full_name || 'HH').slice(0, 2).toUpperCase()}
                          </div>
                        }
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verified Active Volunteer
                      </span>
                      <h2 className="mt-2 font-heading text-xl font-extrabold text-ink">
                        {result.full_name}
                      </h2>
                      <p className="text-[13px] font-semibold text-maroon">{result.role_title}</p>
                    </div>
                  </div>

                  <dl className="mt-5 grid gap-3 border-t border-emerald-200/70 pt-4 sm:grid-cols-3">
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
                        Permanent ID
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-1.5 font-mono text-[13px] font-bold text-ink">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                        {result.volunteer_id}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
                        Chapter
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-1.5 text-[13px] font-medium text-ink">
                        <MapPin className="h-3.5 w-3.5 text-maroon/70" />
                        {result.city} Chapter
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
                        Registered
                      </dt>
                      <dd className="mt-0.5 flex items-center gap-1.5 text-[13px] font-medium text-ink">
                        <Calendar className="h-3.5 w-3.5 text-maroon/70" />
                        {formatMonthYear(result.member_since)}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : result.found ? (
                <div className="rounded-2xl border border-gold/40 bg-gold-soft/50 p-5">
                  <div className="flex items-start gap-3">
                    <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-[#7a5c11]" />
                    <div>
                      <p className="font-heading text-[15px] font-bold text-ink">
                        {result.status === 'Pending'
                          ? 'Application Pending Approval'
                          : 'ID Not Currently Active'}
                      </p>
                      <p className="mt-1 text-[13px] leading-relaxed text-ink/65">
                        ID <span className="font-mono font-semibold">{result.volunteer_id}</span> is
                        currently marked <span className="font-semibold">{result.status}</span> and
                        is not authorised as an active field credential.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-5">
                  <div className="flex items-start gap-3">
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                    <div>
                      <p className="font-heading text-[15px] font-bold text-red-900">
                        Volunteer ID Not Found
                      </p>
                      <p className="mt-1 text-[13px] leading-relaxed text-red-800/80">
                        No record matches{' '}
                        <span className="font-mono font-semibold">{result.volunteer_id}</span>. Check
                        the ID number or contact Helping Hands Foundation directly.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
