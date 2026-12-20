import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';

export interface CaptchaSubmission {
  captchaToken?: string;
  captchaChallengeToken?: string;
  captchaAnswer?: string;
}

interface CaptchaEndpointResponse {
  provider: 'turnstile' | 'recaptcha' | 'builtin';
  siteKey?: string;
  challengeToken?: string;
  imageDataUri?: string;
  expiresInSeconds?: number;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => string;
      remove?: (widgetId: string) => void;
    };
    grecaptcha?: {
      ready: (cb: () => void) => void;
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        },
      ) => number;
      reset?: (widgetId: number) => void;
    };
  }
}

const loadedScripts = new Map<string, Promise<void>>();

function loadExternalScript(src: string): Promise<void> {
  const existing = loadedScripts.get(src);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loadedScripts.delete(src);
      reject(new Error('Failed to load security verification script.'));
    };
    document.head.appendChild(script);
  });
  loadedScripts.set(src, promise);
  return promise;
}

export function useCountdown() {
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const start = useCallback((seconds: number) => {
    const next = Math.max(0, Math.ceil(seconds));
    setSecondsLeft(next);
  }, []);

  const clear = useCallback(() => {
    setSecondsLeft(0);
  }, []);

  return { secondsLeft, start, clear };
}

interface CaptchaChallengeProps {
  refreshKey: number;
  onChange: (submission: CaptchaSubmission) => void;
}

export function CaptchaChallenge({ refreshKey, onChange }: CaptchaChallengeProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [challenge, setChallenge] = useState<CaptchaEndpointResponse | null>(null);
  const [answer, setAnswer] = useState('');
  const [localRefresh, setLocalRefresh] = useState(0);
  const widgetRef = useRef<HTMLDivElement | null>(null);
  const turnstileIdRef = useRef<string | null>(null);
  const recaptchaIdRef = useRef<number | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    setAnswer('');
    onChangeRef.current({});

    apiFetch<CaptchaEndpointResponse>('/api/auth/captcha')
      .then((res) => {
        if (!cancelled) setChallenge(res);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError('Could not load security check. Please click refresh.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshKey, localRefresh]);

  useEffect(() => {
    if (!challenge || !widgetRef.current) return;
    if (challenge.provider !== 'turnstile' && challenge.provider !== 'recaptcha') return;
    if (!challenge.siteKey) return;

    let cancelled = false;
    const container = widgetRef.current;
    container.innerHTML = '';

    if (challenge.provider === 'turnstile') {
      loadExternalScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit')
        .then(() => {
          if (cancelled || !window.turnstile || !container) return;
          turnstileIdRef.current = window.turnstile.render(container, {
            sitekey: challenge.siteKey!,
            theme: 'light',
            callback: (token) => onChangeRef.current({ captchaToken: token }),
            'expired-callback': () => onChangeRef.current({}),
            'error-callback': () => onChangeRef.current({}),
          });
        })
        .catch(() => {
          if (!cancelled) setLoadError('Could not load verification widget. Please refresh.');
        });
    } else if (challenge.provider === 'recaptcha') {
      loadExternalScript('https://www.google.com/recaptcha/api.js?render=explicit')
        .then(() => {
          if (cancelled || !window.grecaptcha || !container) return;
          window.grecaptcha.ready(() => {
            if (cancelled || !window.grecaptcha || !container) return;
            recaptchaIdRef.current = window.grecaptcha.render(container, {
              sitekey: challenge.siteKey!,
              callback: (token) => onChangeRef.current({ captchaToken: token }),
              'expired-callback': () => onChangeRef.current({}),
              'error-callback': () => onChangeRef.current({}),
            });
          });
        })
        .catch(() => {
          if (!cancelled) setLoadError('Could not load verification widget. Please refresh.');
        });
    }

    return () => {
      cancelled = true;
      if (turnstileIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(turnstileIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        turnstileIdRef.current = null;
      }
      recaptchaIdRef.current = null;
    };
  }, [challenge]);

  const handleAnswerChange = (val: string) => {
    const cleaned = val.replace(/[^\d-]/g, '').slice(0, 4);
    setAnswer(cleaned);
    if (challenge?.challengeToken) {
      onChangeRef.current({
        captchaChallengeToken: challenge.challengeToken,
        captchaAnswer: cleaned,
      });
    }
  };

  return (
    <div className="rounded-xl border border-gold/40 bg-gold-soft/45 p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-maroon">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Human verification
        </span>
        <button
          type="button"
          onClick={() => setLocalRefresh((k) => k + 1)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink/60 transition hover:text-maroon"
          aria-label="Refresh verification challenge"
        >
          <RefreshCw className="h-3 w-3" />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="flex h-14 items-center justify-center">
          <LoaderCircle className="h-4 w-4 animate-spin text-maroon/60" />
        </div>
      ) : loadError ? (
        <p className="text-[12px] text-maroon">{loadError}</p>
      ) : challenge?.provider === 'builtin' && challenge.imageDataUri ? (
        <div className="flex flex-wrap items-center gap-3">
          <img
            src={challenge.imageDataUri}
            alt="Human verification math challenge"
            className="h-14 w-[200px] rounded-lg border border-ink/10 bg-white object-contain"
          />
          <input
            type="text"
            inputMode="numeric"
            value={answer}
            onChange={(e) => handleAnswerChange(e.target.value)}
            placeholder="Answer"
            aria-label="Human verification answer"
            required
            className="h-11 w-24 rounded-xl border border-ink/15 bg-white px-3 text-center font-mono text-sm font-semibold text-ink outline-none transition focus:border-maroon/50 focus:ring-4 focus:ring-maroon/10"
          />
        </div>
      ) : (
        <div ref={widgetRef} className="min-h-[65px]" />
      )}
    </div>
  );
}
