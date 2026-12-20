import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

interface LocationState {
  pathname: string;
  search: string;
  hash: string;
}

interface RouterContextValue {
  location: LocationState;
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

function readWindowLocation(): LocationState {
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
    hash: window.location.hash || '',
  };
}

function scrollToHashTarget(hash: string) {
  const targetId = hash.replace(/^#/, '');
  if (!targetId) return;
  let attempts = 0;
  const tryScroll = () => {
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    attempts += 1;
    if (attempts < 15) {
      window.setTimeout(tryScroll, 50);
    }
  };
  window.setTimeout(tryScroll, 40);
}

export function sanitizeClientUrl(
  raw: string | undefined | null,
  options?: { fallback?: string; allowMailtoTel?: boolean; allowHash?: boolean },
): string {
  const fallback = options?.fallback ?? '/';
  if (typeof raw !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return fallback;
  // Allow root-relative paths ONLY (explicitly reject protocol-relative "//evil.com")
  if (/^\/(?!\/)/.test(cleaned)) {
    return cleaned;
  }
  if (options?.allowHash !== false && /^#[a-zA-Z0-9_-]+$/.test(cleaned)) {
    return cleaned;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (options?.allowMailtoTel && (parsed.protocol === 'mailto:' || parsed.protocol === 'tel:')) {
      return cleaned;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useState<LocationState>(() => readWindowLocation());

  useEffect(() => {
    const onPop = () => {
      const next = readWindowLocation();
      setLocation(next);
      if (next.hash) {
        scrollToHashTarget(next.hash);
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    const safeTo = sanitizeClientUrl(to, { fallback: '/', allowMailtoTel: true });
    if (/^https?:\/\//i.test(safeTo) || safeTo.startsWith('mailto:') || safeTo.startsWith('tel:')) {
      window.location.href = safeTo;
      return;
    }
    const url = new URL(safeTo, window.location.origin);
    if (url.origin !== window.location.origin) {
      return;
    }
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    if (options?.replace) {
      window.history.replaceState({}, '', nextUrl);
    } else {
      window.history.pushState({}, '', nextUrl);
    }
    setLocation({
      pathname: url.pathname,
      search: url.search,
      hash: url.hash,
    });
    if (url.hash) {
      scrollToHashTarget(url.hash);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  return (
    <RouterContext.Provider value={{ location, navigate }}>
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter must be used inside RouterProvider');
  return ctx;
}

export interface LinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  replace?: boolean;
}

export function Link({ to, replace, onClick, children, ...rest }: LinkProps) {
  const { navigate } = useRouter();
  const safeTo = sanitizeClientUrl(to, { fallback: '/', allowMailtoTel: true });
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.altKey ||
      e.ctrlKey ||
      e.shiftKey ||
      rest.target === '_blank'
    ) {
      return;
    }
    if (/^https?:\/\//i.test(safeTo) || safeTo.startsWith('mailto:') || safeTo.startsWith('tel:')) {
      return;
    }
    e.preventDefault();
    navigate(safeTo, { replace });
  };
  return (
    <a href={safeTo} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
