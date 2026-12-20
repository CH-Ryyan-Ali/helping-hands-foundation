import React, { useEffect, useState } from 'react';
import { fetchAuthorizedMediaUrl, resolveMediaUrl } from '../lib/api';

interface VolunteerPhotoProps {
  src?: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fallback: React.ReactNode;
}

export function VolunteerPhoto({
  src,
  alt,
  className = 'h-full w-full object-cover',
  loading,
  fallback,
}: VolunteerPhotoProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string>(() => (src ? resolveMediaUrl(src) : ''));
  const [triedAuthorizedUrl, setTriedAuthorizedUrl] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setResolvedSrc(src ? resolveMediaUrl(src) : '');
    setTriedAuthorizedUrl(false);
    setFailed(false);
  }, [src]);

  if (!src || !resolvedSrc || failed) {
    return <>{fallback}</>;
  }

  const handleError = async () => {
    if (!triedAuthorizedUrl && src.startsWith('/api/media/')) {
      setTriedAuthorizedUrl(true);
      const signedUrl = await fetchAuthorizedMediaUrl(src);
      if (signedUrl && signedUrl !== resolvedSrc) {
        setResolvedSrc(signedUrl);
        return;
      }
    }
    setFailed(true);
  };

  return (
    <img
      key={resolvedSrc}
      src={resolvedSrc}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={handleError}
      className={className}
    />
  );
}
