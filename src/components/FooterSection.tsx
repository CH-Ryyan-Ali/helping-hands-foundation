import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Facebook,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { CONTACT_SUBJECTS, NAV_LINKS, SITE_CONTACT } from '../data/siteConstants';
import { apiFetch } from '../lib/api';
import { Link, sanitizeClientUrl } from '../lib/router';
import { useApp } from '../context/AppContext';
import type { FocusArea, SiteSettings } from '../types';

function TikTokIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16.6 5.82A5.62 5.62 0 0 1 15.1 2h-3.1v12.4a2.6 2.6 0 1 1-1.85-2.49V8.75a5.7 5.7 0 1 0 4.95 5.64V8.9a8.72 8.72 0 0 0 4.9 1.5V7.3a5.63 5.63 0 0 1-3.4-1.48Z" />
    </svg>
  );
}

function ContactForm() {
  const [form, setForm] = useState({
    name: '',
    email: '',
    subject: CONTACT_SUBJECTS[0],
    message: '',
    company: '',
  });
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const startedAtRef = useRef<number>(Date.now());
  const inFlightRef = useRef(false);

  const updateField = (key: keyof typeof form) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const resetForm = () => {
    setForm({
      name: '',
      email: '',
      subject: CONTACT_SUBJECTS[0],
      message: '',
      company: '',
    });
    setError('');
    startedAtRef.current = Date.now();
    setStatus('idle');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || status === 'sending') return;
    setError('');
    const cleanName = form.name.trim();
    const cleanEmail = form.email.trim();
    const cleanMessage = form.message.trim();

    if (cleanName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (cleanMessage.length < 6) {
      setError('Please write a message of at least 6 characters.');
      return;
    }
    inFlightRef.current = true;
    setStatus('sending');
    try {
      await apiFetch('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          subject: form.subject,
          message: cleanMessage,
          honeypot: form.company,
          startedAt: startedAtRef.current,
        }),
      });
      setStatus('sent');
    } catch (err) {
      setStatus('idle');
      const msg = err instanceof Error ? err.message : '';
      setError(
        /too many/i.test(msg)
          ? "You've sent a few messages already — please try again a little later."
          : msg || "We couldn't send that just now. Please try again, or email us directly.",
      );
    } finally {
      inFlightRef.current = false;
    }
  };

  const inputClass =
    'mt-1.5 h-11 w-full rounded-xl border border-ink/12 bg-bone/40 px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:bg-white focus:ring-4 focus:ring-maroon/10';

  return (
    <div className="rounded-3xl bg-white p-6 shadow-[0_40px_80px_-50px_rgba(0,0,0,0.7)] sm:p-8">
      <p className="font-heading text-[11px] font-bold uppercase tracking-[0.18em] text-maroon">
        Contact & enquiries
      </p>
      <h3 className="mt-2 font-heading text-xl font-extrabold tracking-tight text-ink">
        Send us a message
      </h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink/50">
        We reply to every enquiry within two working days.
      </p>

      {status === 'sent' ? (
        <div className="mt-6 rounded-2xl border border-gold/40 bg-gold-soft px-4 py-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#8a6a1e]" />
            <div>
              <p className="font-heading text-sm font-bold text-ink">Message received</p>
              <p className="mt-0.5 text-[13px] text-ink/55">
                Thank you, {form.name.split(' ')[0] || 'friend'}. Our team will be in touch shortly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetForm}
            className="mt-4 inline-flex items-center rounded-full border border-maroon/25 bg-white px-4 py-1.5 text-[12px] font-semibold text-maroon transition hover:bg-maroon-soft"
          >
            Send another message
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="contact-name"
                className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
              >
                Full name
              </label>
              <input
                id="contact-name"
                value={form.name}
                onChange={updateField('name')}
                placeholder="Your name"
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="contact-email"
                className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
              >
                Email
              </label>
              <input
                id="contact-email"
                type="email"
                value={form.email}
                onChange={updateField('email')}
                placeholder="you@example.com"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="contact-subject"
              className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
            >
              Subject
            </label>
            <select
              id="contact-subject"
              value={form.subject}
              onChange={updateField('subject')}
              className={inputClass}
            >
              {CONTACT_SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="contact-message"
              className="text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45"
            >
              Message
            </label>
            <textarea
              id="contact-message"
              value={form.message}
              onChange={updateField('message')}
              rows={4}
              placeholder="Tell us how you'd like to get involved."
              className="mt-1.5 w-full resize-none rounded-xl border border-ink/12 bg-bone/40 px-3.5 py-3 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:bg-white focus:ring-4 focus:ring-maroon/10"
            />
          </div>

          <input
            type="text"
            name="company"
            value={form.company}
            onChange={updateField('company')}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="sr-only"
          />

          {error && (
            <p className="flex items-start gap-2 rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] leading-snug text-maroon">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={status === 'sending'}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {status === 'sending' ? 'Sending…' : 'Send enquiry'}
          </button>
        </form>
      )}
    </div>
  );
}

export function FooterSection({
  heading,
  description,
  settings,
  areas = [],
  donateHref = '/donate',
}: {
  heading: string;
  description: string;
  settings: Partial<SiteSettings>;
  areas: FocusArea[];
  donateHref?: string;
}) {
  const { setCookieOpen } = useApp();

  const socials = [
    {
      label: 'Instagram',
      href: sanitizeClientUrl(settings.instagram_url ?? SITE_CONTACT.socials.instagram, {
        fallback: '',
        allowHash: false,
      }),
      show: settings.show_instagram !== false,
      Icon: Instagram,
    },
    {
      label: 'TikTok',
      href: sanitizeClientUrl(settings.tiktok_url ?? SITE_CONTACT.socials.tiktok, {
        fallback: '',
        allowHash: false,
      }),
      show: settings.show_tiktok !== false,
      Icon: TikTokIcon,
    },
    {
      label: 'Facebook',
      href: sanitizeClientUrl(settings.facebook_url ?? SITE_CONTACT.socials.facebook, {
        fallback: '',
        allowHash: false,
      }),
      show: settings.show_facebook !== false,
      Icon: Facebook,
    },
    {
      label: 'LinkedIn',
      href: sanitizeClientUrl(settings.linkedin_url ?? SITE_CONTACT.socials.linkedin, {
        fallback: '',
        allowHash: false,
      }),
      show: settings.show_linkedin !== false,
      Icon: Linkedin,
    },
  ].filter((item) => item.show && /^https?:\/\//i.test(item.href));

  const phone = settings.contact_phone || SITE_CONTACT.phone;
  const contactPerson = settings.contact_person || SITE_CONTACT.contactPerson || '';
  const isExternalDonate = /^https?:\/\//i.test(donateHref);

  return (
    <footer id="contact" className="relative overflow-hidden bg-maroon-deep text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[radial-gradient(circle_at_center,hsl(var(--gold)/0.16),transparent_65%)]"
      />
      <div className="relative mx-auto max-w-6xl px-5 pb-10 pt-20 sm:px-8 sm:pt-24">
        <div className="flex flex-col gap-6 border-b border-white/10 pb-12 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <span className="h-px w-8 bg-gold" />
              <span className="font-heading text-[11px] font-bold uppercase tracking-[0.22em] text-gold">
                Contact
              </span>
            </div>
            <h2 className="mt-4 max-w-xl font-heading text-[1.9rem] font-extrabold leading-[1.12] tracking-[-0.025em] sm:text-[2.4rem]">
              {heading}
            </h2>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/55">
              {description}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {isExternalDonate ? (
              <a
                href={donateHref}
                className="inline-flex shrink-0 items-center gap-2 rounded-full bg-gold px-5 py-3 text-sm font-semibold text-[#3b2a05] transition hover:-translate-y-0.5 hover:bg-[#dcb45a]"
              >
                Donate Now
                <ArrowUpRight className="h-4 w-4" />
              </a>
            ) : (
              <Link
                to={donateHref}
                className="inline-flex shrink-0 items-center gap-2 rounded-full bg-gold px-5 py-3 text-sm font-semibold text-[#3b2a05] transition hover:-translate-y-0.5 hover:bg-[#dcb45a]"
              >
                Donate Now
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            )}
            <Link
              to="/join"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/25 px-5 py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:border-gold/60 hover:text-gold"
            >
              <UserPlus className="h-4 w-4" />
              Join as a Volunteer
            </Link>
          </div>
        </div>

        <div className="mt-12 grid gap-12 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <div className="flex items-center gap-3">
              {settings.logo_url ? (
                <span className="inline-flex items-center rounded-2xl bg-white px-3 py-2">
                  <BrandMark
                    src={settings.logo_url}
                    loading="lazy"
                    sizes="80px"
                    className="h-12 w-[68px]"
                    alt="Helping Hands Foundation"
                  />
                </span>
              ) : (
                <>
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/95">
                    <BrandMark className="h-8 w-8" />
                  </span>
                  <div>
                    <p className="font-heading text-[11px] font-bold tracking-[0.22em]">
                      HELPING HANDS
                    </p>
                    <p className="mt-1 font-heading text-[10px] tracking-[0.34em] text-gold">
                      FOUNDATION
                    </p>
                  </div>
                </>
              )}
            </div>

            <p className="mt-6 max-w-md text-[15px] leading-[1.8] text-white/60">
              A registered welfare organisation working across Islamabad and Peshawar — building
              skills, supporting communities and reporting openly on every rupee.
            </p>

            <div className="mt-8 space-y-3">
              <a
                href={`mailto:${SITE_CONTACT.email}`}
                className="group flex min-w-0 items-center gap-3 text-[14px] text-white/70 transition hover:text-white"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/5 text-gold">
                  <Mail className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <span className="min-w-0 break-all">{SITE_CONTACT.email}</span>
              </a>

              <a
                href={`tel:${phone.replace(/\s/g, '')}`}
                className="group flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-white/70 transition hover:text-white"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/5 text-gold">
                  <Phone className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <span>{phone}</span>
                {contactPerson && (
                  <span className="text-[12.5px] text-white/50">· {contactPerson}</span>
                )}
              </a>

              <a
                href={SITE_CONTACT.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 text-[14px] text-white/70 transition hover:text-white"
              >
                <span className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 bg-white/5 text-gold">
                  <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
                </span>
                WhatsApp us
                <ArrowUpRight className="h-3.5 w-3.5 text-white/30 transition group-hover:text-gold" />
              </a>
            </div>

            {socials.length > 0 && (
              <div className="mt-6 flex gap-2">
                {socials.map((s) => (
                  <a
                    key={s.label}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.label}
                    title={s.label}
                    className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white/60 transition hover:-translate-y-0.5 hover:border-gold/60 hover:text-gold"
                  >
                    <s.Icon className="h-4 w-4" />
                  </a>
                ))}
              </div>
            )}

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {SITE_CONTACT.offices.map((office) => (
                <div
                  key={office.city}
                  className="rounded-xl border border-white/10 bg-white/5 p-4"
                >
                  <p className="flex items-center gap-1.5 font-heading text-[12px] font-bold uppercase tracking-[0.14em] text-gold">
                    <MapPin className="h-3.5 w-3.5" strokeWidth={2} />
                    {office.city}
                  </p>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-white/70">
                    {office.address}
                  </p>
                  <p className="mt-1 text-[10.5px] text-white/55">{office.note}</p>
                </div>
              ))}
            </div>

            <Link
              to="/donate"
              className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-gold/25 bg-gold/10 px-4 py-3 text-[12.5px] font-semibold text-gold transition hover:bg-gold/15"
            >
              Donation methods — bank, EasyPaisa &amp; JazzCash
              <ArrowUpRight className="h-4 w-4 shrink-0" />
            </Link>
          </div>

          <div className="lg:col-span-7">
            <ContactForm />
          </div>
        </div>

        <div className="mt-16 grid gap-10 border-t border-white/10 pt-10 sm:grid-cols-3">
          <div>
            <p className="font-heading text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
              Quick links
            </p>
            <ul className="mt-4 space-y-2.5">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="text-[13.5px] text-white/55 transition hover:text-white"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="font-heading text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
              Our pillars
            </p>
            <ul className="mt-4 space-y-2.5">
              {areas.map((area) => (
                <li key={area.id}>
                  <a
                    href="#work"
                    className="text-[13.5px] text-white/55 transition hover:text-white"
                  >
                    {area.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="font-heading text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
              Get involved
            </p>
            <ul className="mt-4 space-y-2.5">
              <li>
                {isExternalDonate ? (
                  <a
                    href={donateHref}
                    className="text-[13.5px] text-white/55 transition hover:text-white"
                  >
                    Donate now
                  </a>
                ) : (
                  <Link
                    to={donateHref}
                    className="text-[13.5px] text-white/55 transition hover:text-white"
                  >
                    Donate now
                  </Link>
                )}
              </li>
              <li>
                <Link
                  to="/join"
                  className="text-[13.5px] text-white/55 transition hover:text-white"
                >
                  Join as a Volunteer
                </Link>
              </li>
              <li>
                <a
                  href="#sponsors"
                  className="text-[13.5px] text-white/55 transition hover:text-white"
                >
                  Sponsor our work
                </a>
              </li>
              <li>
                <Link
                  to="/login"
                  className="text-[13.5px] text-white/55 transition hover:text-white"
                >
                  Volunteer log in
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-white/10 pt-6 text-[11.5px] text-white/55 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p>© 2026 Helping Hands Foundation. All rights reserved.</p>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5 text-white/60">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
              <span>Security audited · Dec 2026</span>
            </span>
          </div>
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <Link to="/privacy" className="transition hover:text-white">
              Privacy Policy
            </Link>
            <Link to="/terms" className="transition hover:text-white">
              Terms &amp; Conditions
            </Link>
            <button
              type="button"
              onClick={() => setCookieOpen(true)}
              className="transition hover:text-white"
            >
              Cookie settings
            </button>
          </nav>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <a href={`mailto:${SITE_CONTACT.email}`} className="hover:text-white">
              {SITE_CONTACT.email}
            </a>
            <span aria-hidden="true">|</span>
            <a href={`tel:${phone.replace(/\s/g, '')}`} className="hover:text-white">
              {phone.replace(/\s/g, '')}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
