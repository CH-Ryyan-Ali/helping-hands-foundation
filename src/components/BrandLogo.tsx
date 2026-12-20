import { BrandMark } from './BrandMark';

export function BrandLogo({
  logoUrl,
  imageClassName = 'h-11 w-16',
  loading = 'eager',
  fetchPriority,
  sizes = '96px',
}: {
  logoUrl?: string;
  imageClassName?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  sizes?: string;
}) {
  if (logoUrl) {
    return (
      <BrandMark
        src={logoUrl}
        loading={loading}
        fetchPriority={fetchPriority}
        sizes={sizes}
        className={imageClassName}
        alt="Helping Hands Foundation"
      />
    );
  }
  return (
    <>
      <BrandMark className="h-9 w-9 shrink-0" />
      <span className="leading-none">
        <span className="block font-heading text-[10px] font-bold tracking-[0.2em] text-maroon sm:text-[11px]">
          HELPING HANDS
        </span>
        <span className="mt-1 block font-heading text-[9px] font-semibold tracking-[0.32em] text-gold sm:text-[10px]">
          FOUNDATION
        </span>
      </span>
    </>
  );
}
