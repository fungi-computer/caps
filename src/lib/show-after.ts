import { useEffect, useRef, useState } from "react";

/** Nothing that resolves faster than this ever shows a skeleton. */
export const SKELETON_DELAY_MS = 150;
/** A wait this long may say what it is waiting for; sooner is noise. */
export const STATUS_DELAY_MS = 1000;
/** Once a loading indicator shows, it stays at least this long, so it never blinks. */
export const MIN_SHOWN_MS = 300;
/** A wait this long admits it is slow. */
export const SLOW_AFTER_MS = 8000;
/** Opacity-only fade for a loading indicator appearing or leaving; never position. */
export const FADE_MS = 150;

/** Options for useShowAfter. */
export type ShowAfterOptions = {
  /** Milliseconds a wait must last before it shows. Default `SKELETON_DELAY_MS`. */
  delayMs?: number;
  /** Milliseconds a shown indicator stays once it has appeared. Default `MIN_SHOWN_MS`. */
  minMs?: number;
};

/**
 * Whether a loading indicator should be on screen for a wait. While `active`
 * is true the wait is silent for `delayMs`, so a fast load never flashes
 * a skeleton or a status line. Once shown it stays for at least `minMs`, even
 * if the wait ends sooner, so it never blinks. A wait that ends inside the
 * delay never shows. With `delayMs` of 0, an active wait shows on the first
 * render, with no flash of nothing.
 *
 * The hook times the show and hide only. Fade the indicator with opacity (see
 * `FADE_MS`); reduced motion drops the fade and the shimmer, but not these delays.
 */
export function useShowAfter(
  active: boolean,
  { delayMs = SKELETON_DELAY_MS, minMs = MIN_SHOWN_MS }: ShowAfterOptions = {},
): boolean {
  const [shown, setShown] = useState(active && delayMs <= 0);
  const shownAt = useRef(shown ? Date.now() : 0);
  useEffect(() => {
    if (active) {
      if (shown) return undefined;
      const timer = globalThis.setTimeout(() => {
        shownAt.current = Date.now();
        setShown(true);
      }, delayMs);
      return () => {
        globalThis.clearTimeout(timer);
      };
    }
    if (!shown) return undefined;
    const remaining = Math.max(0, minMs - (Date.now() - shownAt.current));
    if (remaining === 0) {
      setShown(false);
      return undefined;
    }
    const timer = globalThis.setTimeout(() => {
      setShown(false);
    }, remaining);
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [active, shown, delayMs, minMs]);
  return shown;
}
