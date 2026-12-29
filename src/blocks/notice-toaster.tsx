import { X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { toast } from "sonner";

import { Button } from "../components/button.js";
import { IconButton } from "../components/icon-button.js";
import { Status } from "../components/status.js";
import { Toaster } from "../components/toaster.js";
import { cn } from "../lib/cn.js";
import { stableText } from "../lib/stable-text.js";
import {
  noticeDot,
  type NoticeAction,
  type NoticeLive,
  type NoticeTone,
} from "./notice.js";

export type {
  NoticeAction,
  NoticeLive,
  NoticeSourceView,
  NoticeTone,
} from "./notice.js";

/**
 * Where toasts sit. `shell` is the desktop: the bottom-right corner on a wide
 * screen, and on a phone the top edge, 8px under the menu bar (the bar's
 * height is `--caps-notice-bar-height`, 32px unless the host says otherwise).
 * `app` is an App window: the top-right, below the App's own header. Either
 * draws into the host's `toast` overlay layer, so a window that supplies its
 * own layer (an `OverlayRoot` whose `toast` root is the window) holds its
 * App's toasts inside it, and the desktop's layer holds the desktop's.
 */
export type NoticePlacement = "shell" | "app";

const shellPhoneOffset = {
  top: "calc(var(--caps-notice-bar-height, 32px) + 8px + env(safe-area-inset-top, 0px))",
  left: 16,
  right: 16,
  bottom: 16,
} as const;

/** What a toaster that places itself is given. */
export type NoticeToasterFrame = {
  id: string;
  className: string;
  visibleToasts: number;
  expand: boolean;
};

/** The toast shows at most this many at once; the rest wait behind them. */
const visibleToasts = 3;

/** The reference reads small and copies on click. */
function Reference({ value }: { value: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    setState(
      await navigator.clipboard.writeText(value).then(
        () => "copied" as const,
        () => "failed" as const,
      ),
    );
  };
  return (
    <button
      type="button"
      className="caps-notice-ref"
      aria-label={`Copy reference ${value}`}
      onClick={() => {
        void copy();
      }}
    >
      {state === "copied"
        ? "Copied"
        : state === "failed"
          ? "Select to copy"
          : `Ref ${value}`}
    </button>
  );
}

/** The tone dot, with the pulse for a live task. */
export function NoticeDot({ tone }: { tone: NoticeTone }) {
  const dot = noticeDot(tone);
  return (
    <Status
      glyph="dot"
      size="compact"
      tone={dot.tone}
      motion={dot.busy ? "pulse" : "none"}
      data-notice-dot={tone}
    />
  );
}

function ToastActions({
  notice,
  onAction,
}: {
  notice: NoticeLive;
  onAction: (actionId: string) => void;
}) {
  const actions: readonly NoticeAction[] = notice.actions;
  return actions.length === 0 ? null : (
    <div className="caps-notice-actions">
      {actions.map((action, index) => (
        <Button
          key={action.id}
          size="xs"
          variant={index === 0 ? "outline" : "ghost"}
          onClick={() => {
            onAction(action.id);
          }}
        >
          {action.label}
        </Button>
      ))}
    </div>
  );
}

/** One toast: the dot and title, the source, the cause once, the actions. */
function NoticeToast({
  notice,
  onAction,
  onDismiss,
}: {
  notice: NoticeLive;
  onAction: (actionId: string) => void;
  onDismiss: () => void;
}) {
  return (
    <div
      className="caps-notice-toast"
      data-tone={notice.tone}
      data-notice-id={notice.id}
    >
      <div className="caps-notice-head">
        <NoticeDot tone={notice.tone} />
        <span className="caps-notice-title">
          {notice.title}
          {notice.count > 1 ? (
            <span className="caps-notice-count"> ×{notice.count}</span>
          ) : null}
        </span>
        {notice.source === undefined ? null : (
          <span className="caps-notice-source">
            {notice.source.icon ? (
              <span className="caps-notice-source-icon" aria-hidden="true">
                {notice.source.icon}
              </span>
            ) : null}
            {stableText(notice.source.label)}
          </span>
        )}
        <IconButton
          aria-label={`Dismiss ${notice.title}`}
          icon={<X aria-hidden="true" />}
          onClick={onDismiss}
        />
      </div>
      {notice.cause !== undefined || notice.reference !== undefined ? (
        <p className="caps-notice-cause">
          {stableText([
            notice.cause,
            notice.cause !== undefined && notice.reference !== undefined
              ? " · "
              : null,
          ])}
          {notice.reference === undefined ? null : (
            <Reference value={notice.reference} />
          )}
        </p>
      ) : null}
      <ToastActions notice={notice} onAction={onAction} />
    </div>
  );
}

/**
 * The one toast surface for notices, drawn through Caps' Sonner `Toaster`
 * (Sonner owns gestures, stacking, focus and its one polite live region).
 * It holds no notice rules: `live` is the toasts that should be on screen, and
 * it reconciles them by id. A toast closing, by swipe, close button or timer,
 * calls `onDismiss`; a toast removed from `live` closes without calling it.
 */
export function NoticeToaster({
  live,
  onAction,
  onDismiss,
  placement = "shell",
  toaster: Placed,
  className,
}: {
  live: readonly NoticeLive[];
  onAction: (id: string, actionId: string) => void;
  onDismiss: (id: string) => void;
  placement?: NoticePlacement;
  /** Draws the toasts in place of `placement`: `StandingToaster`, for notices that stay. */
  toaster?: ComponentType<NoticeToasterFrame>;
  className?: string;
}) {
  const toasterId = useId();
  // A notice can pass from one toaster to another, each with its own toast.
  const toastId = useCallback((id: string) => `${toasterId}${id}`, [toasterId]);
  const shown = useRef(new Map<string, NoticeLive>());
  const handlers = useRef({ onAction, onDismiss });
  useEffect(() => {
    handlers.current = { onAction, onDismiss };
  });
  useEffect(() => {
    const current = shown.current;
    const closed = (id: string) => {
      if (!current.delete(id)) return;
      handlers.current.onDismiss(id);
    };
    const wanted = new Set(live.map((notice) => notice.id));
    for (const id of current.keys()) {
      if (wanted.has(id)) continue;
      current.delete(id);
      toast.dismiss(toastId(id));
    }
    for (const notice of live) {
      if (current.get(notice.id) === notice) continue;
      current.set(notice.id, notice);
      toast.custom(
        (shownId) => (
          <NoticeToast
            notice={notice}
            onAction={(actionId) => {
              handlers.current.onAction(notice.id, actionId);
            }}
            onDismiss={() => {
              toast.dismiss(shownId);
            }}
          />
        ),
        {
          id: toastId(notice.id),
          toasterId,
          duration: notice.durationMs ?? Infinity,
          onDismiss: () => {
            closed(notice.id);
          },
          onAutoClose: () => {
            closed(notice.id);
          },
        },
      );
    }
  }, [live, toasterId, toastId]);
  useEffect(() => {
    const current = shown.current;
    return () => {
      for (const id of current.keys()) toast.dismiss(toastId(id));
      current.clear();
    };
  }, [toastId]);
  const phone =
    placement === "shell" ? { mobileOffset: shellPhoneOffset } : undefined;
  const frame: NoticeToasterFrame = {
    id: toasterId,
    className: cn("caps-notice-toaster", className),
    visibleToasts,
    expand: true,
  };
  return Placed === undefined ? (
    <Toaster {...frame} corner={placement === "shell"} {...phone} />
  ) : (
    <Placed {...frame} />
  );
}
