import { useCallback, useEffect, useRef, useState } from 'react';

/** Distance (px, after resistance) the user must pull before release triggers a refresh. */
export const PTR_THRESHOLD = 64;
/** Height the indicator rests at while the refresh is in flight. */
export const PTR_REST_HEIGHT = 48;
const PTR_MAX = 110;
/** Keep the spinner up at least this long so a fast response doesn't look like a glitch. */
const MIN_SPIN_MS = 450;

interface Options {
  onRefresh: () => Promise<unknown>;
  /** Turn the gesture off, e.g. while a sheet or modal is open. */
  enabled?: boolean;
}

export interface PullToRefreshState {
  /** Current indicator height in px. */
  distance: number;
  /** True while the finger is down and actively pulling (disables CSS transitions). */
  isPulling: boolean;
  isRefreshing: boolean;
  /** True once the pull has passed the threshold, so releasing will refresh. */
  isArmed: boolean;
}

/** iOS-style rubber band: easy at first, progressively stiffer. */
function resist(dy: number): number {
  return PTR_MAX * (1 - Math.exp(-dy / (PTR_MAX * 1.6)));
}

/**
 * True when the touch started somewhere that owns its own vertical gestures:
 * form fields, fixed overlays (sheets, modals, input bar, lightbox), elements
 * marked `data-ptr-ignore` (drag handles), or a nested scroller that isn't at its top.
 */
function shouldIgnoreTarget(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.hasAttribute('data-ptr-ignore')) return true;
    if (el.matches('input, textarea, select, [contenteditable="true"]')) return true;
    const style = window.getComputedStyle(el);
    if (style.position === 'fixed') return true;
    if (el.scrollTop > 0 && /(auto|scroll)/.test(style.overflowY)) return true;
    el = el.parentElement;
  }
  return false;
}

function pageScrollTop(): number {
  return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
}

/**
 * Native-feeling pull-to-refresh for the whole page. Works in iOS Safari, the
 * installed iPhone PWA (which has no browser reload), and touch-screen desktops.
 */
export function usePullToRefresh({ onRefresh, enabled = true }: Options): PullToRefreshState {
  const [distance, setDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const refreshingRef = useRef(false);
  const distanceRef = useRef(0);
  const gestureRef = useRef<{
    startX: number;
    startY: number;
    axis: 'v' | 'h' | null;
    armed: boolean;
  } | null>(null);

  const setDist = (d: number) => {
    distanceRef.current = d;
    setDistance(d);
  };

  const runRefresh = useCallback(async () => {
    refreshingRef.current = true;
    setIsRefreshing(true);
    setDist(PTR_REST_HEIGHT);
    const started = Date.now();
    try {
      await onRefreshRef.current();
    } catch {
      // Callers surface their own errors; the gesture just needs to settle.
    } finally {
      const elapsed = Date.now() - started;
      if (elapsed < MIN_SPIN_MS) {
        await new Promise((r) => window.setTimeout(r, MIN_SPIN_MS - elapsed));
      }
      refreshingRef.current = false;
      setIsRefreshing(false);
      setDist(0);
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      gestureRef.current = null;
      if (!refreshingRef.current) setDist(0);
      setIsPulling(false);
      return;
    }

    const onStart = (e: TouchEvent) => {
      gestureRef.current = null;
      if (refreshingRef.current || e.touches.length !== 1) return;
      if (pageScrollTop() > 0) return;
      if (shouldIgnoreTarget(e.target)) return;
      const t = e.touches[0];
      gestureRef.current = { startX: t.clientX, startY: t.clientY, axis: null, armed: false };
    };

    const onMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g) return;
      if (e.touches.length !== 1) {
        gestureRef.current = null;
        setIsPulling(false);
        setDist(0);
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;

      if (!g.axis) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        // Horizontal swipes (e.g. swipe-to-delete rows) and upward scrolls aren't ours.
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) {
          gestureRef.current = null;
          return;
        }
        g.axis = 'v';
        setIsPulling(true);
      }

      if (dy <= 0 || pageScrollTop() > 0) {
        setDist(0);
        return;
      }

      // Stop the browser from scrolling/bouncing while we own the gesture.
      if (e.cancelable) e.preventDefault();

      const next = resist(dy);
      setDist(next);

      const armed = next >= PTR_THRESHOLD;
      if (armed && !g.armed) navigator.vibrate?.(10);
      g.armed = armed;
    };

    const onEnd = () => {
      const g = gestureRef.current;
      gestureRef.current = null;
      if (!g || g.axis !== 'v') return;
      setIsPulling(false);
      if (distanceRef.current >= PTR_THRESHOLD && !refreshingRef.current) {
        void runRefresh();
      } else {
        setDist(0);
      }
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [enabled, runRefresh]);

  return {
    distance,
    isPulling,
    isRefreshing,
    isArmed: distance >= PTR_THRESHOLD,
  };
}
