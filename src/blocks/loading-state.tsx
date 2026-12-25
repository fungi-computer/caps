import {
  forwardRef,
  useEffect,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";

import { Button } from "../components/button.js";
import { Loader, type LoaderVariant } from "../components/loader.js";
import { cn } from "../lib/cn.js";
import {
  FADE_MS,
  MIN_SHOWN_MS,
  SLOW_AFTER_MS,
  useShowAfter,
} from "../lib/show-after.js";

/** How long a wait runs before LoadingState admits it is slow. */
export const LOADING_SLOW_AFTER_MS = SLOW_AFTER_MS;

const stillWorking = "Still working…";
const retry = "Retry";

/** Props accepted by LoadingState. */
export type LoadingStateProps = HTMLAttributes<HTMLDivElement> & {
  message: ReactNode;
  /** `false` drops the frame (border, plate, padding) for a window-opening state that fills its pane. */
  framed?: boolean;
  /** An App icon shown above the loader, for an App opening state. */
  icon?: ReactNode;
  /**
   * Milliseconds the wait stays silent before the state appears (see
   * `useShowAfter`). Once it shows it stays at least 300ms and fades in over
   * 150ms. Omit to show at once.
   */
  delayMs?: number;
  /** A second, quieter line under the message. */
  detail?: ReactNode;
  /** Blob size; `md` is the default for a window or pane. */
  size?: "sm" | "md" | "lg";
  /** Which formation moves; pick one per moment (see the Caps README). */
  variant?: LoaderVariant;
  /**
   * Milliseconds before the wait is called slow: "Still working…" is added
   * and `onRetry`, if given, offers a Retry. The space for both is held from
   * the start, so nothing moves when they appear. Infinity never says so.
   */
  slowAfterMs?: number;
  /** Called when Retry is chosen; Retry only appears once the wait is slow. */
  onRetry?: () => void;
};

/** A bounded, labelled loading region; the caller owns the message. */
export const LoadingState = forwardRef<HTMLDivElement, LoadingStateProps>(
  function LoadingState(
    {
      className,
      delayMs,
      detail,
      framed = true,
      icon,
      message,
      onRetry,
      size = "md",
      style,
      slowAfterMs = LOADING_SLOW_AFTER_MS,
      variant = "line",
      ...props
    },
    ref,
  ) {
    const delayed = delayMs !== undefined && delayMs > 0;
    const shown = useShowAfter(true, {
      delayMs: delayMs ?? 0,
      minMs: delayed ? MIN_SHOWN_MS : 0,
    });
    const [slow, setSlow] = useState(false);
    useEffect(() => {
      setSlow(false);
      if (!Number.isFinite(slowAfterMs)) return undefined;
      const timer = globalThis.setTimeout(() => {
        setSlow(true);
      }, slowAfterMs);
      return () => {
        globalThis.clearTimeout(timer);
      };
    }, [slowAfterMs, message]);
    if (!shown) return null;
    const maySlow = Number.isFinite(slowAfterMs);
    return (
      <div
        {...props}
        className={cn("caps-loading-state", className)}
        data-delayed={delayed || undefined}
        style={
          delayed
            ? { animationDuration: `${String(FADE_MS)}ms`, ...style }
            : style
        }
        data-framed={framed ? undefined : "false"}
        data-icon={icon ? "" : undefined}
        data-size={size}
        data-slow={slow || undefined}
        ref={ref}
        role="status"
      >
        {icon ? (
          <span aria-hidden="true" className="caps-loading-state-icon">
            {icon}
          </span>
        ) : null}
        <Loader decorative size={size} variant={variant} />
        <span className="caps-loading-state-copy">
          <span>{message}</span>
          {detail ? (
            <span className="caps-loading-state-detail">{detail}</span>
          ) : null}
          {slow ? (
            <span className="caps-loading-state-detail">{stillWorking}</span>
          ) : maySlow ? (
            <span
              aria-hidden="true"
              className="caps-loading-state-detail caps-loading-state-reserve"
              data-words={stillWorking}
            />
          ) : null}
        </span>
        {!slow && maySlow && onRetry ? (
          <Button
            asChild
            aria-hidden="true"
            className="caps-loading-state-retry caps-loading-state-reserve"
            size="sm"
            variant="outline"
          >
            <span data-words={retry} />
          </Button>
        ) : null}
        {slow && onRetry ? (
          <Button
            className="caps-loading-state-retry"
            size="sm"
            variant="outline"
            onClick={onRetry}
          >
            {retry}
          </Button>
        ) : null}
      </div>
    );
  },
);
