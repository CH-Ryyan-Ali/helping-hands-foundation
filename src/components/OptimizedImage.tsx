import React from 'react';
import { STATIC_IMAGE_VARIANTS } from '../data/imageVariants';
import { useOptionalMediaVariants } from '../context/AppContext';
import { resolveMediaUrl } from '../lib/api';

export interface OptimizedImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string;
  alt: string;
  sizes?: string;
}

function buildSrcSet(entries: Record<number, string>): string {
  return Object.entries(entries)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([width, url]) => `${url} ${width}w`)
    .join(', ');
}

function stripQueryAndOrigin(rawSrc: string): string {
  const trimmed = rawSrc.trim();
  const [withoutQuery] = trimmed.split('?');
  return withoutQuery;
}

export function OptimizedImage({
  src,
  alt,
  sizes = '100vw',
  width,
  height,
  loading = 'lazy',
  decoding = 'async',
  fetchPriority,
  referrerPolicy = 'no-referrer',
  className,
  ...rest
}: OptimizedImageProps) {
  const mediaVariants = useOptionalMediaVariants();
  const raw = (src || '').trim();
  const resolved = resolveMediaUrl(raw);
  const pathKey = stripQueryAndOrigin(raw);

  // Never rewrite private volunteer endpoints, external URLs, data URIs, or SVGs
  const isPrivateOrExternal =
    !raw ||
    /^https?:\/\//i.test(raw) ||
    raw.startsWith('data:') ||
    raw.startsWith('blob:') ||
    pathKey.startsWith('/api/media/') ||
    pathKey.toLowerCase().endsWith('.svg');

  if (!isPrivateOrExternal) {
    const staticEntry = STATIC_IMAGE_VARIANTS[pathKey];
    if (staticEntry) {
      const avifSrcSet = staticEntry.avif ? buildSrcSet(staticEntry.avif) : '';
      const webpSrcSet = buildSrcSet(staticEntry.webp);
      const fallbackSrc = `${pathKey}?v=${staticEntry.version}`;

      return (
        <picture className="contents">
          {avifSrcSet && <source type="image/avif" srcSet={avifSrcSet} sizes={sizes} />}
          {webpSrcSet && <source type="image/webp" srcSet={webpSrcSet} sizes={sizes} />}
          <img
            src={fallbackSrc}
            alt={alt}
            width={width ?? staticEntry.width}
            height={height ?? staticEntry.height}
            loading={loading}
            decoding={decoding}
            fetchPriority={fetchPriority}
            referrerPolicy={referrerPolicy}
            className={className}
            {...rest}
          />
        </picture>
      );
    }

    const uploadedEntry = pathKey.startsWith('/uploads/') ? mediaVariants?.[pathKey] : undefined;
    if (uploadedEntry) {
      const webpParts: string[] = [];
      if (uploadedEntry.sm) {
        webpParts.push(`${resolveMediaUrl(uploadedEntry.sm)} 400w`);
      }
      if (uploadedEntry.md) {
        webpParts.push(`${resolveMediaUrl(uploadedEntry.md)} 800w`);
      }
      if (pathKey.toLowerCase().endsWith('.webp') && uploadedEntry.width) {
        if (
          uploadedEntry.width > 800 ||
          (!uploadedEntry.md && uploadedEntry.width > 400) ||
          webpParts.length === 0
        ) {
          webpParts.push(`${resolved} ${uploadedEntry.width}w`);
        }
      }

      if (webpParts.length > 0) {
        return (
          <picture className="contents">
            <source type="image/webp" srcSet={webpParts.join(', ')} sizes={sizes} />
            <img
              src={resolved}
              alt={alt}
              width={width ?? uploadedEntry.width}
              height={height ?? uploadedEntry.height}
              loading={loading}
              decoding={decoding}
              fetchPriority={fetchPriority}
              referrerPolicy={referrerPolicy}
              className={className}
              {...rest}
            />
          </picture>
        );
      }

      return (
        <img
          src={resolved}
          alt={alt}
          width={width ?? uploadedEntry.width}
          height={height ?? uploadedEntry.height}
          loading={loading}
          decoding={decoding}
          fetchPriority={fetchPriority}
          referrerPolicy={referrerPolicy}
          className={className}
          {...rest}
        />
      );
    }
  }

  return (
    <img
      src={resolved}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      referrerPolicy={referrerPolicy}
      className={className}
      {...rest}
    />
  );
}
