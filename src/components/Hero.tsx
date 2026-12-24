import { ArrowRight, HandHeart } from 'lucide-react';
import { OptimizedImage } from './OptimizedImage';
import { HERO_STATS } from '../data/siteConstants';
import { Link } from '../lib/router';
import type { SiteSettings } from '../types';

export function Hero({
  settings,
  donateHref = '/donate',
  preview = false,
}: {
  settings: Partial<SiteSettings>;
  donateHref?: string;
  preview?: boolean;
}) {
  const lines = String(settings.hero_headline || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const leadingLines = lines.slice(0, -1);
  const lastLine = lines.length > 0 ? lines[lines.length - 1] : '';
  const isExternalDonate = /^https?:\/\//i.test(donateHref);

  return (
    <section id={preview ? undefined : 'home'} className="relative bg-background">
      <div
        className={`relative w-full overflow-hidden bg-[#1B100F] ${
          preview
            ? 'min-h-[300px] sm:min-h-[340px]'
            : 'min-h-[540px] lg:min-h-[600px]'
        }`}
      >
        {/* Seamless warm architectural continuation on the left behind the text scrim */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden overflow-hidden md:block">
          <OptimizedImage
            src={settings.hero_image_url || '/images/hero.png'}
            alt=""
            loading="eager"
            fetchPriority="low"
            decoding="async"
            sizes="400px"
            className="h-full w-full -scale-x-100 scale-110 object-cover object-left opacity-70 blur-xl"
          />
        </div>

        {/* Main crisp hero photograph framed right-center so the subject stays clear of left text */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden md:left-auto md:w-[80%] lg:w-[78%] md:[mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.88)_14%,black_26%)]"
        >
          <OptimizedImage
            src={settings.hero_image_url || '/images/hero.png'}
            alt="A young woman standing in a sunlit Islamabad courtyard, looking toward the light"
            loading="eager"
            fetchPriority="high"
            decoding="async"
            sizes="100vw"
            className="h-full w-full object-cover object-[50%_20%] md:object-[75%_22%]"
          />
        </div>

        {/* Left-only gradient scrim behind the text area (and mobile bottom scrim) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1A0E0D]/88 via-[#1A0E0D]/48 via-45% to-transparent md:bg-gradient-to-r md:from-[#1A0E0D]/82 md:via-[#1A0E0D]/38 md:via-38% md:to-transparent"
        />

        <div
          className={`relative z-10 mx-auto flex w-full max-w-[1440px] px-5 sm:px-8 lg:px-12 ${
            preview
              ? 'min-h-[300px] items-end py-8 sm:min-h-[340px] sm:items-center'
              : 'min-h-[540px] items-end pb-10 pt-36 md:items-center md:py-12 lg:min-h-[600px] lg:py-14'
          }`}
        >
          <div className="max-w-[440px] lg:max-w-[480px]">
            <h1
              className={`font-heading font-extrabold leading-[1.06] tracking-[-0.035em] text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.35)] ${
                preview
                  ? 'text-[1.7rem] sm:text-[2.15rem]'
                  : 'text-[2.05rem] sm:text-[2.75rem] lg:text-[3.15rem]'
              }`}
            >
              {leadingLines.map((line, i) => (
                <span key={`${line}-${i}`} className="block">
                  {line}
                </span>
              ))}
              {lastLine && (
                <span className="relative mt-1 inline-block text-[hsl(var(--gold-bright))]">
                  {lastLine}
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1.5 left-0 h-[3px] w-[calc(100%+0.4rem)] rounded-full bg-gradient-to-r from-gold via-gold to-gold/30"
                  />
                </span>
              )}
            </h1>

            <p
              className={`mt-4 max-w-[430px] leading-[1.68] text-white/90 drop-shadow-[0_1px_10px_rgba(0,0,0,0.3)] ${
                preview ? 'text-[13.5px]' : 'text-[15px] sm:text-[16px]'
              }`}
            >
              {settings.hero_subheadline}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {isExternalDonate ? (
                <a
                  href={donateHref}
                  className="group inline-flex items-center gap-2 rounded-full border border-white/15 bg-maroon px-6 py-3.5 text-sm font-semibold text-white shadow-[0_18px_36px_-14px_rgba(0,0,0,0.65)] transition duration-300 hover:-translate-y-0.5 hover:bg-maroon-deep"
                >
                  <HandHeart className="h-4 w-4" />
                  {settings.hero_cta_primary || 'Donate Now'}
                </a>
              ) : (
                <Link
                  to={donateHref}
                  className="group inline-flex items-center gap-2 rounded-full border border-white/15 bg-maroon px-6 py-3.5 text-sm font-semibold text-white shadow-[0_18px_36px_-14px_rgba(0,0,0,0.65)] transition duration-300 hover:-translate-y-0.5 hover:bg-maroon-deep"
                >
                  <HandHeart className="h-4 w-4" />
                  {settings.hero_cta_primary || 'Donate Now'}
                </Link>
              )}
              <a
                href="#work"
                className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/12 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition duration-300 hover:-translate-y-0.5 hover:border-white/70 hover:bg-white/22"
              >
                {settings.hero_cta_secondary || 'See Our Work'}
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </div>

      {preview ? (
        <div className="border-t border-gold/25 bg-bone px-4 py-3.5 sm:px-6">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-ink/8 bg-ink/8 sm:grid-cols-4">
            {HERO_STATS.map((stat) => (
              <div key={stat.label} className="bg-background px-3.5 py-3">
                <p className="font-heading text-lg font-extrabold tracking-tight text-maroon tabular-nums">
                  {settings[stat.key] || stat.value}
                </p>
                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-ink/60">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="relative mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:py-10">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-ink/5 bg-ink/5 sm:grid-cols-4">
            {HERO_STATS.map((stat) => (
              <div key={stat.label} className="bg-background px-5 py-6">
                <p className="font-heading text-2xl font-extrabold tracking-tight text-maroon tabular-nums sm:text-3xl">
                  {settings[stat.key] || stat.value}
                </p>
                <p className="mt-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-ink/60">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
