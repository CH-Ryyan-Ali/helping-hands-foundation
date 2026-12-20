import { useEffect, useState } from 'react';
import { HandHeart, Menu, UserPlus, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { NAV_LINKS } from '../data/siteConstants';
import { Link } from '../lib/router';

export function Navbar({
  donateHref = '/donate',
  logoUrl,
}: {
  donateHref?: string;
  logoUrl?: string;
}) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const isExternalDonate = /^https?:\/\//i.test(donateHref);

  return (
    <header
      className={`sticky top-0 z-50 w-full border-b border-ink/8 bg-white/95 backdrop-blur-xl transition-shadow duration-300 ${
        scrolled ? 'shadow-[0_12px_34px_-24px_rgba(31,41,55,0.45)]' : ''
      }`}
    >
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3 px-5 py-2.5 sm:px-8 sm:py-3 lg:px-12">
        <a href="#home" className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
          <BrandLogo
            logoUrl={logoUrl}
            imageClassName="h-10 w-14 sm:h-11 sm:w-16"
            loading="eager"
            fetchPriority="high"
            sizes="64px"
          />
        </a>

        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Primary navigation">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="group relative whitespace-nowrap shrink-0 rounded-full px-2.5 py-2 text-[13px] font-medium text-ink/65 transition hover:text-maroon"
            >
              {item.label}
              <span className="absolute inset-x-2.5 bottom-0.5 h-px origin-left scale-x-0 bg-gold transition-transform duration-300 group-hover:scale-x-100" />
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            to="/join"
            className="hidden whitespace-nowrap shrink-0 rounded-full border border-maroon/20 px-4 py-2 text-[13px] font-semibold text-maroon transition hover:-translate-y-0.5 hover:border-maroon/50 hover:bg-maroon-soft md:inline-flex"
          >
            Join as a Volunteer
          </Link>
          {isExternalDonate ? (
            <a
              href={donateHref}
              className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-full bg-maroon px-3.5 py-2 text-[12px] font-semibold text-white shadow-[0_14px_28px_-16px_hsl(var(--maroon)/0.95)] transition hover:-translate-y-0.5 hover:bg-maroon-deep sm:px-4 sm:py-2.5 sm:text-[13px]"
            >
              <HandHeart className="h-3.5 w-3.5" />
              Donate Now
            </a>
          ) : (
            <Link
              to={donateHref}
              className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-full bg-maroon px-3.5 py-2 text-[12px] font-semibold text-white shadow-[0_14px_28px_-16px_hsl(var(--maroon)/0.95)] transition hover:-translate-y-0.5 hover:bg-maroon-deep sm:px-4 sm:py-2.5 sm:text-[13px]"
            >
              <HandHeart className="h-3.5 w-3.5" />
              Donate Now
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-ink/10 text-ink transition hover:border-maroon/30 hover:text-maroon lg:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-ink/8 bg-white/98 px-5 py-3 shadow-xl backdrop-blur-xl sm:px-8 lg:hidden">
          <div className="grid grid-cols-2 gap-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-xl px-4 py-3 text-sm font-medium text-ink/75 transition hover:bg-bone hover:text-maroon"
              >
                {item.label}
              </a>
            ))}
          </div>
          <div className="mt-2 grid gap-2 border-t border-ink/5 pt-3">
            <Link
              to="/join"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-maroon/25 px-4 py-2.5 text-sm font-semibold text-maroon"
            >
              <UserPlus className="h-4 w-4" />
              Join as a Volunteer
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
