import { Toaster as Sonner, type ToasterProps } from "sonner";
import { X } from "lucide-react";
import { cn } from "../lib/cn.js";
import { Loader } from "./loader.js";
import { Status } from "./status.js";
import {
  useState,
  useLayoutEffect,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { registeredAppHeaders, subscribeAppHeaders } from "./app-header.js";
import { useOverlayRoot } from "./overlay-root.js";

import { toast } from "sonner";

export { toast };

/**
 * Show a notice a hosted App asked for, on one named Toaster, with the
 * notice's tone choosing the Caps status dot. Returns the toast's id.
 */
export function showNotice(
  notice: Readonly<{
    message: string;
    tone?: "error" | "info" | "success" | "warning";
  }>,
  toasterId: string,
): string | number {
  const options = { toasterId, closeButton: true };
  return notice.tone === undefined
    ? toast(notice.message, options)
    : toast[notice.tone](notice.message, options);
}

/**
 * Toasts start below the App's header row, never over it: the header's real
 * bottom edge (`--caps-app-header-height`, measured from the header registered with
 * `useAppHeaderRef`, or 32px when none touches the top) plus a gap, pushed
 * down by the phone's safe area.
 */
const edges = {
  top: "calc(var(--caps-app-header-height) + var(--spacing-sm) + env(safe-area-inset-top, 0px))",
  // A bottom notice clears the standard 32px App status bar plus its gap.
  bottom: 40,
};

/** The corner's gap to the screen edge, matching the desktop shell's own notices. */
const cornerOffset = 24;

/** Sonner's own phone breakpoint: below it a toast spans the screen. */
const narrowQuery = "(max-width: 600px)";

const globalWindow: Partial<Pick<Window, "matchMedia">> = globalThis;
const observerHost: Partial<Pick<typeof globalThis, "ResizeObserver">> =
  globalThis;

function subscribeNarrow(notify: () => void): () => void {
  const query = globalWindow.matchMedia?.(narrowQuery);
  query?.addEventListener("change", notify);
  return () => {
    query?.removeEventListener("change", notify);
  };
}

/** Server renders assume a wide screen; the first client paint corrects it. */
function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => globalWindow.matchMedia?.(narrowQuery).matches ?? false,
    () => false,
  );
}

/**
 * The small gap allowed before the host's first header and between adjoining
 * chrome rows. An App often pads its own root (Trellis's editor pads its
 * bar by about 4px), so touching the top exactly would miss it; 8px is under
 * the toast gap, so a header further down is a different row.
 */
const headerTopReach = 8;

/**
 * The bottom edge of contiguous registered headers at the overlay host's top.
 * The host may sit below a banner; its measured origin and the registered
 * chrome rows own the clearance together. Disconnected content headers do not
 * count. It follows the host and headers' size, the window size and scrolling,
 * once per frame, and changes state only when the value changes.
 */
function useHeaderClearance(root: HTMLElement | null): number | null {
  const [clearance, setClearance] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (root === null) return;
    const host = root;
    let observed = new Set<HTMLElement>();
    let frame = 0;
    // Every browser has ResizeObserver; a non-browser renderer may not, and
    // then the header is still measured on mount, resize and scroll.
    const resize = observerHost.ResizeObserver
      ? new observerHost.ResizeObserver(() => {
          schedule();
        })
      : undefined;
    function schedule() {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    }
    function measure() {
      const headers = registeredAppHeaders();
      for (const header of observed)
        if (!headers.has(header)) resize?.unobserve(header);
      for (const header of headers)
        if (!observed.has(header)) resize?.observe(header);
      observed = new Set(headers);
      const origin = Math.max(0, host.getBoundingClientRect().top);
      const boxes = Array.from(headers, (header) =>
        header.getBoundingClientRect(),
      )
        .filter((box) => box.width > 0 && box.height > 0 && box.bottom > origin)
        .sort((a, b) => a.top - b.top);
      let bottom = origin;
      let found = false;
      for (const box of boxes) {
        if (box.top > bottom + headerTopReach) break;
        bottom = Math.max(bottom, Math.ceil(box.bottom));
        found = true;
      }
      setClearance(found ? bottom : null);
    }
    const unsubscribe = subscribeAppHeaders(measure);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, {
      capture: true,
      passive: true,
    });
    resize?.observe(host);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      resize?.disconnect();
      unsubscribe();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, { capture: true });
    };
  }, [root]);
  return clearance;
}

/**
 * Sonner owns gestures, stacking, focus and lifetime; Caps owns the surface.
 * Colors come from the Stipe tokens in the cascade, so a `data-theme` switch
 * restyles open toasts; Sonner's own light and dark palettes are overridden.
 */
export function Toaster({
  className,
  corner = false,
  toastOptions,
  ...props
}: ToasterProps & {
  /**
   * Sit in the bottom-right corner on a wide screen. A shell that lays the
   * windows out beneath its own toasts uses this: the top-right edge is where
   * a window's title and close controls are, and a toast there covers them.
   * A phone keeps the top edge, clear of the composer at the bottom.
   */
  corner?: boolean;
}) {
  const root = useOverlayRoot("toast");
  const narrow = useNarrowScreen();
  const clearance = useHeaderClearance(root);
  if (!root) return null;
  const style: CSSProperties = { ...props.style };
  if (clearance !== null)
    Object.assign(style, {
      "--caps-app-header-height": `${String(clearance)}px`,
    });
  return createPortal(
    <Sonner
      // The composer and a decision card sit at the bottom of a phone, so a
      // toast there hides what the person must answer. On a phone it spans the
      // top edge, below the safe area, and swipes away upward.
      position={narrow ? "top-center" : corner ? "bottom-right" : "top-right"}
      swipeDirections={narrow ? ["top"] : ["right", "top"]}
      mobileOffset={{ ...edges, left: 16, right: 16 }}
      offset={
        corner && !narrow ? cornerOffset : { ...edges, left: 16, right: 16 }
      }
      gap={8}
      toastOptions={{
        ...toastOptions,
        classNames: {
          actionButton: "btn caps-button btn-sm btn-outline",
          cancelButton: "btn caps-button btn-sm btn-outline",
          ...toastOptions?.classNames,
        },
      }}
      icons={{
        close: <X aria-hidden="true" size={12} />,
        success: <Status glyph="dot" tone="success" />,
        error: <Status glyph="dot" tone="error" />,
        warning: <Status glyph="dot" tone="warning" />,
        info: <Status glyph="dot" tone="info" />,
        loading: (
          <Loader decorative size="sm" tone="current" variant="wander" />
        ),
      }}
      className={cn("caps-toaster", className)}
      {...props}
      style={style}
    />,
    root,
  );
}
