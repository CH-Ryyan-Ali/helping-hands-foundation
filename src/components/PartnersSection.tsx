import { ArrowUpRight } from 'lucide-react';
import { OptimizedImage } from './OptimizedImage';
import { SectionHeading } from './SectionHeading';
import { Link } from '../lib/router';
import type { PartnerItem } from '../types';

function getInitials(name = ''): string {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function PartnersSection({
  heading,
  description,
  partners = [],
  donateHref = '/donate',
}: {
  heading: string;
  description: string;
  partners: PartnerItem[];
  donateHref?: string;
}) {
  const isExternalDonate = /^https?:\/\//i.test(donateHref);

  return (
    <section id="sponsors" className="bg-bone py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <SectionHeading
          eyebrow="Sponsors & partners"
          title={heading}
          description={description}
          align="center"
          className="max-w-2xl"
        />

        {partners.length === 0 ? (
          <p className="mt-10 rounded-2xl border border-dashed border-ink/15 bg-white px-6 py-12 text-center text-sm text-ink/45">
            Partners and sponsors will appear here once they are added in the Admin Panel.
          </p>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {partners.map((partner) => {
              const inner = partner.logo_url ? (
                <OptimizedImage
                  src={partner.logo_url}
                  alt={`${partner.name} logo`}
                  loading="lazy"
                  decoding="async"
                  sizes="180px"
                  className="h-12 w-full object-contain"
                />
              ) : (
                <span className="flex flex-col items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-full border border-gold/30 bg-white font-heading text-[11px] font-extrabold tracking-tight text-maroon">
                    {getInitials(partner.name)}
                  </span>
                  <span className="font-heading text-[11.5px] font-bold leading-tight tracking-tight text-ink/70 sm:text-[12.5px]">
                    {partner.name}
                  </span>
                </span>
              );

              const cardClass =
                'grid h-24 place-items-center rounded-2xl border border-ink/10 bg-white px-3 text-center transition duration-300 hover:-translate-y-1 hover:border-gold/60 hover:shadow-[0_24px_50px_-34px_rgba(201,158,56,0.6)]';

              const safeWebsite =
                partner.website_url && /^https?:\/\//i.test(partner.website_url)
                  ? partner.website_url
                  : null;

              return safeWebsite ? (
                <a
                  key={partner.id}
                  href={safeWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cardClass}
                >
                  {inner}
                </a>
              ) : (
                <div key={partner.id} className={cardClass}>
                  {inner}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-gold/30 bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <p className="font-heading text-[15px] font-bold text-ink">
              Partner with Helping Hands Foundation
            </p>
            <p className="mt-1 text-[13px] text-ink/55">
              Programme sponsorship, in-kind support and employee volunteering.
            </p>
          </div>
          {isExternalDonate ? (
            <a
              href={donateHref}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-maroon-deep"
            >
              Support a programme
              <ArrowUpRight className="h-4 w-4" />
            </a>
          ) : (
            <Link
              to={donateHref}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-maroon px-5 py-2.5 text-[13px] font-semibold text-white transition hover:bg-maroon-deep"
            >
              Support a programme
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
