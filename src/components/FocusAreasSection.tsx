import {
  ArrowUpRight,
  BookOpen,
  GraduationCap,
  HandHeart,
  Handshake,
  Heart,
  TrendingUp,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { OptimizedImage } from './OptimizedImage';
import { SectionHeading } from './SectionHeading';
import type { FocusArea } from '../types';

const ICON_MAP: Record<string, LucideIcon> = {
  graduation: GraduationCap,
  women: UserRound,
  hands: HandHeart,
  heart: Heart,
  users: Users,
  trending: TrendingUp,
  book: BookOpen,
  handshake: Handshake,
};

export function FocusAreasSection({
  heading,
  description,
  areas = [],
}: {
  heading: string;
  description: string;
  areas: FocusArea[];
}) {
  return (
    <section id="work" className="py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <SectionHeading
          eyebrow="See our work"
          title={heading}
          description={description}
          align="center"
          className="max-w-2xl"
        />

        {areas.length === 0 ? (
          <p className="mt-10 rounded-2xl border border-dashed border-ink/15 bg-bone/60 px-6 py-12 text-center text-sm text-ink/45">
            Our focus areas will appear here once they are added in the Admin Panel.
          </p>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-3 sm:mt-12 sm:gap-5 lg:grid-cols-4">
            {areas.map((area, index) => {
              const Icon = ICON_MAP[area.icon] ?? Heart;
              return (
                <article
                  key={area.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-ink/10 bg-bone/60 shadow-[0_18px_40px_-34px_rgba(43,29,27,0.55)] transition duration-300 hover:-translate-y-1.5 hover:border-maroon/30 hover:bg-bone hover:shadow-[0_28px_56px_-34px_hsl(var(--maroon)/0.45)]"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-bone">
                    {area.image_url ? (
                      <OptimizedImage
                        src={area.image_url}
                        alt={`${area.title} — Helping Hands Foundation focus area`}
                        loading="lazy"
                        decoding="async"
                        sizes="(max-width: 640px) 46vw, 270px"
                        className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-maroon-soft text-maroon/40">
                        <Icon className="h-8 w-8" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-ink/35 via-transparent to-transparent" />
                    {area.status && area.status !== 'Ongoing' && (
                      <span className="absolute right-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.1em] text-maroon">
                        {area.status}
                      </span>
                    )}
                  </div>

                  <div className="relative flex flex-1 flex-col items-center px-3 pb-5 pt-8 text-center sm:px-5">
                    <span className="absolute -top-6 grid h-12 w-12 place-items-center rounded-full border border-gold/40 bg-white text-maroon shadow-[0_10px_24px_-16px_rgba(43,29,27,0.6)] transition duration-300 group-hover:bg-maroon group-hover:text-gold">
                      <Icon className="h-5 w-5" strokeWidth={1.7} />
                    </span>
                    <h3 className="font-heading text-[13px] font-bold leading-snug tracking-tight text-ink sm:text-[15px]">
                      {index + 1}. {area.title}
                    </h3>
                    <p className="mt-2 text-[11px] leading-relaxed text-ink/60 sm:text-[13px]">
                      {area.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-10 flex justify-center">
          <a
            href="#projects"
            className="inline-flex items-center gap-1.5 rounded-full border border-ink/12 bg-bone px-5 py-2.5 text-[13px] font-semibold text-ink/70 transition hover:-translate-y-0.5 hover:border-maroon/40 hover:text-maroon"
          >
            See the projects & initiatives
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>
      </div>
    </section>
  );
}
