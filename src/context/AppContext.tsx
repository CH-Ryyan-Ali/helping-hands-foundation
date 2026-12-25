import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PUBLIC_SITE_FALLBACK } from '../data/publicSiteFallback';
import { apiFetch, setAccessToken, setOnSessionExpired } from '../lib/api';
import type { AuthUser, SiteData } from '../types';

function isValidSiteData(value: unknown): value is SiteData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<SiteData>;
  return (
    Boolean(candidate.settings && typeof candidate.settings === 'object') &&
    Array.isArray(candidate.focusAreas) &&
    Array.isArray(candidate.projects) &&
    Array.isArray(candidate.team) &&
    Array.isArray(candidate.partners)
  );
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  action?: ToastAction;
  durationMs?: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error';
  text: string;
  action?: ToastAction;
}

interface AppContextValue {
  siteData: SiteData | null;
  loadingSite: boolean;
  siteError: string;
  isUsingFallback: boolean;
  user: AuthUser | null;
  loadingAuth: boolean;
  refreshSite: (broadcast?: boolean, force?: boolean) => Promise<void>;
  refreshAuth: () => Promise<AuthUser | null>;
  setAuthUser: (user: AuthUser | null, token?: string | null) => void;
  logout: () => Promise<void>;
  toast: {
    success: (text: string, options?: ToastOptions) => string;
    error: (text: string, options?: ToastOptions) => string;
    dismiss: (id: string) => void;
  };
  cookieOpen: boolean;
  setCookieOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);
const SITE_SYNC_CHANNEL = 'hhf-cms-sync';
const SITE_SYNC_STORAGE_KEY = 'hhf:site-sync';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [siteData, setSiteData] = useState<SiteData | null>(null);
  const [loadingSite, setLoadingSite] = useState(true);
  const [siteError, setSiteError] = useState('');
  const [isUsingFallback, setIsUsingFallback] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [cookieOpen, setCookieOpen] = useState(false);
  const initializedRef = useRef(false);
  const lastSiteFetchRef = useRef(0);
  const hasLiveSiteDataRef = useRef(false);
  const inFlightSiteRef = useRef<Promise<void> | null>(null);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (type: 'success' | 'error', text: string, options?: ToastOptions): string => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const duration = options?.durationMs ?? 3500;
      setToasts((prev) => [...prev, { id, type, text, action: options?.action }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
      toastTimersRef.current.set(id, timer);
      return id;
    },
    [],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const notifyOtherTabs = useCallback(() => {
    const stamp = String(Date.now());
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(SITE_SYNC_CHANNEL);
        ch.postMessage({ type: 'site-updated', ts: stamp });
        ch.close();
      }
    } catch {
      // ignore BroadcastChannel errors
    }
    try {
      localStorage.setItem(SITE_SYNC_STORAGE_KEY, stamp);
    } catch {
      // ignore storage quota/privacy errors
    }
  }, []);

  const refreshSite = useCallback(
    async (broadcast = false, force = false) => {
      const bypassCache = broadcast || force;
      if (!bypassCache && inFlightSiteRef.current) {
        return inFlightSiteRef.current;
      }
      setSiteError('');
      let req: Promise<void> | null = null;
      req = (async () => {
        try {
          const data = await apiFetch<SiteData>(
            '/api/site',
            bypassCache ? { cache: 'no-store' } : undefined,
          );
          if (!isValidSiteData(data)) {
            throw new Error('Received invalid website content from the server.');
          }
          lastSiteFetchRef.current = Date.now();
          hasLiveSiteDataRef.current = true;
          setSiteData(data);
          setIsUsingFallback(false);
          setSiteError('');
          if (broadcast) {
            notifyOtherTabs();
          }
        } catch (err) {
          setSiteError(
            err instanceof Error ? err.message : 'Could not load website content. Please try again.',
          );
          if (!hasLiveSiteDataRef.current) {
            setSiteData(PUBLIC_SITE_FALLBACK);
            setIsUsingFallback(true);
          }
        } finally {
          setLoadingSite(false);
          if (inFlightSiteRef.current === req) {
            inFlightSiteRef.current = null;
          }
        }
      })();
      if (!bypassCache) {
        inFlightSiteRef.current = req;
      }
      return req;
    },
    [notifyOtherTabs],
  );

  const refreshAuth = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: AuthUser | null }>('/api/auth/me');
      setUser(res.user);
      return res.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoadingAuth(false);
    }
  }, []);

  useEffect(() => {
    setOnSessionExpired(() => {
      setUser((prev) => {
        if (prev) {
          pushToast('error', 'Your session expired. Please sign in again.');
        }
        return null;
      });
    });
    return () => setOnSessionExpired(null);
  }, [pushToast]);

  // Automatic client-side timer check for session expiration
  useEffect(() => {
    if (!user?.expiresAt) return;
    const msLeft = user.expiresAt - Date.now();
    if (msLeft <= 0) {
      setAccessToken(null);
      setUser(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setAccessToken(null);
      setUser(null);
      pushToast('error', 'Your session has expired. Please sign in again.');
    }, Math.min(msLeft, 2147483647));
    return () => window.clearTimeout(timer);
  }, [user, pushToast]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    refreshSite(false);
    refreshAuth();
  }, [refreshSite, refreshAuth]);

  // Keep public site and open tabs synchronized after Admin Panel edits
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(SITE_SYNC_CHANNEL);
        channel.onmessage = (evt) => {
          if (evt.data?.type === 'site-updated') {
            void refreshSite(false, true);
          }
        };
      }
    } catch {
      channel = null;
    }

    const onStorage = (evt: StorageEvent) => {
      if (evt.key === SITE_SYNC_STORAGE_KEY && evt.newValue) {
        void refreshSite(false, true);
      }
    };

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastSiteFetchRef.current > 60_000) {
        void refreshSite(false);
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      if (channel) channel.close();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [refreshSite]);

  const setAuthUser = useCallback((nextUser: AuthUser | null, token?: string | null) => {
    if (token !== undefined) {
      setAccessToken(token);
    }
    setUser(nextUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore logout error
    }
    setAccessToken(null);
    setUser(null);
  }, []);

  const toast = useMemo(
    () => ({
      success: (text: string, options?: ToastOptions) => pushToast('success', text, options),
      error: (text: string, options?: ToastOptions) => pushToast('error', text, options),
      dismiss: dismissToast,
    }),
    [pushToast, dismissToast],
  );

  const contextValue = useMemo<AppContextValue>(
    () => ({
      siteData,
      loadingSite,
      siteError,
      isUsingFallback,
      user,
      loadingAuth,
      refreshSite,
      refreshAuth,
      setAuthUser,
      logout,
      toast,
      cookieOpen,
      setCookieOpen,
    }),
    [
      siteData,
      loadingSite,
      siteError,
      isUsingFallback,
      user,
      loadingAuth,
      refreshSite,
      refreshAuth,
      setAuthUser,
      logout,
      toast,
      cookieOpen,
    ],
  );

  return (
    <AppContext.Provider value={contextValue}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[100] flex max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-[13px] font-semibold shadow-lg transition ${
                t.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-gold/40 bg-white text-ink'
              }`}
            >
              <span className="min-w-0 leading-snug">{t.text}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onClick();
                    dismissToast(t.id);
                  }}
                  className="shrink-0 rounded-full bg-maroon px-3 py-1 text-[11.5px] font-semibold text-white transition hover:bg-maroon-deep"
                >
                  {t.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function useOptionalMediaVariants() {
  return useContext(AppContext)?.siteData?.mediaVariants;
}
