import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type ScrollRowTone = 'dark' | 'dark-deep' | 'light';

interface HorizontalScrollRowProps {
  children: ReactNode;
  tone?: ScrollRowTone;
  desktopVertical?: boolean;
  className?: string;
  scrollerClassName?: string;
  ariaLabel?: string;
  as?: 'div' | 'nav';
}

const TONE_STYLES: Record<
  ScrollRowTone,
  {
    fadeLeft: string;
    fadeRight: string;
    button: string;
  }
> = {
  dark: {
    fadeLeft: 'bg-gradient-to-r from-[#111827] via-[#111827]/90 to-transparent',
    fadeRight: 'bg-gradient-to-l from-[#111827] via-[#111827]/90 to-transparent',
    button:
      'bg-[#1E293B] border border-[#334155] text-slate-100 hover:bg-[#2563EB] hover:border-[#38BDF8]/60 hover:text-white shadow-lg shadow-black/40',
  },
  'dark-deep': {
    fadeLeft: 'bg-gradient-to-r from-[#0F172A] via-[#0F172A]/90 to-transparent',
    fadeRight: 'bg-gradient-to-l from-[#0F172A] via-[#0F172A]/90 to-transparent',
    button:
      'bg-[#1E293B] border border-[#334155] text-slate-100 hover:bg-[#2563EB] hover:border-[#38BDF8]/60 hover:text-white shadow-lg shadow-black/40',
  },
  light: {
    fadeLeft: 'bg-gradient-to-r from-white via-white/95 to-transparent',
    fadeRight: 'bg-gradient-to-l from-white via-white/95 to-transparent',
    button:
      'bg-white border border-[#E2E7ED] text-[#102B50] hover:bg-[#F4F6F8] hover:border-[#102B50]/30 shadow-md shadow-[#102B50]/10',
  },
};

export function HorizontalScrollRow({
  children,
  tone = 'dark',
  desktopVertical = false,
  className = '',
  scrollerClassName = '',
  ariaLabel,
  as = 'div',
}: HorizontalScrollRowProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 2) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft < maxScroll - 2);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    updateScrollState();

    const onWheel = (event: WheelEvent) => {
      if (desktopVertical && typeof window !== 'undefined' && window.innerWidth >= 1024) {
        return;
      }
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 2) return;
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        const next = el.scrollLeft + event.deltaY;
        if (
          (event.deltaY > 0 && el.scrollLeft < maxScroll) ||
          (event.deltaY < 0 && el.scrollLeft > 0)
        ) {
          el.scrollLeft = Math.max(0, Math.min(maxScroll, next));
          event.preventDefault();
          updateScrollState();
        }
      }
    };

    const onScroll = () => updateScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', updateScrollState);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => updateScrollState());
      observer.observe(el);
      Array.from(el.children).forEach((child) => observer?.observe(child));
    }

    let mutationObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        if (observer) {
          Array.from(el.children).forEach((child) => observer?.observe(child));
        }
        window.requestAnimationFrame(updateScrollState);
      });
      mutationObserver.observe(el, { childList: true, subtree: true, characterData: true });
    }

    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        if (!cancelled) updateScrollState();
      });
    }

    const frame = window.requestAnimationFrame(updateScrollState);
    const settleTimer = window.setTimeout(updateScrollState, 150);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', updateScrollState);
      observer?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [updateScrollState, desktopVertical]);

  const scrollByDirection = (direction: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const step = Math.max(140, Math.round(el.clientWidth * 0.65));
    const target =
      direction === 'left'
        ? Math.max(0, el.scrollLeft - step)
        : Math.min(maxScroll, el.scrollLeft + step);

    el.scrollTo({
      left: target,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
    window.setTimeout(updateScrollState, prefersReduced ? 0 : 350);
  };

  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startScrollLeft: number;
  }>({ active: false, moved: false, startX: 0, startScrollLeft: 0 });

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const el = scrollerRef.current;
    if (!el || el.scrollWidth - el.clientWidth <= 2) return;
    if (desktopVertical && typeof window !== 'undefined' && window.innerWidth >= 1024) return;
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: event.clientX,
      startScrollLeft: el.scrollLeft,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active) return;
    const el = scrollerRef.current;
    if (!el) return;
    const dx = event.clientX - state.startX;
    if (Math.abs(dx) > 5) {
      state.moved = true;
      el.scrollLeft = state.startScrollLeft - dx;
      updateScrollState();
    }
  };

  const handlePointerUp = () => {
    const state = dragStateRef.current;
    state.active = false;
    if (state.moved) {
      window.setTimeout(() => {
        state.moved = false;
      }, 0);
    }
  };

  const handleClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.moved) {
      event.preventDefault();
      event.stopPropagation();
      dragStateRef.current.moved = false;
    }
  };

  const styles = TONE_STYLES[tone];
  const hideArrowsDesktop = desktopVertical ? 'lg:hidden' : '';

  const content = (
    <>
      <div
        ref={scrollerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onClickCapture={handleClickCapture}
        className={`w-full min-w-0 flex items-center overflow-x-auto no-scrollbar touch-pan-x select-none ${
          desktopVertical ? 'lg:flex-col lg:items-stretch lg:overflow-x-visible' : ''
        } ${scrollerClassName}`}
      >
        {children}
      </div>

      {canScrollLeft && (
        <div
          className={`pointer-events-none absolute inset-y-0 left-0 flex items-center pl-1 pr-3 z-10 ${styles.fadeLeft} ${hideArrowsDesktop}`}
        >
          <button
            type="button"
            onClick={() => scrollByDirection('left')}
            aria-label="Scroll toolbar left"
            className={`pointer-events-auto inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38BDF8] ${styles.button}`}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {canScrollRight && (
        <div
          className={`pointer-events-none absolute inset-y-0 right-0 flex items-center pr-1 pl-3 z-10 ${styles.fadeRight} ${hideArrowsDesktop}`}
        >
          <button
            type="button"
            onClick={() => scrollByDirection('right')}
            aria-label="Scroll toolbar right"
            className={`pointer-events-auto inline-flex items-center justify-center w-7 h-7 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#38BDF8] ${styles.button}`}
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );

  const wrapperClass = `relative w-full max-w-full min-w-0 overflow-hidden ${
    desktopVertical ? 'lg:overflow-visible' : ''
  } ${className}`;

  if (as === 'nav') {
    return (
      <nav aria-label={ariaLabel} className={wrapperClass}>
        {content}
      </nav>
    );
  }

  return (
    <div aria-label={ariaLabel} className={wrapperClass}>
      {content}
    </div>
  );
}
