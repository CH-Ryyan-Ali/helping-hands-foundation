import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Pencil, TrendingUp, Users, X } from 'lucide-react';
import type { SiteSettings, VolunteerRecord } from '../../types';

const STORAGE_KEY = 'hhf:admin:monthly-donations-v1';

interface MonthBucket {
  key: string;
  label: string;
  signups: number;
  donations: number;
}

function readStoredDonations(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (/^\d{4}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = Math.round(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveStoredDonations(next: Record<string, number>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function buildMonthKeys(count: number): { key: string; label: string }[] {
  const now = new Date();
  const months: { key: string; label: string }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit' });
    months.push({ key, label });
  }
  return months;
}

function formatPkr(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(0)}k`;
  return String(value);
}

function formatPkrFull(value: number): string {
  return `PKR ${Number(value || 0).toLocaleString('en-US')}`;
}

export function AdminGrowthChart({
  volunteers,
  settings,
}: {
  volunteers: VolunteerRecord[];
  settings: SiteSettings;
}) {
  const [range, setRange] = useState<6 | 12>(6);
  const [donationsMap, setDonationsMap] = useState<Record<string, number>>(() =>
    readStoredDonations(),
  );
  const [editing, setEditing] = useState(false);
  const [draftMap, setDraftMap] = useState<Record<string, string>>({});

  const primaryColor = /^#[0-9a-fA-F]{6}$/.test(settings.primary_color || '')
    ? settings.primary_color
    : '#7A1C24';
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(settings.accent_color || '')
    ? settings.accent_color
    : '#C99E38';

  const chartData = useMemo<MonthBucket[]>(() => {
    const buckets = buildMonthKeys(range);
    const signupCounts = new Map<string, number>();

    for (const v of volunteers) {
      const dateStr = v.created_at || v.member_since;
      if (!dateStr) continue;
      const d = new Date(dateStr);
      if (Number.isNaN(d.getTime())) continue;
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      signupCounts.set(k, (signupCounts.get(k) || 0) + 1);
    }

    return buckets.map((b) => ({
      key: b.key,
      label: b.label,
      signups: signupCounts.get(b.key) || 0,
      donations: donationsMap[b.key] || 0,
    }));
  }, [volunteers, range, donationsMap]);

  const totalSignupsInRange = useMemo(
    () => chartData.reduce((sum, item) => sum + item.signups, 0),
    [chartData],
  );
  const totalDonationsInRange = useMemo(
    () => chartData.reduce((sum, item) => sum + item.donations, 0),
    [chartData],
  );
  const hasAnyDonations = useMemo(
    () => chartData.some((item) => item.donations > 0),
    [chartData],
  );

  const openEditor = () => {
    const nextDraft: Record<string, string> = {};
    for (const row of chartData) {
      nextDraft[row.key] = row.donations > 0 ? String(row.donations) : '';
    }
    setDraftMap(nextDraft);
    setEditing(true);
  };

  const saveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: Record<string, number> = { ...donationsMap };
    for (const row of chartData) {
      const cleaned = (draftMap[row.key] || '').replace(/[^\d]/g, '');
      const num = cleaned ? Math.min(1_000_000_000, Number(cleaned)) : 0;
      if (num > 0) {
        updated[row.key] = num;
      } else {
        delete updated[row.key];
      }
    }
    setDonationsMap(updated);
    saveStoredDonations(updated);
    setEditing(false);
  };

  return (
    <section
      aria-label="Monthly donation growth and volunteer signups"
      className="mt-6 rounded-2xl border border-ink/8 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-heading text-[15px] font-bold text-ink">
            Monthly growth overview
          </h2>
          <p className="mt-1 text-[12.5px] text-ink/50">
            Live volunteer signups from your database alongside recorded monthly donations (PKR).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-ink/10 bg-bone p-0.5 text-[11.5px] font-semibold">
            {([6, 12] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setRange(m)}
                className={`rounded-full px-3 py-1 transition ${
                  range === m ? 'bg-maroon text-white' : 'text-ink/55 hover:text-ink'
                }`}
              >
                {m}M
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => (editing ? setEditing(false) : openEditor())}
            className="inline-flex items-center gap-1.5 rounded-full border border-ink/12 bg-white px-3.5 py-1.5 text-[11.5px] font-semibold text-ink/70 transition hover:border-maroon/40 hover:text-maroon"
          >
            {editing ? (
              <>
                <X className="h-3.5 w-3.5" />
                Cancel
              </>
            ) : (
              <>
                <Pencil className="h-3.5 w-3.5" />
                Log donation totals
              </>
            )}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-3 rounded-xl border border-ink/8 bg-bone/50 px-4 py-3">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white"
            style={{ backgroundColor: primaryColor }}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
              Volunteer signups ({range}M)
            </p>
            <p className="font-heading text-lg font-extrabold leading-tight text-ink">
              {totalSignupsInRange}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-ink/8 bg-bone/50 px-4 py-3">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white"
            style={{ backgroundColor: accentColor }}
          >
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45">
              Donations logged ({range}M)
            </p>
            <p className="font-heading text-lg font-extrabold leading-tight text-ink">
              {formatPkrFull(totalDonationsInRange)}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="hhfDonationsGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={accentColor} stopOpacity={0.28} />
                <stop offset="95%" stopColor={accentColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(31,41,55,0.08)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'rgba(31,41,55,0.6)' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              yAxisId="left"
              allowDecimals={false}
              tick={{ fontSize: 11, fill: 'rgba(31,41,55,0.6)' }}
              axisLine={false}
              tickLine={false}
              width={32}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tickFormatter={formatPkr}
              tick={{ fontSize: 11, fill: 'rgba(31,41,55,0.6)' }}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip
              contentStyle={{
                borderRadius: '12px',
                border: '1px solid rgba(31,41,55,0.1)',
                boxShadow: '0 10px 30px -15px rgba(31,41,55,0.25)',
                fontSize: '12.5px',
              }}
              formatter={(value: unknown, name: unknown) => {
                const numeric = typeof value === 'number' ? value : Number(value) || 0;
                const label = String(name || '');
                if (label === 'Donations (PKR)') return [formatPkrFull(numeric), label];
                return [numeric, label];
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
              iconType="circle"
            />
            <Bar
              yAxisId="left"
              dataKey="signups"
              name="Volunteer signups"
              fill={primaryColor}
              radius={[6, 6, 0, 0]}
              maxBarSize={38}
            />
            <Area
              yAxisId="right"
              type="monotone"
              dataKey="donations"
              name="Donations (PKR)"
              stroke={accentColor}
              strokeWidth={2.5}
              fill="url(#hhfDonationsGrad)"
              dot={{ r: 3.5, fill: accentColor, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {!hasAnyDonations && !editing && (
        <p className="mt-2 text-[11.5px] text-ink/45">
          Bank, EasyPaisa, and JazzCash donations are not tracked automatically. Click{' '}
          <button
            type="button"
            onClick={openEditor}
            className="font-semibold text-maroon hover:underline"
          >
            Log donation totals
          </button>{' '}
          to enter monthly PKR totals (saved in this browser).
        </p>
      )}

      {editing && (
        <form
          onSubmit={saveEditor}
          className="mt-4 rounded-xl border border-ink/10 bg-bone/50 p-4"
        >
          <p className="text-[11.5px] font-semibold text-ink/65">
            Enter monthly donation totals in PKR (stored locally in this browser)
          </p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {chartData.map((row) => (
              <div key={row.key}>
                <label
                  htmlFor={`don-month-${row.key}`}
                  className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45"
                >
                  {row.label}
                </label>
                <input
                  id={`don-month-${row.key}`}
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={draftMap[row.key] ?? ''}
                  onChange={(e) =>
                    setDraftMap((prev) => ({
                      ...prev,
                      [row.key]: e.target.value.replace(/[^\d]/g, ''),
                    }))
                  }
                  className="mt-1 h-9 w-full rounded-lg border border-ink/12 bg-white px-2.5 font-mono text-xs text-ink outline-none focus:border-maroon/50"
                />
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex h-9 items-center rounded-full border border-ink/12 bg-white px-4 text-[12px] font-semibold text-ink/60 hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-maroon px-4 text-[12px] font-semibold text-white hover:bg-maroon-deep"
            >
              <Check className="h-3.5 w-3.5" />
              Save totals
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
