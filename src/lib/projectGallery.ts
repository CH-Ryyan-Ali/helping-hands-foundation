export const MAX_PROJECT_GALLERY_IMAGES = 12;

export function sanitizeProjectImageUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const cleaned = url.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';
  // Allow root-relative paths ONLY (explicitly reject protocol-relative "//evil.com")
  if (/^\/(?!\/)/.test(cleaned)) {
    return cleaned.slice(0, 600);
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().slice(0, 600);
    }
  } catch {
    return '';
  }
  return '';
}

function parseRawGalleryInput(galleryImages: unknown): unknown[] | null {
  if (Array.isArray(galleryImages)) return galleryImages;
  if (typeof galleryImages === 'string') {
    const trimmed = galleryImages.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function dedupeSanitizedUrls(rawList: unknown[], maxItems: number): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const entry of rawList) {
    const clean = sanitizeProjectImageUrl(entry);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
    if (result.length >= maxItems) break;
  }
  return result;
}

/**
 * Normalizes a project's primary cover image and gallery list while keeping
 * single-image legacy records 100% backward compatible.
 *
 * Rules:
 * - gallery_images[0] is always synchronized with image_url when non-empty.
 * - If gallery_images is missing/empty and image_url is set, returns [image_url].
 * - If image_url matches an item inside gallery_images, that item is promoted to index 0.
 * - If gallery_images is non-empty and image_url is not in it:
 *   - For reads (promoteUnknownCover = true), prepends image_url so legacy covers are never lost.
 *   - For explicit writes (promoteUnknownCover = false), image_url syncs to gallery_images[0].
 */
export function normalizeProjectGallery(
  imageUrl: unknown,
  galleryImages: unknown,
  options?: {
    maxItems?: number;
    promoteUnknownCover?: boolean;
  },
): { image_url: string; gallery_images: string[] } {
  const maxItems = options?.maxItems ?? MAX_PROJECT_GALLERY_IMAGES;
  const promoteUnknownCover = options?.promoteUnknownCover ?? true;
  const cover = sanitizeProjectImageUrl(imageUrl);
  const rawArr = parseRawGalleryInput(galleryImages);
  const cleanedGallery = rawArr ? dedupeSanitizedUrls(rawArr, maxItems) : [];

  if (cleanedGallery.length === 0) {
    return cover
      ? { image_url: cover, gallery_images: [cover] }
      : { image_url: '', gallery_images: [] };
  }

  if (!cover) {
    return {
      image_url: cleanedGallery[0],
      gallery_images: cleanedGallery,
    };
  }

  const coverIdx = cleanedGallery.indexOf(cover);
  if (coverIdx === 0) {
    return { image_url: cover, gallery_images: cleanedGallery };
  }
  if (coverIdx > 0) {
    const reordered = [
      cover,
      ...cleanedGallery.slice(0, coverIdx),
      ...cleanedGallery.slice(coverIdx + 1),
    ];
    return { image_url: cover, gallery_images: reordered };
  }

  if (promoteUnknownCover) {
    const merged = [cover, ...cleanedGallery].slice(0, maxItems);
    return { image_url: cover, gallery_images: merged };
  }

  return {
    image_url: cleanedGallery[0],
    gallery_images: cleanedGallery,
  };
}

/**
 * Returns the ordered, sanitized gallery images for display on the frontend.
 * Falls back safely to [project.image_url] for single-image/legacy projects.
 */
export function getProjectGalleryImages(project: {
  image_url?: string | null;
  gallery_images?: string[] | null;
}): string[] {
  return normalizeProjectGallery(project.image_url, project.gallery_images, {
    promoteUnknownCover: true,
  }).gallery_images;
}
