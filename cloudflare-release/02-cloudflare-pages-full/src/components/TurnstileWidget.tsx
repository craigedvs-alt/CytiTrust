import { useEffect, useRef, useState } from 'react';

interface TurnstileWidgetProps {
  onToken: (token: string) => void;
  onReset?: () => void;
  theme?: 'light' | 'dark' | 'auto';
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
          'error-callback'?: (errorCode?: string) => boolean | void;
        }
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

const RAW_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() || '';
const TURNSTILE_KEY_RE = /^(0x4[A-Za-z0-9_-]{18,}|[123]x0{20}[A-Za-z]{2})$/;
const SITE_KEY = TURNSTILE_KEY_RE.test(RAW_SITE_KEY) ? RAW_SITE_KEY : '';
const SCRIPT_ID = 'cf-turnstile-script';

export function isTurnstileEnabled(): boolean {
  return Boolean(SITE_KEY);
}

export function TurnstileWidget({ onToken, onReset, theme = 'light' }: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const onResetRef = useRef(onReset);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    onTokenRef.current = onToken;
    onResetRef.current = onReset;
  }, [onToken, onReset]);

  useEffect(() => {
    if (!SITE_KEY || !containerRef.current) return;
    let active = true;
    setLoadError(null);

    const handleFailure = (message: string) => {
      if (!active) return;
      onTokenRef.current('');
      setLoadError(message);
    };

    const renderWidget = () => {
      if (!active || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) return;
      try {
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          theme,
          callback: (token) => {
            if (!active) return;
            setLoadError(null);
            onTokenRef.current(token);
          },
          'expired-callback': () => {
            if (!active) return;
            onTokenRef.current('');
            onResetRef.current?.();
          },
          'error-callback': () => {
            handleFailure(
              'Security verification could not initialize on this domain. Check that your Turnstile site key allows this hostname.'
            );
            return true;
          },
        });
      } catch {
        handleFailure(
          'Security verification widget failed to render. Check your Turnstile site key configuration.'
        );
      }
    };

    const onScriptError = () => {
      const failed = document.getElementById(SCRIPT_ID);
      if (failed) failed.remove();
      handleFailure('Unable to load Cloudflare Turnstile verification script.');
    };

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      if (window.turnstile) {
        renderWidget();
      } else {
        existing.addEventListener('load', renderWidget, { once: true });
        existing.addEventListener('error', onScriptError, { once: true });
      }
    } else {
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.crossOrigin = 'anonymous';
      script.async = true;
      script.defer = true;
      script.addEventListener('load', renderWidget, { once: true });
      script.addEventListener('error', onScriptError, { once: true });
      document.head.appendChild(script);
    }

    return () => {
      active = false;
      if (widgetIdRef.current && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore teardown errors if the external widget already unmounted.
        }
      }
      widgetIdRef.current = null;
    };
  }, [theme]);

  if (!SITE_KEY) return null;

  return (
    <div className="space-y-1.5">
      <div ref={containerRef} className="min-h-[65px] flex items-center" />
      {loadError && (
        <p className="text-xs text-[#B45309] bg-[#FEF3C7] border border-[#F59E0B]/40 rounded-md px-3 py-2">
          {loadError}
        </p>
      )}
    </div>
  );
}
