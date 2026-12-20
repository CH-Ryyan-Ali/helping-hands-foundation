import { useState } from 'react';
import { ArrowLeft, Check, Copy, Landmark, LoaderCircle, Smartphone } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import { Link } from '../lib/router';
import { ThemeStyle } from '../lib/theme';
import type { SiteSettings } from '../types';

function CopyField({ label, value }: { label: string; value: string }) {
  const { toast } = useApp();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = String(value);
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      setCopied(false);
      toast.error('Please copy this number manually');
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 bg-bone/60 px-4 py-3">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45">{label}</p>
        <p className="mt-1 break-all font-mono text-[14px] font-semibold tracking-tight text-ink">
          {value}
        </p>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copy ${label}`}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-maroon/20 bg-white px-3 py-2 text-[11.5px] font-semibold text-maroon transition hover:bg-maroon-soft"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

const METHODS = [
  { id: 'bank' as const, label: 'Bank Account', Icon: Landmark },
  { id: 'wallet' as const, label: 'EasyPaisa / JazzCash', Icon: Smartphone },
];

function DonationTabs({ settings }: { settings: Partial<SiteSettings> }) {
  const [selected, setSelected] = useState<'bank' | 'wallet' | null>(null);

  const bankFields = [
    { label: 'Bank', value: settings.donation_bank },
    { label: 'Account title', value: settings.donation_account_title },
    { label: 'IBAN', value: settings.donation_iban },
    { label: 'Account number', value: settings.donation_account_number },
  ].filter((item): item is { label: string; value: string } => Boolean(item.value));

  const walletFields = [
    { label: 'EasyPaisa', value: settings.wallet_easypaisa },
    { label: 'JazzCash', value: settings.wallet_jazzcash },
    { label: 'Account title', value: settings.wallet_account_title },
    { label: 'Contact', value: settings.contact_phone },
  ].filter((item): item is { label: string; value: string } => Boolean(item.value));

  const activeFields = selected === 'bank' ? bankFields : walletFields;

  const receiptNote =
    settings.contact_person || settings.contact_phone
      ? `After transferring, send your receipt to ${settings.contact_person || 'our team'}${
          settings.contact_phone ? ` on ${settings.contact_phone}` : ''
        } so we can confirm your donation.`
      : '';

  return (
    <div className="rounded-3xl border border-ink/8 bg-white p-5 shadow-[0_40px_90px_-70px_rgba(31,41,55,0.6)] sm:p-7">
      <div className="grid gap-2 sm:grid-cols-2">
        {METHODS.map((method) => {
          const isSelected = selected === method.id;
          return (
            <button
              key={method.id}
              type="button"
              onClick={() => setSelected(method.id)}
              aria-pressed={isSelected}
              className={`inline-flex items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-[13px] font-semibold transition ${
                isSelected
                  ? 'border-maroon bg-maroon text-white shadow-[0_16px_30px_-20px_hsl(var(--maroon)/0.9)]'
                  : 'border-ink/12 bg-bone/60 text-ink/70 hover:border-maroon/40 hover:text-maroon'
              }`}
            >
              <method.Icon className="h-4 w-4" />
              {method.label}
            </button>
          );
        })}
      </div>

      {selected ? (
        <div className="mt-5 space-y-2.5">
          {activeFields.length === 0 ? (
            <p className="rounded-2xl bg-bone/60 px-4 py-5 text-center text-[13px] text-ink/55">
              These details are being updated — please contact us at{' '}
              {settings.contact_phone || 'our office'}.
            </p>
          ) : (
            activeFields.map((field) => (
              <CopyField key={field.label} label={field.label} value={field.value} />
            ))
          )}
          {receiptNote && (
            <p className="pt-1 text-[12.5px] leading-relaxed text-ink/55">{receiptNote}</p>
          )}
        </div>
      ) : (
        <p className="mt-5 rounded-2xl border border-dashed border-ink/15 bg-bone/50 px-4 py-6 text-center text-[13px] text-ink/55">
          Choose <span className="font-semibold text-maroon">Bank Account</span> or{' '}
          <span className="font-semibold text-maroon">EasyPaisa / JazzCash</span> to see the
          details.
        </p>
      )}
    </div>
  );
}

export function DonatePage() {
  const { siteData, loadingSite } = useApp();

  if (loadingSite || !siteData) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bone">
        <LoaderCircle className="h-7 w-7 animate-spin text-maroon/60" />
      </div>
    );
  }

  const { settings } = siteData;

  return (
    <div className="min-h-screen bg-bone">
      <ThemeStyle settings={settings} />
      <header className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandLogo logoUrl={settings.logo_url} imageClassName="h-11 w-16" />
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink/55 transition hover:text-maroon"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to site
        </Link>
      </header>

      <main id="main-content" className="mx-auto max-w-3xl px-5 pb-20 pt-2 sm:px-8">
        <p className="font-heading text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
          Donate
        </p>
        <h1 className="mt-3 font-heading text-[2rem] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[2.6rem]">
          Make a donation
        </h1>
        <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-ink/65">
          Every contribution reaches a classroom, a skills bench or a family's table. Choose a
          method below to see our account details and give in a few taps.
        </p>

        <div className="mt-8">
          <DonationTabs settings={settings} />
        </div>

        <p className="mt-6 text-[12.5px] leading-relaxed text-ink/50">
          Donations are arranged directly with our team. Questions?{' '}
          <Link to="/join" className="font-semibold text-maroon underline underline-offset-2">
            Volunteer with us
          </Link>{' '}
          or head{' '}
          <Link to="/" className="font-semibold text-maroon underline underline-offset-2">
            back to the site
          </Link>
          .
        </p>
      </main>
    </div>
  );
}
