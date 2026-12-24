import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react';
import { OptimizedImage } from './OptimizedImage';
import { SectionHeading } from './SectionHeading';
import { getProjectGalleryImages } from '../lib/projectGallery';
import type { ProjectItem } from '../types';

function ProjectCard({
  project,
  onOpen,
}: {
  project: ProjectItem;
  onOpen: () => void;
}) {
  const coverImage = getProjectGalleryImages(project)[0] || '';

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-ink/8 bg-white transition duration-300 hover:-translate-y-1 hover:border-maroon/25 hover:shadow-[0_30px_60px_-38px_rgba(122,28,36,0.5)]">
      <div className="relative aspect-[16/10] overflow-hidden bg-bone">
        {coverImage ? (
          <OptimizedImage
            src={coverImage}
            alt={`${project.title} — Helping Hands Foundation initiative`}
            loading="lazy"
            decoding="async"
            sizes="(max-width: 768px) 92vw, 540px"
            className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
          />
        ) : (
          <div className="grid h-full w-full place-items-center bg-maroon-soft text-maroon/40 text-xs font-semibold">
            {project.title}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-ink/45 via-transparent to-transparent" />
        <div className="absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2 sm:inset-x-4 sm:top-4">
          <span className="max-w-[65%] truncate rounded-full bg-white/95 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-maroon">
            {project.category}
          </span>
          <span
            className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] ${
              project.status === 'Ongoing'
                ? 'bg-gold text-[#3b2a05]'
                : 'bg-white/95 text-ink/60'
            }`}
          >
            {project.status}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-6">
        <h3 className="font-heading text-lg font-bold tracking-tight text-ink">
          {project.title}
        </h3>
        <p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed text-ink/60">
          {project.summary}
        </p>
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-dashed border-ink/10 pt-4">
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink/40">
            {project.location} · {project.period}
          </span>
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-maroon transition hover:gap-2"
          >
            View
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}

function ProjectDialog({
  project,
  onClose,
}: {
  project: ProjectItem | null;
  onClose: () => void;
}) {
  const images = useMemo(() => {
    if (!project) return [];
    return getProjectGalleryImages(project);
  }, [project]);

  const hasMultipleImages = images.length > 1;
  const [activeIndex, setActiveIndex] = useState(0);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const autoAdvanceStoppedRef = useRef(false);

  const clearAutoAdvanceTimer = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearInterval(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  const stopAutoAdvance = useCallback(() => {
    autoAdvanceStoppedRef.current = true;
    clearAutoAdvanceTimer();
  }, [clearAutoAdvanceTimer]);

  const goToSlide = useCallback(
    (nextIndex: number) => {
      if (images.length <= 1) return;
      stopAutoAdvance();
      const wrapped = ((nextIndex % images.length) + images.length) % images.length;
      setActiveIndex(wrapped);
    },
    [images.length, stopAutoAdvance],
  );

  const handlePrev = useCallback(() => {
    if (images.length <= 1) return;
    stopAutoAdvance();
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  }, [images.length, stopAutoAdvance]);

  const handleNext = useCallback(() => {
    if (images.length <= 1) return;
    stopAutoAdvance();
    setActiveIndex((prev) => (prev + 1) % images.length);
  }, [images.length, stopAutoAdvance]);

  // Reset gallery index and start continuous 3s looping slideshow when a multi-image modal opens
  useEffect(() => {
    clearAutoAdvanceTimer();
    if (!project) {
      setActiveIndex(0);
      autoAdvanceStoppedRef.current = false;
      return;
    }

    setActiveIndex(0);
    autoAdvanceStoppedRef.current = false;

    if (images.length <= 1) return;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    if (motionQuery?.matches) return;

    const onMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        stopAutoAdvance();
      }
    };
    motionQuery?.addEventListener?.('change', onMotionChange);

    autoAdvanceTimerRef.current = window.setInterval(() => {
      if (autoAdvanceStoppedRef.current) {
        clearAutoAdvanceTimer();
        return;
      }
      setActiveIndex((prev) => (prev + 1) % images.length);
    }, 3000);

    return () => {
      motionQuery?.removeEventListener?.('change', onMotionChange);
      clearAutoAdvanceTimer();
    };
  }, [project, images.length, clearAutoAdvanceTimer, stopAutoAdvance]);

  useEffect(() => {
    if (!project) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearAutoAdvanceTimer();
        onClose();
      } else if (hasMultipleImages && e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (hasMultipleImages && e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project, hasMultipleImages, onClose, handlePrev, handleNext, clearAutoAdvanceTimer]);

  if (!project) return null;
  const funded = typeof project.funded === 'number' ? project.funded : null;
  const safeIndex = images.length > 0 ? Math.min(activeIndex, images.length - 1) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-dialog-title"
      onClick={() => {
        clearAutoAdvanceTimer();
        onClose();
      }}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => {
            clearAutoAdvanceTimer();
            onClose();
          }}
          aria-label="Close project details"
          className="absolute right-4 top-4 z-20 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-ink shadow transition hover:bg-white hover:text-maroon"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative aspect-[16/9] w-full overflow-hidden bg-bone">
          {images.length > 0 && (
            <div className="relative h-full w-full" aria-live="polite">
              {images.map((src, idx) => {
                const isActive = idx === safeIndex;
                return (
                  <div
                    key={`${project.id}-slide-${idx}-${src}`}
                    aria-hidden={!isActive}
                    className={`absolute inset-0 transition-opacity duration-500 ease-out motion-reduce:transition-none ${
                      isActive ? 'z-0 opacity-100' : 'pointer-events-none z-0 opacity-0'
                    }`}
                  >
                    <OptimizedImage
                      src={src}
                      alt={
                        hasMultipleImages
                          ? `${project.title} — image ${idx + 1} of ${images.length}`
                          : project.title
                      }
                      loading={idx <= 1 ? 'eager' : 'lazy'}
                      decoding="async"
                      sizes="(max-width: 768px) 95vw, 768px"
                      className="h-full w-full object-cover"
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-ink/85 via-ink/20 to-transparent" />

          {hasMultipleImages && (
            <>
              <span
                className="pointer-events-none absolute left-4 top-4 z-20 rounded-full bg-black/55 px-3 py-1 text-[11px] font-semibold tracking-[0.08em] text-white tabular-nums backdrop-blur-sm"
                aria-label={`Image ${safeIndex + 1} of ${images.length}`}
              >
                {safeIndex + 1} / {images.length}
              </span>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous image"
                className="absolute left-3 top-1/2 z-20 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white shadow backdrop-blur-sm transition hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-4 sm:h-10 sm:w-10"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next image"
                className="absolute right-3 top-1/2 z-20 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white shadow backdrop-blur-sm transition hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-4 sm:h-10 sm:w-10"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}

          <div className="pointer-events-none absolute inset-x-5 bottom-5 z-10">
            <div className="flex flex-wrap items-center gap-2">
              {project.category && (
                <span className="rounded-full bg-white/95 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-maroon">
                  {project.category}
                </span>
              )}
              <span className="rounded-full bg-gold px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#3b2a05]">
                {project.status}
              </span>
            </div>
            <h3
              id="project-dialog-title"
              className="mt-3 font-heading text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
            >
              {project.title}
            </h3>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-white/70">
              <MapPin className="h-3.5 w-3.5 text-gold" />
              {[project.location, project.period].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>

        {hasMultipleImages && (
          <div
            className="flex items-center justify-center gap-2 border-b border-ink/8 bg-bone/60 px-4 py-2.5"
            role="tablist"
            aria-label="Project gallery images"
          >
            {images.map((src, idx) => {
              const isActive = idx === safeIndex;
              return (
                <button
                  key={`${project.id}-dot-${idx}-${src}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`Go to image ${idx + 1} of ${images.length}`}
                  onClick={() => goToSlide(idx)}
                  className={`h-2.5 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/50 ${
                    isActive
                      ? 'w-6 bg-maroon'
                      : 'w-2.5 bg-ink/20 hover:bg-ink/40'
                  }`}
                />
              );
            })}
          </div>
        )}

        <div className="p-6 sm:p-8">
          <p className="whitespace-pre-line text-[15px] leading-[1.8] text-ink/70">
            {project.description || project.summary}
          </p>

          {funded !== null && (
            <div className="mt-7">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-ink/45">
                <span>Funding secured</span>
                <span className="text-maroon tabular-nums">{funded}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink/8">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-gold to-[#e0b95c]"
                  style={{ width: `${funded}%` }}
                />
              </div>
            </div>
          )}

          <div className="mt-8 flex flex-col gap-3 border-t border-ink/8 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-ink/55">
              Want the full programme brief and budget breakdown?
            </p>
            <a
              href="#contact"
              onClick={() => {
                clearAutoAdvanceTimer();
                onClose();
              }}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-maroon px-5 py-3 text-sm font-semibold text-white transition hover:bg-maroon-deep"
            >
              Support this initiative
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProjectsSection({
  heading,
  description,
  projects = [],
}: {
  heading: string;
  description: string;
  projects: ProjectItem[];
}) {
  const [selected, setSelected] = useState<ProjectItem | null>(null);

  return (
    <section id="projects" className="bg-bone py-20 sm:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <SectionHeading
          eyebrow="Projects & initiatives"
          title={heading}
          description={description}
          align="center"
          className="max-w-2xl"
        />

        {projects.length === 0 ? (
          <p className="mt-12 rounded-2xl border border-dashed border-ink/15 bg-white px-6 py-12 text-center text-sm text-ink/45">
            Projects added in the Admin Panel will appear here.
          </p>
        ) : (
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onOpen={() => setSelected(project)}
              />
            ))}
          </div>
        )}

        <div className="mt-10 flex justify-center">
          <a
            href="#contact"
            className="inline-flex items-center gap-2 rounded-full border border-ink/12 bg-white px-5 py-2.5 text-[13px] font-semibold text-ink/70 transition hover:-translate-y-0.5 hover:border-maroon/40 hover:text-maroon"
          >
            Sponsor a programme
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>
      </div>

      <ProjectDialog project={selected} onClose={() => setSelected(null)} />
    </section>
  );
}
