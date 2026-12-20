export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'left',
  tone = 'light',
  className = '',
}: {
  eyebrow: string;
  title: string;
  description?: string;
  align?: 'left' | 'center';
  tone?: 'light' | 'dark';
  className?: string;
}) {
  const isCenter = align === 'center';
  return (
    <div className={`${isCenter ? 'mx-auto max-w-2xl text-center' : ''} ${className}`}>
      <div className={`flex items-center gap-3 ${isCenter ? 'justify-center' : ''}`}>
        <span className="h-px w-8 bg-gold" />
        <span
          className={`font-heading text-[11px] font-bold uppercase tracking-[0.22em] ${
            tone === 'dark' ? 'text-gold' : 'text-maroon'
          }`}
        >
          {eyebrow}
        </span>
      </div>
      <h2
        className={`mt-4 font-heading text-[1.9rem] font-extrabold leading-[1.12] tracking-[-0.025em] sm:text-[2.4rem] ${
          tone === 'dark' ? 'text-white' : 'text-ink'
        }`}
      >
        {title}
      </h2>
      {description && (
        <p
          className={`mt-4 text-[16px] leading-[1.75] ${
            tone === 'dark' ? 'text-white/65' : 'text-ink/60'
          }`}
        >
          {description}
        </p>
      )}
    </div>
  );
}
