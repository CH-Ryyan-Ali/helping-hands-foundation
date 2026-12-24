import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock3,
  Download,
  ExternalLink,
  Image as ImageIcon,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { Hero } from '../Hero';
import { OptimizedImage } from '../OptimizedImage';
import { VolunteerPhoto } from '../VolunteerPhoto';
import { escapeCsvCell } from './AdminOperationsTabs';
import { useApp } from '../../context/AppContext';
import { apiFetch, uploadImageFile } from '../../lib/api';
import {
  getProjectGalleryImages,
  MAX_PROJECT_GALLERY_IMAGES,
} from '../../lib/projectGallery';
import { Link } from '../../lib/router';
import { computeThemeVars } from '../../lib/theme';
import type {
  FocusArea,
  PartnerItem,
  ProjectItem,
  SiteSettings,
  TeamMember,
  VolunteerRecord,
  VolunteerStatus,
} from '../../types';

const INPUT_CLASS =
  'mt-1.5 h-11 w-full rounded-xl border border-ink/12 bg-white px-3.5 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10';
const TEXTAREA_CLASS =
  'mt-1.5 w-full resize-none rounded-xl border border-ink/12 bg-white px-3.5 py-3 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10';
const LABEL_CLASS = 'text-[10px] font-bold uppercase tracking-[0.16em] text-ink/45';
const CARD_CLASS = 'rounded-2xl border border-ink/8 bg-white p-5 sm:p-6';

function ToggleSwitch({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/40 ${
        checked ? 'bg-maroon' : 'bg-ink/20'
      }`}
    >
      <span
        className={`pointer-events-none block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

/* ---------------- THEME TAB ---------------- */

const HEADING_FONT_OPTIONS = [
  { id: 'sans' as const, label: 'Plus Jakarta Sans', note: 'Modern geometric sans' },
  { id: 'grotesk' as const, label: 'Inter', note: 'Neutral UI grotesk' },
  { id: 'serif' as const, label: 'Playfair Display', note: 'Editorial serif' },
];

const THEME_PRESETS = [
  {
    id: 'maroon-gold',
    name: 'Maroon & Gold',
    note: 'House default',
    heading_font: 'sans' as const,
    colors: {
      primary_color: '#7A1C24',
      accent_color: '#C99E38',
      background_color: '#FFFFFF',
      surface_color: '#FAF9F6',
      text_color: '#1F2937',
    },
  },
  {
    id: 'royal-blue-amber',
    name: 'Royal Blue & Amber',
    note: 'Civic and confident',
    heading_font: 'grotesk' as const,
    colors: {
      primary_color: '#1D3F73',
      accent_color: '#E0A526',
      background_color: '#FFFFFF',
      surface_color: '#F4F7FC',
      text_color: '#16233A',
    },
  },
  {
    id: 'emerald-sand',
    name: 'Emerald & Sand',
    note: 'Grounded and calm',
    heading_font: 'sans' as const,
    colors: {
      primary_color: '#12574A',
      accent_color: '#D2A857',
      background_color: '#FFFFFF',
      surface_color: '#F6F4ED',
      text_color: '#1B2A26',
    },
  },
  {
    id: 'slate-teal',
    name: 'Slate & Teal',
    note: 'Institutional',
    heading_font: 'grotesk' as const,
    colors: {
      primary_color: '#2C3A46',
      accent_color: '#2F8F8B',
      background_color: '#FFFFFF',
      surface_color: '#F3F6F7',
      text_color: '#1B242B',
    },
  },
  {
    id: 'midnight-rose',
    name: 'Midnight Navy & Rose',
    note: 'Warm and human',
    heading_font: 'serif' as const,
    colors: {
      primary_color: '#16223C',
      accent_color: '#D9738A',
      background_color: '#FFFFFF',
      surface_color: '#F7F4F7',
      text_color: '#1A2233',
    },
  },
  {
    id: 'forest-bronze',
    name: 'Forest & Bronze',
    note: 'Earthy and steady',
    heading_font: 'serif' as const,
    colors: {
      primary_color: '#23452F',
      accent_color: '#B0763B',
      background_color: '#FFFFFF',
      surface_color: '#F5F3EC',
      text_color: '#1D2A21',
    },
  },
  {
    id: 'burgundy-cream',
    name: 'Burgundy & Cream',
    note: 'Editorial warmth',
    heading_font: 'serif' as const,
    colors: {
      primary_color: '#5E1B2A',
      accent_color: '#C9A45C',
      background_color: '#FFFDF9',
      surface_color: '#F8F2E9',
      text_color: '#2A1D22',
    },
  },
  {
    id: 'charcoal-gold',
    name: 'Charcoal & Gold',
    note: 'High contrast',
    heading_font: 'grotesk' as const,
    colors: {
      primary_color: '#24262B',
      accent_color: '#C9A227',
      background_color: '#FFFFFF',
      surface_color: '#F5F5F4',
      text_color: '#1C1E22',
    },
  },
  {
    id: 'plum-copper',
    name: 'Plum & Copper',
    note: 'Distinctive',
    heading_font: 'sans' as const,
    colors: {
      primary_color: '#4A1F45',
      accent_color: '#C1743F',
      background_color: '#FFFFFF',
      surface_color: '#F7F2F6',
      text_color: '#241A23',
    },
  },
];

const COLOR_FIELDS = [
  { key: 'primary_color' as const, label: 'Primary' },
  { key: 'accent_color' as const, label: 'Accent' },
  { key: 'background_color' as const, label: 'Background' },
  { key: 'surface_color' as const, label: 'Section surface' },
  { key: 'text_color' as const, label: 'Body text' },
];

export function ThemeTab({
  settings,
  onSaved,
}: {
  settings: SiteSettings;
  onSaved: () => Promise<void>;
}) {
  const { refreshSite, toast } = useApp();
  const [draft, setDraft] = useState<Partial<SiteSettings>>({
    theme_preset: settings.theme_preset,
    heading_font: settings.heading_font,
    primary_color: settings.primary_color,
    accent_color: settings.accent_color,
    background_color: settings.background_color,
    surface_color: settings.surface_color,
    text_color: settings.text_color,
    hero_image_url: settings.hero_image_url,
    hero_headline: settings.hero_headline,
    hero_subheadline: settings.hero_subheadline,
    hero_cta_primary: settings.hero_cta_primary,
    hero_cta_secondary: settings.hero_cta_secondary,
    stat_lives: settings.stat_lives,
    stat_programmes: settings.stat_programmes,
    stat_volunteers: settings.stat_volunteers,
    stat_delivered: settings.stat_delivered,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft({
      theme_preset: settings.theme_preset,
      heading_font: settings.heading_font,
      primary_color: settings.primary_color,
      accent_color: settings.accent_color,
      background_color: settings.background_color,
      surface_color: settings.surface_color,
      text_color: settings.text_color,
      hero_image_url: settings.hero_image_url,
      hero_headline: settings.hero_headline,
      hero_subheadline: settings.hero_subheadline,
      hero_cta_primary: settings.hero_cta_primary,
      hero_cta_secondary: settings.hero_cta_secondary,
      stat_lives: settings.stat_lives,
      stat_programmes: settings.stat_programmes,
      stat_volunteers: settings.stat_volunteers,
      stat_delivered: settings.stat_delivered,
    });
  }, [settings]);

  const update = (k: keyof SiteSettings, val: string) =>
    setDraft((prev) => ({ ...prev, [k]: val }));

  const applyPreset = (preset: (typeof THEME_PRESETS)[number]) =>
    setDraft((prev) => ({
      ...prev,
      theme_preset: preset.id,
      heading_font: preset.heading_font,
      ...preset.colors,
    }));

  const saveTheme = async () => {
    const hexRegex = /^#[0-9a-fA-F]{6}$/;
    for (const field of COLOR_FIELDS) {
      if (!hexRegex.test(String(draft[field.key] || '').trim())) {
        toast.error(`${field.label} colour must be a valid 6-digit hex code (e.g. #7A1C24)`);
        return;
      }
    }
    setSaving(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          settings: {
            theme_preset: draft.theme_preset,
            heading_font: draft.heading_font,
            primary_color: draft.primary_color,
            accent_color: draft.accent_color,
            background_color: draft.background_color,
            surface_color: draft.surface_color,
            text_color: draft.text_color,
          },
        }),
      });
      toast.success('Theme saved across the whole site');
      await onSaved();
      await refreshSite(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the theme');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Theme presets</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          Pick a palette — the preview below updates instantly, and saving applies it site-wide.
        </p>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {THEME_PRESETS.map((preset) => {
            const active = draft.theme_preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`relative rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-maroon bg-maroon-soft/40 ring-2 ring-maroon/15'
                    : 'border-ink/10 bg-white hover:border-maroon/35'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {[
                    preset.colors.primary_color,
                    preset.colors.accent_color,
                    preset.colors.surface_color,
                  ].map((hex) => (
                    <span
                      key={hex}
                      className="h-6 w-6 rounded-full border border-black/10"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <p className="mt-2.5 font-heading text-[13px] font-bold leading-tight text-ink">
                  {preset.name}
                </p>
                <p className="mt-0.5 text-[10.5px] uppercase tracking-[0.1em] text-ink/40">
                  {preset.note}
                </p>
                {active && (
                  <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-maroon text-white">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Live hero preview</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          Your hero with the selected colours, typography and copy.
        </p>
        <div
          className="mt-4 overflow-hidden rounded-2xl border border-ink/10"
          style={{
            ...(computeThemeVars(draft) as React.CSSProperties),
            backgroundColor: 'hsl(var(--background))',
            color: 'hsl(var(--ink))',
          }}
        >
          <div className="pointer-events-none select-none" aria-hidden="true">
            <Hero settings={draft} preview />
          </div>
        </div>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Custom colours</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          Override any colour from the preset. Use the picker or type a hex value.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COLOR_FIELDS.map((field) => (
            <div key={field.key} className="rounded-xl border border-ink/10 bg-bone/50 p-3">
              <label htmlFor={`color-${field.key}`} className={LABEL_CLASS}>
                {field.label}
              </label>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`${field.label} colour picker`}
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(String(draft[field.key] || ''))
                      ? String(draft[field.key])
                      : '#7A1C24'
                  }
                  onChange={(e) => update(field.key, e.target.value)}
                  className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-ink/12 bg-white p-0.5"
                />
                <input
                  id={`color-${field.key}`}
                  value={String(draft[field.key] || '')}
                  onChange={(e) => update(field.key, e.target.value)}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-ink/12 bg-white px-2.5 font-mono text-xs text-ink outline-none focus:border-maroon/50"
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Heading typography</h2>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          {HEADING_FONT_OPTIONS.map((font) => {
            const active = draft.heading_font === font.id;
            return (
              <button
                key={font.id}
                type="button"
                onClick={() => update('heading_font', font.id)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? 'border-maroon bg-maroon-soft/40'
                    : 'border-ink/10 bg-white hover:border-maroon/35'
                }`}
              >
                <p className="font-heading text-[13.5px] font-bold text-ink">{font.label}</p>
                <p className="mt-0.5 text-[11px] text-ink/45">{font.note}</p>
              </button>
            );
          })}
        </div>
      </section>

      <button
        type="button"
        onClick={saveTheme}
        disabled={saving}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60 sm:w-auto sm:px-8"
      >
        {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Save theme
      </button>
    </div>
  );
}

/* ---------------- CONTENT TAB ---------------- */

const TEXT_FIELDS: { key: keyof SiteSettings; label: string; multiline?: boolean }[] = [
  { key: 'hero_eyebrow', label: 'Hero eyebrow' },
  { key: 'hero_headline', label: 'Hero headline', multiline: true },
  { key: 'hero_subheadline', label: 'Hero subheadline', multiline: true },
  { key: 'hero_cta_primary', label: 'Hero button (primary)' },
  { key: 'hero_cta_secondary', label: 'Hero button (secondary)' },
  { key: 'about_heading', label: 'About — heading' },
  { key: 'about_description', label: 'About — intro', multiline: true },
  { key: 'work_heading', label: 'See our work — heading' },
  { key: 'work_description', label: 'See our work — description', multiline: true },
  { key: 'projects_heading', label: 'Projects — heading' },
  { key: 'projects_description', label: 'Projects — description', multiline: true },
  { key: 'team_heading', label: 'Team — heading' },
  { key: 'team_description', label: 'Team — description', multiline: true },
  { key: 'sponsors_heading', label: 'Sponsors — heading' },
  { key: 'sponsors_description', label: 'Sponsors — description', multiline: true },
  { key: 'contact_heading', label: 'Reach out to us — heading' },
  { key: 'contact_description', label: 'Reach out to us — description', multiline: true },
];

const SOCIAL_FIELDS = [
  { key: 'instagram_url' as const, toggle: 'show_instagram' as const, label: 'Instagram URL' },
  { key: 'tiktok_url' as const, toggle: 'show_tiktok' as const, label: 'TikTok URL' },
  { key: 'facebook_url' as const, toggle: 'show_facebook' as const, label: 'Facebook URL' },
  { key: 'linkedin_url' as const, toggle: 'show_linkedin' as const, label: 'LinkedIn URL' },
];

const STAT_FIELDS = [
  { key: 'stat_lives' as const, label: 'Lives impacted' },
  { key: 'stat_programmes' as const, label: 'Active programmes' },
  { key: 'stat_volunteers' as const, label: 'Active volunteers' },
  { key: 'stat_delivered' as const, label: 'Programmes delivered' },
];

const CONTACT_AND_DONATION_GROUPS = [
  {
    title: 'Contact',
    note: 'Phone and person shown in the footer and on the donation page.',
    fields: [
      { key: 'contact_phone' as const, label: 'Contact phone' },
      { key: 'contact_person' as const, label: 'Contact person' },
    ],
  },
  {
    title: 'Bank account',
    note: 'Shown under the Bank Account tab on the donate page.',
    fields: [
      { key: 'donation_bank' as const, label: 'Bank name' },
      { key: 'donation_account_title' as const, label: 'Account title' },
      { key: 'donation_iban' as const, label: 'IBAN' },
      { key: 'donation_account_number' as const, label: 'Account number (optional)' },
    ],
  },
  {
    title: 'EasyPaisa / JazzCash',
    note: 'Shown under the wallet tab on the donate page.',
    fields: [
      { key: 'wallet_account_title' as const, label: 'Wallet account title' },
      { key: 'wallet_easypaisa' as const, label: 'EasyPaisa number' },
      { key: 'wallet_jazzcash' as const, label: 'JazzCash number' },
    ],
  },
];

const SECTION_VISIBILITY = [
  { key: 'show_focus' as const, label: 'See our work (four pillars)' },
  { key: 'show_projects' as const, label: 'Projects & initiatives' },
  { key: 'show_team' as const, label: 'Meet our team' },
  { key: 'show_sponsors' as const, label: 'Sponsors & partners' },
  { key: 'show_contact' as const, label: 'Reach out to us (footer)' },
];

export function ContentTab({
  settings,
  onSaved,
}: {
  settings: SiteSettings;
  onSaved: () => Promise<void>;
}) {
  const { refreshSite, toast } = useApp();
  const [draft, setDraft] = useState<SiteSettings>({ ...settings });
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [confirmRemoveLogo, setConfirmRemoveLogo] = useState(false);

  useEffect(() => {
    setDraft({ ...settings });
  }, [settings]);

  const update = <K extends keyof SiteSettings>(key: K, val: SiteSettings[K]) =>
    setDraft((prev) => ({ ...prev, [key]: val }));

  const saveContent = async () => {
    const donateVal = (draft.donate_url || '').trim();
    if (donateVal && !/^https?:\/\//i.test(donateVal) && !donateVal.startsWith('/')) {
      toast.error('Donate button link must start with https://, http://, or /');
      return;
    }
    for (const item of SOCIAL_FIELDS) {
      const val = (draft[item.key] || '').trim();
      if (val && !/^https?:\/\//i.test(val)) {
        toast.error(`${item.label} must start with https:// or http://`);
        return;
      }
    }
    setSaving(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings: draft }),
      });
      toast.success('Website content saved');
      await onSaved();
      await refreshSite(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the content');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Text content</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          Hero copy, button labels and every section heading and description.
        </p>
        <div className="mt-4 space-y-3.5">
          {TEXT_FIELDS.map((field) => (
            <div key={field.key}>
              <label htmlFor={field.key} className={LABEL_CLASS}>
                {field.label}
              </label>
              {field.multiline ? (
                <textarea
                  id={field.key}
                  value={String(draft[field.key] || '')}
                  onChange={(e) => update(field.key, e.target.value)}
                  rows={2}
                  className={TEXTAREA_CLASS}
                />
              ) : (
                <input
                  id={field.key}
                  value={String(draft[field.key] || '')}
                  onChange={(e) => update(field.key, e.target.value)}
                  className={INPUT_CLASS}
                />
              )}
            </div>
          ))}
        </div>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Social media &amp; donations</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          Social icons appear in “Reach out to us”. Switch one off to hide it, or leave its link
          empty to remove it from the site.
        </p>
        <div className="mt-4">
          <label htmlFor="donate_url" className={LABEL_CLASS}>
            Donate button link
          </label>
          <input
            id="donate_url"
            value={draft.donate_url || ''}
            onChange={(e) => update('donate_url', e.target.value)}
            placeholder="https://your-donation-page.com (empty = /donate)"
            className={INPUT_CLASS}
          />
        </div>
        <div className="mt-4 space-y-2.5">
          {SOCIAL_FIELDS.map((item) => (
            <div
              key={item.key}
              className="rounded-xl border border-ink/10 bg-bone/50 px-4 py-3"
            >
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={item.key} className={LABEL_CLASS}>
                  {item.label}
                </label>
                <ToggleSwitch
                  checked={draft[item.toggle] !== false}
                  onCheckedChange={(v) => update(item.toggle, v)}
                />
              </div>
              <input
                id={item.key}
                value={draft[item.key] || ''}
                onChange={(e) => update(item.key, e.target.value)}
                placeholder="https://"
                className={INPUT_CLASS}
              />
            </div>
          ))}
        </div>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Key numbers</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          The figures shown in the hero impact strip.
        </p>
        <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
          {STAT_FIELDS.map((stat) => (
            <div key={stat.key}>
              <label htmlFor={stat.key} className={LABEL_CLASS}>
                {stat.label}
              </label>
              <input
                id={stat.key}
                value={draft[stat.key] || ''}
                onChange={(e) => update(stat.key, e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          ))}
        </div>
      </section>

      {CONTACT_AND_DONATION_GROUPS.map((group) => (
        <section key={group.title} className={CARD_CLASS}>
          <h2 className="font-heading text-[15px] font-bold text-ink">{group.title}</h2>
          <p className="mt-1 text-[12.5px] text-ink/50">{group.note}</p>
          <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
            {group.fields.map((field) => (
              <div key={field.key}>
                <label htmlFor={field.key} className={LABEL_CLASS}>
                  {field.label}
                </label>
                <input
                  id={field.key}
                  value={draft[field.key] || ''}
                  onChange={(e) => update(field.key, e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Brand logo</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          Shown in the header, footer, about and volunteer pages, in place of the built-in emblem
          and wordmark. A wide PNG or SVG works best. Remove it to go back to the built-in emblem,
          then save.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="grid h-14 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-bone">
            {draft.logo_url ? (
              <OptimizedImage
                src={draft.logo_url}
                alt="Current logo"
                loading="lazy"
                sizes="96px"
                className="h-full w-full object-contain p-1"
              />
            ) : (
              <span className="text-[10px] font-semibold text-ink/40">None</span>
            )}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-maroon/25 px-4 py-2.5 text-[12.5px] font-semibold text-maroon transition hover:bg-maroon-soft">
            {uploadingLogo ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {draft.logo_url ? 'Replace logo' : 'Upload logo'}
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setUploadingLogo(true);
                try {
                  const url = await uploadImageFile(file, 'public', { maxDimension: 600 });
                  update('logo_url', url);
                  toast.success('Logo ready — save content to publish it');
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Could not upload that image');
                } finally {
                  setUploadingLogo(false);
                }
              }}
              className="sr-only"
            />
          </label>
          {draft.logo_url && (
            <button
              type="button"
              onClick={() => setConfirmRemoveLogo(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-ink/12 px-4 py-2.5 text-[12.5px] font-semibold text-ink/55 transition hover:border-red-300 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
              Remove logo
            </button>
          )}
        </div>
        <ConfirmModal
          open={confirmRemoveLogo}
          title="Remove brand logo?"
          message="The built-in Helping Hands Foundation emblem will be shown until you upload a new logo and save."
          confirmLabel="Remove logo"
          onCancel={() => setConfirmRemoveLogo(false)}
          onConfirm={() => {
            update('logo_url', '');
            setConfirmRemoveLogo(false);
            toast.success('Logo cleared — save content to publish');
          }}
        />
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Hero photograph</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          Main photograph displayed on the homepage hero banner. Save content after uploading to
          publish changes.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-bone">
            <OptimizedImage
              src={draft.hero_image_url || '/images/hero.png'}
              alt="Current hero banner"
              loading="lazy"
              sizes="96px"
              className="h-full w-full object-cover"
            />
          </span>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-maroon/25 px-4 py-2.5 text-[12.5px] font-semibold text-maroon transition hover:bg-maroon-soft">
            {uploadingHero ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            Replace hero photo
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setUploadingHero(true);
                try {
                  const url = await uploadImageFile(file, 'public', { maxDimension: 1600 });
                  update('hero_image_url', url);
                  toast.success('Hero photo ready — save content to publish it');
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Could not upload that image');
                } finally {
                  setUploadingHero(false);
                }
              }}
              className="sr-only"
            />
          </label>
          {draft.hero_image_url && draft.hero_image_url !== '/images/hero.png' && (
            <button
              type="button"
              onClick={() => {
                update('hero_image_url', '/images/hero.png');
                toast.success('Default hero photo restored — save content to publish');
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-ink/12 px-4 py-2.5 text-[12.5px] font-semibold text-ink/55 transition hover:border-maroon/35 hover:text-maroon"
            >
              Reset default
            </button>
          )}
        </div>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Analytics</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">
          Paste your Google Analytics 4 measurement ID to track visits plus actions. Leave empty to
          switch tracking off.
        </p>
        <div className="mt-4">
          <label htmlFor="ga_measurement_id" className={LABEL_CLASS}>
            GA4 measurement ID
          </label>
          <input
            id="ga_measurement_id"
            value={draft.ga_measurement_id || ''}
            onChange={(e) => update('ga_measurement_id', e.target.value.trim())}
            placeholder="G-XXXXXXXXXX"
            className={INPUT_CLASS}
          />
        </div>
      </section>

      <section className={CARD_CLASS}>
        <h2 className="font-heading text-[15px] font-bold text-ink">Section visibility</h2>
        <p className="mt-1 text-[12.5px] text-ink/50">Turn website sections on or off.</p>
        <div className="mt-4 space-y-1.5">
          {SECTION_VISIBILITY.map((sec) => (
            <label
              key={sec.key}
              className="flex items-center justify-between rounded-xl border border-ink/10 bg-bone/50 px-4 py-3"
            >
              <span className="text-[12.5px] font-medium text-ink/65">{sec.label}</span>
              <ToggleSwitch
                checked={draft[sec.key] !== false}
                onCheckedChange={(v) => update(sec.key, v)}
              />
            </label>
          ))}
        </div>
      </section>

      <button
        type="button"
        onClick={saveContent}
        disabled={saving}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white transition hover:bg-maroon-deep disabled:opacity-60 sm:w-auto sm:px-8"
      >
        {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Save content
      </button>
    </div>
  );
}

/* ---------------- FOCUS AREAS TAB ---------------- */

const PILLAR_ICONS = [
  { value: 'graduation', label: 'Education — graduation cap' },
  { value: 'women', label: 'Women — person figure' },
  { value: 'hands', label: 'Hands holding a heart' },
  { value: 'heart', label: 'Heart' },
  { value: 'handshake', label: 'Handshake' },
  { value: 'book', label: 'Open book' },
  { value: 'users', label: 'Group of people' },
  { value: 'trending', label: 'Growth arrow' },
];

function FocusAreaModal({
  area,
  onClose,
  onSaved,
}: {
  area: Partial<FocusArea>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { toast } = useApp();
  const [form, setForm] = useState({
    title: area.title || '',
    description: area.description || '',
    icon: area.icon || 'heart',
    image_url: area.image_url || '',
    status: area.status || 'Ongoing',
    display_order: area.display_order ?? 0,
    active: area.active !== false,
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    setError('');
    if (!form.title.trim()) {
      setError('A pillar title is required.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/admin/focus-areas', {
        method: 'POST',
        body: JSON.stringify({
          id: area.id,
          ...form,
          title: form.title.trim(),
          display_order: Number(form.display_order) || 0,
        }),
      });
      toast.success(area.id ? 'Pillar updated' : 'Pillar added');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that pillar.');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close pillar modal"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-ink/40 hover:bg-bone hover:text-maroon"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 className="font-heading text-lg font-extrabold tracking-tight text-ink">
          {area.id ? 'Edit pillar' : 'Add pillar'}
        </h3>
        <p className="mt-1 text-[13px] text-ink/55">
          Appears in the “See our work” cards as soon as you save.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="flex items-center gap-3">
            <div className="h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-bone">
              {form.image_url ? (
                <OptimizedImage
                  src={form.image_url}
                  alt="Pillar"
                  loading="lazy"
                  sizes="96px"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-ink/25">
                  <ImageIcon className="h-4 w-4" />
                </div>
              )}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink/12 px-4 py-2 text-[12.5px] font-semibold text-ink/65 transition hover:border-maroon/40 hover:text-maroon">
              {uploading ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {uploading ? 'Uploading…' : form.image_url ? 'Replace image' : 'Upload image'}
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
                    const url = await uploadImageFile(file, 'public', { maxDimension: 1200 });
                    setForm((p) => ({ ...p, image_url: url }));
                    toast.success('Image uploaded — click Save to publish');
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Could not upload that image.';
                    setError(msg);
                    toast.error(msg);
                  } finally {
                    setUploading(false);
                  }
                }}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label htmlFor="pillar-title" className={LABEL_CLASS}>
              Title
            </label>
            <input
              id="pillar-title"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Education"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="pillar-description" className={LABEL_CLASS}>
              Description
            </label>
            <textarea
              id="pillar-description"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              rows={3}
              placeholder="Free education, books and school support for every child"
              className={TEXTAREA_CLASS}
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="pillar-icon" className={LABEL_CLASS}>
                Icon
              </label>
              <select
                id="pillar-icon"
                value={form.icon}
                onChange={(e) => setForm((p) => ({ ...p, icon: e.target.value }))}
                className={INPUT_CLASS}
              >
                {PILLAR_ICONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pillar-status" className={LABEL_CLASS}>
                Status
              </label>
              <select
                id="pillar-status"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className={INPUT_CLASS}
              >
                <option value="Ongoing">Ongoing</option>
                <option value="Completed">Completed</option>
                <option value="Planned">Planned</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="pillar-order" className={LABEL_CLASS}>
                Display order
              </label>
              <input
                id="pillar-order"
                type="number"
                value={form.display_order}
                onChange={(e) => setForm((p) => ({ ...p, display_order: Number(e.target.value) }))}
                className={INPUT_CLASS}
              />
            </div>
            <label className="mt-6 flex items-center justify-between rounded-xl border border-ink/10 bg-bone/50 px-4 py-2.5">
              <span className="text-[12.5px] font-medium text-ink/70">Visible on site</span>
              <ToggleSwitch
                checked={form.active}
                onCheckedChange={(v) => setForm((p) => ({ ...p, active: v }))}
              />
            </label>
          </div>

          {error && (
            <p className="rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 hover:border-maroon/35 hover:text-maroon"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white hover:bg-maroon-deep disabled:opacity-60"
            >
              {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {area.id ? 'Save changes' : 'Add pillar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function FocusAreasTab({
  areas,
  onChanged,
  onHoldDelete,
}: {
  areas: FocusArea[];
  onChanged: () => Promise<void>;
  onHoldDelete?: (area: FocusArea) => void;
}) {
  const { refreshSite, toast } = useApp();
  const [editing, setEditing] = useState<Partial<FocusArea> | null>(null);
  const [pendingDelete, setPendingDelete] = useState<FocusArea | null>(null);
  const [busyId, setBusyId] = useState('');

  const handleDelete = async (area: FocusArea) => {
    setBusyId(area.id);
    try {
      await apiFetch(`/api/admin/focus-areas/${area.id}`, { method: 'DELETE' });
      toast.success('Pillar removed');
      setPendingDelete(null);
      await onChanged();
      await refreshSite(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove that pillar');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-ink/50">
          Everything here appears in “See our work”, lowest order first.
        </p>
        <button
          type="button"
          onClick={() => setEditing({})}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-maroon px-4 py-2.5 text-[12.5px] font-semibold text-white transition hover:bg-maroon-deep"
        >
          <Plus className="h-3.5 w-3.5" />
          Add pillar
        </button>
      </div>

      <div className="mt-4 space-y-2.5">
        {areas.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink/15 bg-white px-5 py-10 text-center text-[13px] text-ink/45">
            No focus areas yet. Add the first one.
          </p>
        ) : (
          areas.map((area) => (
            <article
              key={area.id}
              className="flex items-center gap-3 rounded-2xl border border-ink/8 bg-white p-3 sm:p-4"
            >
              <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-ink/8 bg-bone">
                {area.image_url ? (
                  <OptimizedImage
                    src={area.image_url}
                    alt={area.title}
                    loading="lazy"
                    decoding="async"
                    sizes="96px"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center text-ink/25">
                    <ImageIcon className="h-4 w-4" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-heading text-[14px] font-bold text-ink">
                    {area.title}
                  </p>
                  {!area.active && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-red-500">
                      Hidden
                    </span>
                  )}
                </div>
                <p className="truncate text-[12px] text-ink/55">{area.description}</p>
                <p className="text-[10.5px] text-ink/35">
                  {area.status} · order {area.display_order}
                </p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditing(area)}
                  aria-label={`Edit ${area.title}`}
                  className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-maroon/35 hover:text-maroon"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => (onHoldDelete ? onHoldDelete(area) : setPendingDelete(area))}
                  disabled={busyId === area.id}
                  aria-label={`Remove ${area.title}`}
                  className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
                >
                  {busyId === area.id ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {editing && (
        <FocusAreaModal
          area={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await onChanged();
            await refreshSite(true);
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete focus area?"
        message={
          pendingDelete
            ? `Remove "${pendingDelete.title}" from the website? This action is recorded in the admin activity log.`
            : ''
        }
        confirmLabel="Delete pillar"
        busy={Boolean(pendingDelete && busyId === pendingDelete.id)}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) return handleDelete(pendingDelete);
        }}
      />
    </div>
  );
}

/* ---------------- PROJECTS TAB ---------------- */

function ProjectModal({
  project,
  onClose,
  onSaved,
}: {
  project: Partial<ProjectItem>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { toast } = useApp();
  const initialGallery = useMemo(
    () => getProjectGalleryImages(project),
    [project],
  );
  const [form, setForm] = useState({
    title: project.title || '',
    category: project.category || 'Community Support',
    status: project.status || 'Ongoing',
    location: project.location || '',
    period: project.period || '',
    summary: project.summary || '',
    description: project.description || '',
    image_url: initialGallery[0] || '',
    gallery_images: initialGallery,
    funded: project.funded != null ? String(project.funded) : '0',
    display_order: String(project.display_order ?? 0),
    active: project.active !== false,
  });
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(
    null,
  );
  const uploading = uploadProgress !== null;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const updateGallery = (updater: (prev: string[]) => string[]) => {
    setForm((p) => {
      const nextGallery = updater(p.gallery_images);
      return {
        ...p,
        gallery_images: nextGallery,
        image_url: nextGallery[0] || '',
      };
    });
  };

  const handleMoveImage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    updateGallery((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleSetCover = (index: number) => {
    if (index <= 0) return;
    updateGallery((prev) => {
      if (index >= prev.length) return prev;
      const selected = prev[index];
      return [selected, ...prev.slice(0, index), ...prev.slice(index + 1)];
    });
    toast.success('Cover image updated — click Save to publish');
  };

  const handleRemoveImage = (index: number) => {
    updateGallery((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const remainingSlots = MAX_PROJECT_GALLERY_IMAGES - form.gallery_images.length;
    if (remainingSlots <= 0) {
      const msg = `You can add up to ${MAX_PROJECT_GALLERY_IMAGES} images per project.`;
      setError(msg);
      toast.error(msg);
      return;
    }

    const toUpload = files.slice(0, remainingSlots);
    const skippedCount = files.length - toUpload.length;
    const failures: string[] = [];
    let uploadedCount = 0;
    setError('');

    for (let i = 0; i < toUpload.length; i++) {
      const file = toUpload[i];
      setUploadProgress({ current: i + 1, total: toUpload.length });
      try {
        const url = await uploadImageFile(file, 'public', { maxDimension: 1600 });
        updateGallery((prev) =>
          prev.includes(url) || prev.length >= MAX_PROJECT_GALLERY_IMAGES ? prev : [...prev, url],
        );
        uploadedCount += 1;
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Upload failed.';
        failures.push(`${file.name}: ${reason}`);
      }
    }

    setUploadProgress(null);

    if (uploadedCount > 0) {
      toast.success(
        uploadedCount === 1
          ? 'Image uploaded — click Save to publish'
          : `${uploadedCount} images uploaded — click Save to publish`,
      );
    }

    const notices: string[] = [];
    if (skippedCount > 0) {
      notices.push(
        `Skipped ${skippedCount} image${skippedCount === 1 ? '' : 's'} (maximum ${MAX_PROJECT_GALLERY_IMAGES} per project).`,
      );
    }
    if (failures.length > 0) {
      notices.push(`Could not upload: ${failures.join('; ')}`);
    }
    if (notices.length > 0) {
      const combined = notices.join(' ');
      setError(combined);
      if (failures.length > 0) toast.error(`Failed to upload ${failures.length} image(s)`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    setError('');
    if (!form.title.trim()) {
      setError('Project title is required.');
      return;
    }
    const parsedFunded = form.funded.trim() === '' ? 0 : Math.min(100, Math.max(0, Number(form.funded) || 0));
    const syncedGallery = form.gallery_images.filter(Boolean);
    const syncedCover = syncedGallery[0] || '';
    setSaving(true);
    try {
      await apiFetch('/api/admin/projects', {
        method: 'POST',
        body: JSON.stringify({
          id: project.id,
          ...form,
          title: form.title.trim(),
          image_url: syncedCover,
          gallery_images: syncedGallery,
          funded: parsedFunded,
          display_order: Number(form.display_order) || 0,
        }),
      });
      toast.success(project.id ? 'Project updated' : 'Project added');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that project.');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const atGalleryLimit = form.gallery_images.length >= MAX_PROJECT_GALLERY_IMAGES;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close project modal"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-ink/40 hover:bg-bone hover:text-maroon"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 className="font-heading text-lg font-extrabold tracking-tight text-ink">
          {project.id ? 'Edit project' : 'Add project'}
        </h3>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="rounded-2xl border border-ink/10 bg-bone/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className={LABEL_CLASS}>Project gallery</p>
                <p className="mt-0.5 text-[11.5px] text-ink/50">
                  First image is the cover shown on project cards ({form.gallery_images.length}/
                  {MAX_PROJECT_GALLERY_IMAGES}).
                </p>
              </div>
              <label
                className={`inline-flex items-center gap-2 rounded-full border border-ink/12 bg-white px-3.5 py-2 text-[12px] font-semibold transition ${
                  uploading || atGalleryLimit
                    ? 'cursor-not-allowed opacity-60 text-ink/45'
                    : 'cursor-pointer text-ink/70 hover:border-maroon/40 hover:text-maroon'
                }`}
              >
                {uploading ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploadProgress
                  ? `Uploading ${uploadProgress.current}/${uploadProgress.total}…`
                  : form.gallery_images.length > 0
                    ? 'Add images'
                    : 'Upload images'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploading || atGalleryLimit}
                  onChange={async (e) => {
                    const selected = e.target.files;
                    await handleUploadFiles(selected);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {form.gallery_images.length === 0 ? (
              <div className="mt-3 flex h-20 items-center justify-center gap-2 rounded-xl border border-dashed border-ink/15 bg-white text-[12px] text-ink/40">
                <ImageIcon className="h-4 w-4" />
                No images uploaded yet
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {form.gallery_images.map((imgUrl, idx) => {
                  const isCover = idx === 0;
                  return (
                    <li
                      key={`${imgUrl}-${idx}`}
                      className="flex items-center gap-3 rounded-xl border border-ink/8 bg-white p-2"
                    >
                      <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-ink/10 bg-bone">
                        <OptimizedImage
                          src={imgUrl}
                          alt={`Project image ${idx + 1}`}
                          loading="lazy"
                          sizes="80px"
                          className="h-full w-full object-cover"
                        />
                        {isCover && (
                          <span className="absolute left-1 top-1 rounded-full bg-gold px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.08em] text-[#3b2a05]">
                            Cover
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-semibold text-ink">
                          {isCover ? 'Cover image' : `Image ${idx + 1}`}
                        </p>
                        {!isCover && (
                          <button
                            type="button"
                            onClick={() => handleSetCover(idx)}
                            className="mt-1 inline-flex items-center gap-1 rounded-full border border-ink/12 px-2.5 py-0.5 text-[10.5px] font-semibold text-ink/60 transition hover:border-gold hover:bg-gold/15 hover:text-[#3b2a05]"
                          >
                            <Star className="h-3 w-3" />
                            Set as cover
                          </button>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveImage(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move image ${idx + 1} up`}
                          title="Move up"
                          className="grid h-8 w-8 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-maroon/35 hover:text-maroon disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveImage(idx, 1)}
                          disabled={idx === form.gallery_images.length - 1}
                          aria-label={`Move image ${idx + 1} down`}
                          title="Move down"
                          className="grid h-8 w-8 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-maroon/35 hover:text-maroon disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(idx)}
                          aria-label={`Remove image ${idx + 1}`}
                          title="Remove image"
                          className="grid h-8 w-8 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-red-300 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div>
            <label htmlFor="proj-title" className={LABEL_CLASS}>
              Title
            </label>
            <input
              id="proj-title"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="proj-category" className={LABEL_CLASS}>
                Category
              </label>
              <input
                id="proj-category"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="proj-status" className={LABEL_CLASS}>
                Status
              </label>
              <select
                id="proj-status"
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className={INPUT_CLASS}
              >
                <option value="Ongoing">Ongoing</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="proj-location" className={LABEL_CLASS}>
                Location
              </label>
              <input
                id="proj-location"
                value={form.location}
                onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="proj-period" className={LABEL_CLASS}>
                Period
              </label>
              <input
                id="proj-period"
                value={form.period}
                onChange={(e) => setForm((p) => ({ ...p, period: e.target.value }))}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="proj-summary" className={LABEL_CLASS}>
              Short summary
            </label>
            <textarea
              id="proj-summary"
              value={form.summary}
              onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
              rows={2}
              className={TEXTAREA_CLASS}
            />
          </div>

          <div>
            <label htmlFor="proj-description" className={LABEL_CLASS}>
              Full description
            </label>
            <textarea
              id="proj-description"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              rows={4}
              className={TEXTAREA_CLASS}
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-3">
            <div>
              <label htmlFor="proj-funded" className={LABEL_CLASS}>
                Funded (%)
              </label>
              <input
                id="proj-funded"
                type="number"
                min={0}
                max={100}
                value={form.funded}
                onChange={(e) => setForm((p) => ({ ...p, funded: e.target.value }))}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="proj-order" className={LABEL_CLASS}>
                Order
              </label>
              <input
                id="proj-order"
                type="number"
                value={form.display_order}
                onChange={(e) => setForm((p) => ({ ...p, display_order: e.target.value }))}
                className={INPUT_CLASS}
              />
            </div>
            <label className="mt-6 flex items-center justify-between rounded-xl border border-ink/10 bg-bone/50 px-3 py-2.5">
              <span className="text-[12px] font-medium text-ink/70">Active</span>
              <ToggleSwitch
                checked={form.active}
                onCheckedChange={(v) => setForm((p) => ({ ...p, active: v }))}
              />
            </label>
          </div>

          {error && (
            <p className="rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 hover:border-maroon/35 hover:text-maroon"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white hover:bg-maroon-deep disabled:opacity-60"
            >
              {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {project.id ? 'Save changes' : 'Add project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ProjectsTab({
  projects,
  onChanged,
  onHoldDelete,
}: {
  projects: ProjectItem[];
  onChanged: () => Promise<void>;
  onHoldDelete?: (project: ProjectItem) => void;
}) {
  const { refreshSite, toast } = useApp();
  const [editing, setEditing] = useState<Partial<ProjectItem> | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ProjectItem | null>(null);
  const [busyId, setBusyId] = useState('');

  const handleDelete = async (project: ProjectItem) => {
    setBusyId(project.id);
    try {
      await apiFetch(`/api/admin/projects/${project.id}`, { method: 'DELETE' });
      toast.success('Project removed');
      setPendingDelete(null);
      await onChanged();
      await refreshSite(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove that project');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-ink/50">
          Everything here appears in the Projects section, lowest order first.
        </p>
        <button
          type="button"
          onClick={() => setEditing({})}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-maroon px-4 py-2.5 text-[12.5px] font-semibold text-white transition hover:bg-maroon-deep"
        >
          <Plus className="h-3.5 w-3.5" />
          Add project
        </button>
      </div>

      <div className="mt-4 space-y-2.5">
        {projects.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink/15 bg-white px-5 py-10 text-center text-[13px] text-ink/45">
            No projects yet. Add the first one.
          </p>
        ) : (
          projects.map((proj) => {
            const galleryCount = getProjectGalleryImages(proj).length;
            return (
            <article
              key={proj.id}
              className="flex items-center gap-3 rounded-2xl border border-ink/8 bg-white p-3 sm:p-4"
            >
              <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-ink/8 bg-bone">
                {proj.image_url ? (
                  <OptimizedImage
                    src={proj.image_url}
                    alt={proj.title}
                    loading="lazy"
                    decoding="async"
                    sizes="96px"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center text-ink/25">
                    <ImageIcon className="h-4 w-4" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-heading text-[14px] font-bold text-ink">
                    {proj.title}
                  </p>
                  <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-ink/45">
                    {proj.status}
                  </span>
                  {!proj.active && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-red-500">
                      Hidden
                    </span>
                  )}
                </div>
                <p className="truncate text-[12px] text-maroon">{proj.category || '—'}</p>
                <p className="text-[10.5px] text-ink/35">
                  {proj.location || '—'} · order {proj.display_order}
                  {galleryCount > 1 ? ` · ${galleryCount} photos` : ''}
                </p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditing(proj)}
                  aria-label={`Edit ${proj.title}`}
                  className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-maroon/35 hover:text-maroon"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => (onHoldDelete ? onHoldDelete(proj) : setPendingDelete(proj))}
                  disabled={busyId === proj.id}
                  aria-label={`Remove ${proj.title}`}
                  className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
                >
                  {busyId === proj.id ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </article>
            );
          })
        )}
      </div>

      {editing && (
        <ProjectModal
          project={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await onChanged();
            await refreshSite(true);
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete project?"
        message={
          pendingDelete
            ? `Remove "${pendingDelete.title}" permanently? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete project"
        busy={Boolean(pendingDelete && busyId === pendingDelete.id)}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) return handleDelete(pendingDelete);
        }}
      />
    </div>
  );
}

/* ---------------- TEAM TAB ---------------- */

function TeamModal({
  member,
  onClose,
  onSaved,
}: {
  member: Partial<TeamMember>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { toast } = useApp();
  const [name, setName] = useState(member.name || '');
  const [role, setRole] = useState(member.role || '');
  const [category, setCategory] = useState(member.category || 'Core team');
  const [location, setLocation] = useState(member.location || '');
  const [bio, setBio] = useState(member.bio || '');
  const [order, setOrder] = useState(String(member.display_order ?? 1));
  const [active, setActive] = useState(member.active !== false);
  const [photoUrl, setPhotoUrl] = useState(member.photo_url || '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    setError('');
    if (!name.trim() || !role.trim()) {
      setError('Name and role are required.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/admin/team', {
        method: 'POST',
        body: JSON.stringify({
          id: member.id,
          name: name.trim(),
          role: role.trim(),
          category,
          location: location.trim(),
          bio: bio.trim(),
          photo_url: photoUrl,
          display_order: Number.isNaN(Number(order)) ? 1 : Number(order),
          active,
        }),
      });
      toast.success(member.id ? 'Team member updated' : 'Team member added');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that member.');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close team modal"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-ink/40 hover:bg-bone hover:text-maroon"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 className="font-heading text-lg font-extrabold tracking-tight text-ink">
          {member.id ? 'Edit team member' : 'Add team member'}
        </h3>
        <p className="mt-1 text-[13px] text-ink/55">
          Appears in the 3D carousel on the website.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="flex items-center gap-3">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-bone">
              {photoUrl ? (
                <OptimizedImage
                  src={photoUrl}
                  alt="Team member"
                  loading="lazy"
                  sizes="96px"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-ink/25">
                  <Upload className="h-4 w-4" />
                </div>
              )}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink/12 px-4 py-2 text-[12.5px] font-semibold text-ink/65 transition hover:border-maroon/40 hover:text-maroon">
              {uploading ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {uploading ? 'Uploading…' : photoUrl ? 'Replace photo' : 'Upload photo'}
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
                    const url = await uploadImageFile(file, 'public', { maxDimension: 1200 });
                    setPhotoUrl(url);
                    toast.success('Photo uploaded — click Save changes to publish');
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Could not upload that photo.';
                    setError(msg);
                    toast.error(msg);
                  } finally {
                    setUploading(false);
                  }
                }}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="team-name" className={LABEL_CLASS}>
                Name
              </label>
              <input
                id="team-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="team-role" className={LABEL_CLASS}>
                Role / designation
              </label>
              <input
                id="team-role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-3">
            <div>
              <label htmlFor="team-category" className={LABEL_CLASS}>
                Group
              </label>
              <select
                id="team-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="Leadership">Leadership</option>
                <option value="Core team">Core team</option>
                <option value="Volunteer">Volunteer</option>
              </select>
            </div>
            <div>
              <label htmlFor="team-location" className={LABEL_CLASS}>
                City
              </label>
              <input
                id="team-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="team-order" className={LABEL_CLASS}>
                Order
              </label>
              <input
                id="team-order"
                type="number"
                min={0}
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="team-bio" className={LABEL_CLASS}>
              Short bio
            </label>
            <textarea
              id="team-bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={3}
              className={TEXTAREA_CLASS}
            />
          </div>

          <label className="flex items-center justify-between rounded-xl border border-ink/10 bg-bone/50 px-4 py-2.5">
            <span className="text-[12.5px] font-medium text-ink/70">Visible on site</span>
            <ToggleSwitch checked={active} onCheckedChange={setActive} />
          </label>

          {error && (
            <p className="rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 hover:border-maroon/35 hover:text-maroon"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white hover:bg-maroon-deep disabled:opacity-60"
            >
              {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {member.id ? 'Save changes' : 'Add team member'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function TeamTab({
  team,
  onChanged,
  onHoldDelete,
}: {
  team: TeamMember[];
  onChanged: () => Promise<void>;
  onHoldDelete?: (member: TeamMember) => void;
}) {
  const { refreshSite, toast } = useApp();
  const [editing, setEditing] = useState<Partial<TeamMember> | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TeamMember | null>(null);
  const [busyId, setBusyId] = useState('');

  const handleDelete = async (member: TeamMember) => {
    setBusyId(member.id);
    try {
      await apiFetch(`/api/admin/team/${member.id}`, { method: 'DELETE' });
      toast.success('Team member removed');
      setPendingDelete(null);
      await onChanged();
      await refreshSite(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove that member');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-ink/50">
          Shown in the Meet our team 3D carousel, lowest order first.
        </p>
        <button
          type="button"
          onClick={() => setEditing({})}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-maroon px-4 py-2.5 text-[12.5px] font-semibold text-white transition hover:bg-maroon-deep"
        >
          <Plus className="h-3.5 w-3.5" />
          Add member
        </button>
      </div>

      <div className="mt-4 space-y-2.5">
        {team.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink/15 bg-white px-5 py-10 text-center text-[13px] text-ink/45">
            No team members yet. Add the first one.
          </p>
        ) : (
          team.map((member) => (
            <article
              key={member.id}
              className="flex items-center gap-3 rounded-2xl border border-ink/8 bg-white p-3 sm:p-4"
            >
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-ink/8 bg-bone">
                {member.photo_url ? (
                  <OptimizedImage
                    src={member.photo_url}
                    alt={member.name}
                    loading="lazy"
                    decoding="async"
                    sizes="96px"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center text-[11px] font-bold text-ink/40">
                    {member.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-heading text-[14px] font-bold text-ink">
                    {member.name}
                  </p>
                  <span className="rounded-full bg-gold-soft px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-[#7a5c11]">
                    {member.category}
                  </span>
                  {!member.active && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-red-500">
                      Hidden
                    </span>
                  )}
                </div>
                <p className="truncate text-[12px] text-maroon">{member.role}</p>
                <p className="text-[10.5px] text-ink/35">
                  {member.location || '—'} · order {member.display_order}
                </p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditing(member)}
                  aria-label={`Edit ${member.name}`}
                  className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-maroon/35 hover:text-maroon"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => (onHoldDelete ? onHoldDelete(member) : setPendingDelete(member))}
                  disabled={busyId === member.id}
                  aria-label={`Remove ${member.name}`}
                  className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
                >
                  {busyId === member.id ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {editing && (
        <TeamModal
          member={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await onChanged();
            await refreshSite(true);
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete team member?"
        message={
          pendingDelete
            ? `Remove ${pendingDelete.name} from the Meet our team carousel?`
            : ''
        }
        confirmLabel="Delete member"
        busy={Boolean(pendingDelete && busyId === pendingDelete.id)}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) return handleDelete(pendingDelete);
        }}
      />
    </div>
  );
}

/* ---------------- PARTNERS TAB ---------------- */

function PartnerModal({
  partner,
  onClose,
  onSaved,
}: {
  partner: Partial<PartnerItem>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { toast } = useApp();
  const [name, setName] = useState(partner.name || '');
  const [logoUrl, setLogoUrl] = useState(partner.logo_url || '');
  const [websiteUrl, setWebsiteUrl] = useState(partner.website_url || '');
  const [order, setOrder] = useState(String(partner.display_order ?? 0));
  const [active, setActive] = useState(partner.active !== false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading) return;
    setError('');
    if (!name.trim()) {
      setError('Partner name is required.');
      return;
    }
    const cleanUrl = websiteUrl.trim();
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      setError('Website URL must start with https:// or http://.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/admin/partners', {
        method: 'POST',
        body: JSON.stringify({
          id: partner.id,
          name: name.trim(),
          logo_url: logoUrl,
          website_url: cleanUrl,
          display_order: Number.isNaN(Number(order)) ? 0 : Number(order),
          active,
        }),
      });
      toast.success(partner.id ? 'Partner updated' : 'Partner added');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that partner.');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close partner modal"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-ink/40 hover:bg-bone hover:text-maroon"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 className="font-heading text-lg font-extrabold tracking-tight text-ink">
          {partner.id ? 'Edit partner' : 'Add partner'}
        </h3>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-ink/10 bg-bone">
              {logoUrl ? (
                <OptimizedImage
                  src={logoUrl}
                  alt="Partner logo"
                  loading="lazy"
                  sizes="96px"
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                <span className="text-[10px] font-semibold text-ink/35">None</span>
              )}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-ink/12 px-4 py-2 text-[12.5px] font-semibold text-ink/65 transition hover:border-maroon/40 hover:text-maroon">
              {uploading ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {uploading ? 'Uploading…' : logoUrl ? 'Replace logo' : 'Upload logo'}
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
                    const url = await uploadImageFile(file, 'public', { maxDimension: 600 });
                    setLogoUrl(url);
                    toast.success('Logo uploaded — click Save changes to publish');
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Could not upload that logo.';
                    setError(msg);
                    toast.error(msg);
                  } finally {
                    setUploading(false);
                  }
                }}
                className="hidden"
              />
            </label>
            {logoUrl && (
              <button
                type="button"
                onClick={() => setLogoUrl('')}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink/12 px-3 py-2 text-[12px] font-semibold text-ink/55 hover:border-red-300 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove logo
              </button>
            )}
          </div>

          <div>
            <label htmlFor="partner-name" className={LABEL_CLASS}>
              Partner name
            </label>
            <input
              id="partner-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="partner-url" className={LABEL_CLASS}>
                Website URL
              </label>
              <input
                id="partner-url"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="partner-order" className={LABEL_CLASS}>
                Order
              </label>
              <input
                id="partner-order"
                type="number"
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-ink/10 bg-bone/50 px-4 py-2.5">
            <span className="text-[12.5px] font-medium text-ink/70">Visible on site</span>
            <ToggleSwitch checked={active} onCheckedChange={setActive} />
          </label>

          {error && (
            <p className="rounded-xl bg-maroon-soft px-3.5 py-2.5 text-[12.5px] text-maroon">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-ink/12 px-4 text-sm font-semibold text-ink/60 hover:border-maroon/35 hover:text-maroon"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-maroon text-sm font-semibold text-white hover:bg-maroon-deep disabled:opacity-60"
            >
              {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {partner.id ? 'Save changes' : 'Add partner'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function PartnersTab({
  partners,
  onChanged,
}: {
  partners: PartnerItem[];
  onChanged: () => Promise<void>;
}) {
  const { refreshSite, toast } = useApp();
  const [editing, setEditing] = useState<Partial<PartnerItem> | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PartnerItem | null>(null);
  const [pendingLogoRemove, setPendingLogoRemove] = useState<PartnerItem | null>(null);
  const [busyId, setBusyId] = useState('');

  const handleDelete = async (partner: PartnerItem) => {
    setBusyId(partner.id);
    try {
      await apiFetch(`/api/admin/partners/${partner.id}`, { method: 'DELETE' });
      toast.success('Partner removed');
      setPendingDelete(null);
      await onChanged();
      await refreshSite(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove that partner');
    } finally {
      setBusyId('');
    }
  };

  const handleUploadLogo = async (
    partner: PartnerItem,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyId(partner.id);
    try {
      const url = await uploadImageFile(file, 'public', { maxDimension: 600 });
      await apiFetch('/api/admin/partners', {
        method: 'POST',
        body: JSON.stringify({
          id: partner.id,
          name: partner.name,
          logo_url: url,
          website_url: partner.website_url || '',
          display_order: partner.display_order,
          active: partner.active,
        }),
      });
      toast.success('Logo updated');
      await onChanged();
      await refreshSite(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not upload that logo');
    } finally {
      setBusyId('');
    }
  };

  const handleRemoveLogo = async (partner: PartnerItem) => {
    setBusyId(partner.id);
    try {
      await apiFetch('/api/admin/partners', {
        method: 'POST',
        body: JSON.stringify({
          id: partner.id,
          name: partner.name,
          logo_url: '',
          website_url: partner.website_url || '',
          display_order: partner.display_order,
          active: partner.active,
        }),
      });
      toast.success('Logo removed');
      setPendingLogoRemove(null);
      await onChanged();
      await refreshSite(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove that logo');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-ink/50">
          The partner strip on the website, lowest order first.
        </p>
        <button
          type="button"
          onClick={() => setEditing({})}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-maroon px-4 py-2.5 text-[12.5px] font-semibold text-white transition hover:bg-maroon-deep"
        >
          <Plus className="h-3.5 w-3.5" />
          Add partner
        </button>
      </div>

      <div className="mt-4 space-y-2.5">
        {partners.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink/15 bg-white px-5 py-10 text-center text-[13px] text-ink/45">
            No partners yet. Add the first one.
          </p>
        ) : (
          partners.map((partner) => (
            <article
              key={partner.id}
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-ink/8 bg-white p-3 sm:flex-nowrap sm:p-4"
            >
              <div className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-ink/8 bg-bone">
                {partner.logo_url ? (
                  <OptimizedImage
                    src={partner.logo_url}
                    alt={partner.name}
                    loading="lazy"
                    decoding="async"
                    sizes="96px"
                    className="h-full w-full object-contain p-1"
                  />
                ) : (
                  <span className="font-heading text-[10px] font-bold text-ink/40">
                    {partner.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-heading text-[14px] font-bold text-ink">
                    {partner.name}
                  </p>
                  {!partner.active && (
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-red-500">
                      Hidden
                    </span>
                  )}
                </div>
                <p className="truncate text-[11.5px] text-ink/40">
                  {partner.website_url || 'No link'} · order {partner.display_order}
                </p>
              </div>

              <div className="flex shrink-0 gap-1.5">
                <label
                  aria-label={`${partner.logo_url ? 'Replace' : 'Upload'} logo for ${partner.name}`}
                  title={partner.logo_url ? 'Replace logo' : 'Upload logo'}
                  className="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-maroon/35 hover:text-maroon"
                >
                  {busyId === partner.id ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleUploadLogo(partner, e)}
                    className="sr-only"
                  />
                </label>

                {partner.logo_url && (
                  <button
                    type="button"
                    onClick={() => setPendingLogoRemove(partner)}
                    disabled={busyId === partner.id}
                    aria-label={`Remove logo for ${partner.name}`}
                    title="Remove logo"
                    className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setEditing(partner)}
                  aria-label={`Edit ${partner.name}`}
                  className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-maroon/35 hover:text-maroon"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setPendingDelete(partner)}
                  disabled={busyId === partner.id}
                  aria-label={`Delete ${partner.name}`}
                  title="Delete partner"
                  className="grid h-9 w-9 place-items-center rounded-full border border-ink/12 text-ink/55 transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))
        )}
      </div>

      {editing && (
        <PartnerModal
          partner={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await onChanged();
            await refreshSite(true);
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(pendingLogoRemove)}
        title="Remove partner logo?"
        message={
          pendingLogoRemove
            ? `Remove the custom logo image for ${pendingLogoRemove.name}? The partner name and initials card will still remain.`
            : ''
        }
        confirmLabel="Remove logo"
        busy={Boolean(pendingLogoRemove && busyId === pendingLogoRemove.id)}
        onCancel={() => setPendingLogoRemove(null)}
        onConfirm={() => {
          if (pendingLogoRemove) return handleRemoveLogo(pendingLogoRemove);
        }}
      />

      <ConfirmModal
        open={Boolean(pendingDelete)}
        title="Delete partner?"
        message={
          pendingDelete
            ? `Permanently delete ${pendingDelete.name} from your website partners?`
            : ''
        }
        confirmLabel="Delete partner"
        busy={Boolean(pendingDelete && busyId === pendingDelete.id)}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) return handleDelete(pendingDelete);
        }}
      />
    </div>
  );
}

/* ---------------- VOLUNTEERS TAB ---------------- */

const VOLUNTEER_FILTERS = ['Pending', 'Approved', 'Rejected', 'All'] as const;
const STATUS_BADGE: Record<VolunteerStatus, string> = {
  Pending: 'bg-gold-soft text-[#7a5c11]',
  Approved: 'bg-emerald-50 text-emerald-700',
  Rejected: 'bg-red-50 text-red-600',
};

function VolunteerThumb({ photoUrl, fullName }: { photoUrl?: string; fullName: string }) {
  const initials = (fullName || '')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-bone">
      <VolunteerPhoto
        src={photoUrl}
        alt={fullName}
        loading="lazy"
        className="h-full w-full object-cover"
        fallback={
          <div className="grid h-full w-full place-items-center text-[11px] font-bold text-maroon/50">
            {initials || 'HH'}
          </div>
        }
      />
    </div>
  );
}

export function VolunteersTab({
  volunteers,
  onChanged,
}: {
  volunteers: VolunteerRecord[];
  onChanged: () => Promise<void>;
}) {
  const { toast } = useApp();
  const [filter, setFilter] = useState<(typeof VOLUNTEER_FILTERS)[number]>('Pending');
  const [cityFilter, setCityFilter] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [pendingReject, setPendingReject] = useState<VolunteerRecord | null>(null);

  const cityOptions = useMemo(() => {
    const cities = new Set(['Islamabad', 'Peshawar', 'Other']);
    volunteers.forEach((v) => {
      if (v.city) cities.add(v.city);
    });
    return ['All', ...Array.from(cities)];
  }, [volunteers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return volunteers.filter((v) => {
      if (filter !== 'All' && v.status !== filter) return false;
      if (cityFilter !== 'All' && v.city !== cityFilter) return false;
      if (!q) return true;
      return (
        v.full_name.toLowerCase().includes(q) ||
        v.volunteer_id.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        v.phone.toLowerCase().includes(q) ||
        v.role_title.toLowerCase().includes(q)
      );
    });
  }, [volunteers, filter, cityFilter, query]);

  const updateStatus = async (id: string, status: VolunteerStatus) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/volunteers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`Volunteer marked ${status.toLowerCase()}`);
      setPendingReject(null);
      await onChanged();
    } catch {
      toast.error('Could not update that volunteer');
    } finally {
      setBusyId('');
    }
  };

  const exportCsv = () => {
    const headers = [
      'Volunteer ID',
      'Full Name',
      'Status',
      'Chapter / City',
      'Role',
      'Email',
      'Phone',
      'Member Since',
      'Motivation',
    ];
    const rows = filtered.map((v) =>
      [
        v.volunteer_id,
        v.full_name,
        v.status,
        v.city,
        v.role_title,
        v.email,
        v.phone,
        v.member_since.slice(0, 10),
        v.motivation,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hhf-volunteers-${filter.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} volunteer record(s)`);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {VOLUNTEER_FILTERS.map((tab) => {
            const pendingCount = volunteers.filter((v) => v.status === 'Pending').length;
            return (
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
                {tab === 'Pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
              </button>
            );
          })}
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

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <label htmlFor="volunteers-search" className="sr-only">
            Search volunteers
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35"
            aria-hidden="true"
          />
          <input
            id="volunteers-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, ID (HHF-V-0001), email or phone…"
            className="h-10 w-full rounded-xl border border-ink/10 bg-white pl-10 pr-3.5 text-[13px] text-ink outline-none transition placeholder:text-ink/35 focus:border-maroon/40"
          />
        </div>
        <div>
          <label htmlFor="volunteers-city-filter" className="sr-only">
            Filter by city
          </label>
          <select
            id="volunteers-city-filter"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="h-10 w-full rounded-xl border border-ink/10 bg-white px-3.5 text-[13px] font-medium text-ink/75 outline-none transition focus:border-maroon/40 sm:w-44"
          >
            {cityOptions.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All chapters' : `${c} chapter`}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink/15 bg-white px-5 py-10 text-center text-[13px] text-ink/45">
            <p>
              No {filter === 'All' ? '' : filter.toLowerCase()} applications matching these filters.
            </p>
            {(filter !== 'All' || cityFilter !== 'All' || query.trim() !== '') && (
              <button
                type="button"
                onClick={() => {
                  setFilter('All');
                  setCityFilter('All');
                  setQuery('');
                }}
                className="mt-3 inline-flex rounded-full border border-maroon/25 px-4 py-1.5 text-[12px] font-semibold text-maroon transition hover:bg-maroon-soft"
              >
                Show all applications
              </button>
            )}
          </div>
        ) : (
          filtered.map((vol) => (
            <article key={vol.id} className="rounded-2xl border border-ink/8 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <VolunteerThumb photoUrl={vol.photo_url} fullName={vol.full_name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-heading text-[15px] font-bold text-ink">
                        {vol.full_name}
                      </p>
                      <span className="font-mono text-[11px] font-semibold text-maroon">
                        {vol.volunteer_id}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.1em] ${
                          STATUS_BADGE[vol.status] || 'bg-ink/8 text-ink/50'
                        }`}
                      >
                        {vol.status}
                      </span>
                      {vol.status === 'Approved' && (
                        <Link
                          to={`/verify?id=${encodeURIComponent(vol.volunteer_id)}`}
                          className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-maroon/75 hover:text-maroon hover:underline"
                        >
                          Verify ID
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-maroon">{vol.role_title}</p>
                    <p className="mt-1 break-all text-[11.5px] text-ink/45">
                      {vol.email} · {vol.phone} · {vol.city}
                    </p>
                    {vol.motivation && (
                      <p className="mt-2 max-w-xl break-words text-[12px] leading-relaxed text-ink/50">
                        {vol.motivation}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {busyId === vol.id ? (
                    <span className="grid h-9 w-9 place-items-center">
                      <LoaderCircle className="h-4 w-4 animate-spin text-maroon/60" />
                    </span>
                  ) : (
                    <>
                      {vol.status !== 'Approved' && (
                        <button
                          type="button"
                          onClick={() => updateStatus(vol.id, 'Approved')}
                          className="inline-flex items-center gap-1 rounded-full bg-maroon px-3 py-2 text-[11.5px] font-semibold text-white transition hover:bg-maroon-deep"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                      )}
                      {vol.status !== 'Rejected' && (
                        <button
                          type="button"
                          onClick={() => setPendingReject(vol)}
                          className="inline-flex items-center gap-1 rounded-full border border-ink/12 px-3 py-2 text-[11.5px] font-semibold text-ink/60 transition hover:border-red-300 hover:text-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      )}
                      {vol.status !== 'Pending' && (
                        <button
                          type="button"
                          onClick={() => updateStatus(vol.id, 'Pending')}
                          className="inline-flex items-center gap-1 rounded-full border border-ink/12 px-3 py-2 text-[11.5px] font-semibold text-ink/55 transition hover:border-gold/60 hover:text-[#7a5c11]"
                        >
                          <Clock3 className="h-3.5 w-3.5" />
                          Pending
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </article>
          ))
        )}
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-[11.5px] text-ink/40">
        <Clock3 className="h-3.5 w-3.5" />
        Approved volunteers keep their permanent ID ({volunteers[0]?.volunteer_id || 'HHF-V-0001'})
        and can verify via QR code at any time.
      </p>

      <ConfirmModal
        open={Boolean(pendingReject)}
        title="Reject volunteer application?"
        message={
          pendingReject
            ? `Mark ${pendingReject.full_name} (${pendingReject.volunteer_id}) as Rejected? Their permanent ID will remain reserved and verification will show their ID as inactive.`
            : ''
        }
        confirmLabel="Reject volunteer"
        busy={Boolean(pendingReject && busyId === pendingReject.id)}
        onCancel={() => setPendingReject(null)}
        onConfirm={() => {
          if (pendingReject) return updateStatus(pendingReject.id, 'Rejected');
        }}
      />
    </div>
  );
}
