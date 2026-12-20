import { OptimizedImage } from './OptimizedImage';

export function BrandMark({
  className = 'h-10 w-10',
  src,
  alt = 'Helping Hands Foundation logo',
  loading = 'eager',
  fetchPriority,
  sizes = '160px',
}: {
  className?: string;
  src?: string;
  alt?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  sizes?: string;
}) {
  const strokeColor = 'hsl(var(--maroon))';
  if (src) {
    return (
      <OptimizedImage
        src={src}
        alt={alt}
        loading={loading}
        fetchPriority={fetchPriority}
        decoding="async"
        sizes={sizes}
        className={`${className} object-contain`}
      />
    );
  }
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Helping Hands Foundation emblem"
      fill="none"
    >
      <path
        d="M38 15.5c3.1-4.7 7.6-5 9.7-0.9 2.3-4.1 6.9-3.4 8.4 1"
        stroke="hsl(var(--gold))"
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M32 54.5C32 54.5 10 41.5 10 25.7 10 17.2 16.8 10.6 24.4 10.6c3.1 0 5.9 1.6 7.6 4.1 1.7-2.5 4.5-4.1 7.6-4.1C47.2 10.6 54 17.2 54 25.7 54 41.5 32 54.5 32 54.5Z"
        stroke={strokeColor}
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="27.4" r="2.4" fill={strokeColor} />
      <path
        d="M20.4 38.6c0-2.7 1.6-4.5 3.6-4.5s3.6 1.8 3.6 4.5"
        stroke={strokeColor}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="32" cy="25.4" r="2.6" fill={strokeColor} />
      <path
        d="M27.9 38.2c0-2.9 1.8-4.8 4.1-4.8s4.1 1.9 4.1 4.8"
        stroke={strokeColor}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="40" cy="27.4" r="2.4" fill={strokeColor} />
      <path
        d="M36.4 38.6c0-2.7 1.6-4.5 3.6-4.5s3.6 1.8 3.6 4.5"
        stroke={strokeColor}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
