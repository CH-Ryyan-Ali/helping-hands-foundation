import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { OptimizedImage } from './OptimizedImage';
import { SectionHeading } from './SectionHeading';
import type { TeamMember } from '../types';

export function TeamCarouselSection({
  members = [],
  heading,
  description,
}: {
  members: TeamMember[];
  heading: string;
  description: string;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const swipeStartX = useRef<number | null>(null);
  const count = members.length;

  const safeIndex = count > 0 ? Math.min(activeIndex, count - 1) : 0;
  const activeMember = count > 0 ? members[safeIndex] : null;

  const getOffset = (idx: number) => {
    let diff = idx - safeIndex;
    if (diff > count / 2) diff -= count;
    if (diff < -count / 2) diff += count;
    return diff;
  };

  const step = (delta: number) => {
    if (!count) return;
    setActiveIndex((prev) => (prev + delta + count) % count);
  };

  return (
    <section id="team" className="overflow-x-clip py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col items-center text-center">
          <SectionHeading
            eyebrow="Meet our team"
            title={heading}
            description={description}
            align="center"
            className="max-w-2xl"
          />
        </div>

        <div className="mt-10">
          {count === 0 ? (
            <p className="rounded-2xl border border-dashed border-ink/15 bg-bone px-6 py-12 text-center text-sm text-ink/45">
              Team profiles will appear here once they are added in the Admin Panel.
            </p>
          ) : (
            <div
              role="region"
              aria-roledescription="carousel"
              aria-label="Team members"
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  step(-1);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  step(1);
                }
              }}
            >
              <div
                className="relative mx-auto h-[420px] max-w-3xl touch-pan-y overflow-hidden sm:h-[460px] sm:overflow-visible"
                style={{ perspective: '1500px' }}
                onPointerDown={(e) => {
                  swipeStartX.current = e.clientX;
                }}
                onPointerUp={(e) => {
                  if (swipeStartX.current === null) return;
                  const dx = e.clientX - swipeStartX.current;
                  swipeStartX.current = null;
                  if (Math.abs(dx) > 40) {
                    step(dx < 0 ? 1 : -1);
                  }
                }}
                onPointerCancel={() => {
                  swipeStartX.current = null;
                }}
              >
                {members.map((member, idx) => {
                  const offset = getOffset(idx);
                  const hidden = Math.abs(offset) > 2;
                  return (
                    <div
                      key={member.id || member.name}
                      role="button"
                      tabIndex={hidden ? -1 : 0}
                      aria-label={`Select ${member.name}, ${member.role}`}
                      aria-pressed={offset === 0}
                      onClick={() => setActiveIndex(idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveIndex(idx);
                        }
                      }}
                      className="absolute left-1/2 top-0 h-full w-[230px] cursor-pointer rounded-2xl transition-all duration-500 ease-out focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-maroon/30 sm:w-[270px]"
                      style={{
                        transform: `translateX(calc(-50% + ${offset * 88}%)) translateZ(${
                          -Math.abs(offset) * 170
                        }px) rotateY(${offset * -26}deg) scale(${1 - Math.abs(offset) * 0.07})`,
                        opacity: hidden ? 0 : offset === 0 ? 1 : 0.55,
                        zIndex: 20 - Math.abs(offset),
                        pointerEvents: hidden ? 'none' : 'auto',
                      }}
                    >
                      <div
                        className={`h-full overflow-hidden rounded-2xl border bg-white shadow-[0_30px_60px_-40px_rgba(31,41,55,0.6)] ${
                          offset === 0 ? 'border-maroon/30' : 'border-ink/8'
                        }`}
                      >
                        <div className="relative h-[74%] overflow-hidden bg-bone">
                          {member.photo_url ? (
                            <OptimizedImage
                              src={member.photo_url}
                              alt={`${member.name}, ${member.role} at Helping Hands Foundation`}
                              loading="lazy"
                              decoding="async"
                              sizes="(max-width: 640px) 230px, 270px"
                              className={`h-full w-full object-cover ${
                                member.category === 'Leadership' ? 'object-top' : ''
                              }`}
                            />
                          ) : (
                            <div className="grid h-full w-full place-items-center bg-maroon-soft font-heading text-2xl font-extrabold text-maroon/40">
                              {member.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          {member.category === 'Leadership' && (
                            <span className="absolute left-3 top-3 rounded-full bg-gold px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-[#3b2a05]">
                              CEO
                            </span>
                          )}
                        </div>
                        <div className={`p-4 ${member.category === 'Leadership' ? 'text-center' : ''}`}>
                          <p className="truncate font-heading text-[15px] font-bold text-ink">
                            {member.name}
                          </p>
                          <p className="mt-0.5 truncate text-[12px] font-medium text-maroon">
                            {member.role}
                          </p>
                          <p className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-ink/35">
                            {member.location || member.category}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label="Previous team member"
                  className="grid h-10 w-10 place-items-center rounded-full border border-ink/12 bg-white text-ink/60 transition hover:-translate-y-0.5 hover:border-maroon/35 hover:text-maroon"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  {members.map((member, idx) => (
                    <button
                      key={member.id || member.name}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`Show ${member.name}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === safeIndex
                          ? 'w-6 bg-maroon'
                          : 'w-1.5 bg-ink/15 hover:bg-ink/30'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label="Next team member"
                  className="grid h-10 w-10 place-items-center rounded-full border border-ink/12 bg-white text-ink/60 transition hover:-translate-y-0.5 hover:border-maroon/35 hover:text-maroon"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {activeMember?.bio && (
                <p
                  aria-live="polite"
                  className="mx-auto mt-6 max-w-xl text-center text-[13.5px] leading-relaxed text-ink/55"
                >
                  {activeMember.bio}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
