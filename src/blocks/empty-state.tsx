import {
  forwardRef,
  useEffect,
  useId,
  useState,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";

import { Button } from "../components/button.js";
import { Loader } from "../components/loader.js";
import { useMotion, motionTime, type Motion } from "../lib/motion.js";
import { cn } from "../lib/cn.js";

/**
 * How an absence presents itself. There are two forms. `list` is for a whole
 * pane or page with nothing in it: a fact, one line on how to fill it, and up
 * to four action rows, centred in the pane. `quiet` is a left-aligned absence
 * nested under a card or section heading, titled below that heading.
 *
 * `plain`, `panel`, `speech` and `hint` are retired: the `empty-state-retired`
 * test fails when an App uses them, and they go once the last App that still
 * passes them has moved.
 */
export type EmptyStateVariant =
  "plain" | "panel" | "speech" | "hint" | "quiet" | "list";

/** One row in a `list` EmptyState: a verb plus an object, with its shortcut. */
export type EmptyStateAction = Readonly<{
  label: string;
  /** Called when the row is chosen. */
  onSelect: () => void;
  /** A 16px monochrome glyph; the first row's glyph takes the accent. */
  icon?: ReactNode;
  /** A real binding, shown flat at the row end on pointer devices, e.g. ["Ctrl", "K", "N"]. */
  shortcut?: readonly string[];
  /** Short muted text in place of a shortcut, e.g. "$0.015/h". */
  meta?: string;
  pending?: boolean;
  disabled?: boolean;
}>;

/** The document heading level of an EmptyState title. */
export type EmptyStateHeadingLevel = 2 | 3 | 4;

const headingTags = { 2: "h2", 3: "h3", 4: "h4" } as const;

/** What a visual is told while the EmptyState is on screen. */
export type EmptyStateVisualState = Readonly<{
  /** True for a moment after a `speech` state mounts, unless motion is reduced. */
  speaking: boolean;
  /** True while the host says it is working on an answer; it outranks speaking. */
  thinking: boolean;
}>;

/** A suggested next step, shown as a chip the host acts on. */
export type EmptyStateSuggestion = Readonly<{
  /** The chip's text. */
  label: string;
  /** Called when the chip is chosen. */
  onSelect: () => void;
  /** Running what this chip starts; shows a loader in the chip. */
  pending?: boolean;
  disabled?: boolean;
}>;

/** The one main step a first-run state invites; at most one per state. */
export type EmptyStatePrimaryAction = Readonly<{
  /** A verb plus an object, such as "New repository". */
  label: string;
  /** Called when the action is chosen. */
  onSelect: () => void;
  /** Running the action; shows a loader in the button and blocks a repeat. */
  pending?: boolean;
  disabled?: boolean;
  /** Why the action is unavailable; shown under the button when disabled. */
  disabledReason?: string;
}>;

function useSpeaking(enabled: boolean, timing: Motion): boolean {
  const { reduced } = timing;
  const active = enabled && !reduced;
  const duration = motionTime(timing, 600);
  const [speaking, setSpeaking] = useState(active);
  useEffect(() => {
    setSpeaking(active);
    if (!active) return undefined;
    const timer = globalThis.setTimeout(() => {
      setSpeaking(false);
    }, duration);
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [active, duration]);
  return speaking;
}

/**
 * The retired mascot visual: the only part of EmptyState that reads motion
 * tokens, so every other state mounts without touching the motion hook.
 */
function SpeakingVisual({
  render,
  speech,
  thinking,
}: Readonly<{
  render: (state: EmptyStateVisualState) => ReactNode;
  speech: boolean;
  thinking: boolean;
}>) {
  const anchor = useRef<HTMLSpanElement>(null);
  const timing = useMotion(anchor);
  const speaking = useSpeaking(speech, timing) && !thinking;
  return (
    <span className="contents" ref={anchor}>
      {render({ speaking, thinking })}
    </span>
  );
}

/** Props accepted by EmptyState. */
export type EmptyStateProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  /** Supporting actions or hints below the invitation. */
  actions?: ReactNode;
  /** One secondary action beside the primary action, such as creating a new file. */
  secondaryAction?: ReactNode;
  /** The one main step, rendered as a primary Button before the chips. */
  primaryAction?: EmptyStatePrimaryAction;
  description: ReactNode;
  /** Chips that offer a starting point, such as a prompt to try. */
  suggestions?: readonly EmptyStateSuggestion[];
  /** The host is working on something, such as creating what this state invites. */
  thinking?: boolean;
  title: ReactNode;
  /** Heading level for the title; use one below the heading it sits under. */
  headingLevel?: EmptyStateHeadingLevel;
  /**
   * Static art. `"blobs"` is the living idle Loader; a `panel` with no visual
   * shows it too.
   */
  visual?: Exclude<ReactNode, string> | "blobs";
  /** Render a visual from the current speaking and thinking state. */
  renderVisual?: (state: EmptyStateVisualState) => ReactNode;
  variant?: EmptyStateVariant;
  /** `list` only: up to four next steps as quiet 28px rows (32px on touch). */
  actionList?: readonly EmptyStateAction[];
};

const blobs = (
  <Loader decorative pace="idle" size="md" tone="primary" variant="wander" />
);

/** Product-neutral absence presentation; hosts supply copy, art, and actions. */
export const EmptyState = forwardRef<HTMLElement, EmptyStateProps>(
  function EmptyState(
    {
      actions,
      actionList,
      secondaryAction,
      className,
      description,
      headingLevel = 2,
      primaryAction,
      suggestions,
      thinking = false,
      title,
      visual,
      renderVisual,
      variant = "plain",
      ...props
    },
    ref,
  ) {
    const titleId = useId();
    const Heading = headingTags[headingLevel];
    const chosen = visual ?? (variant === "panel" ? "blobs" : undefined);
    const art = renderVisual ? (
      <SpeakingVisual
        render={renderVisual}
        speech={variant === "speech"}
        thinking={thinking}
      />
    ) : chosen === "blobs" ? (
      blobs
    ) : (
      chosen
    );
    const disabledReasonId = `${titleId}-reason`;
    const copy = (
      <>
        <Heading
          className="empty-state-title"
          id={props["aria-labelledby"] ? undefined : titleId}
        >
          {title}
        </Heading>
        <p>{description}</p>
        {primaryAction ? (
          <div className="empty-state-primary">
            <div className="empty-state-action-row">
              <Button
                aria-describedby={
                  primaryAction.disabled && primaryAction.disabledReason
                    ? disabledReasonId
                    : undefined
                }
                disabled={primaryAction.disabled}
                loading={primaryAction.pending === true}
                onClick={primaryAction.onSelect}
                variant="primary"
              >
                {primaryAction.label}
              </Button>
              {secondaryAction}
            </div>
            {primaryAction.disabled && primaryAction.disabledReason ? (
              <span className="empty-state-reason" id={disabledReasonId}>
                {primaryAction.disabledReason}
              </span>
            ) : null}
          </div>
        ) : null}
        {suggestions && suggestions.length > 0 ? (
          <ul aria-label="Try one of these" className="empty-state-suggestions">
            {suggestions.map((suggestion, index) => (
              <li key={`${String(index)}:${suggestion.label}`}>
                <Button
                  disabled={suggestion.disabled}
                  loading={suggestion.pending === true}
                  size="sm"
                  variant="outline"
                  onClick={suggestion.onSelect}
                >
                  {suggestion.label}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {actionList && actionList.length > 0 ? (
          <ul className="empty-state-action-list">
            {actionList.map((action) => (
              <li key={action.label}>
                <button
                  className="empty-state-action"
                  disabled={action.disabled === true || action.pending === true}
                  aria-busy={action.pending === true ? true : undefined}
                  onClick={action.onSelect}
                  type="button"
                >
                  <span aria-hidden="true" className="empty-state-action-icon">
                    {action.icon}
                  </span>
                  <span className="empty-state-action-label">
                    {action.label}
                  </span>
                  {action.shortcut ? (
                    <span className="empty-state-action-keys">
                      {action.shortcut.join(" ")}
                    </span>
                  ) : action.meta ? (
                    <span className="empty-state-action-meta">
                      {action.meta}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {actions ? <div className="empty-state-actions">{actions}</div> : null}
      </>
    );
    return (
      <section
        {...props}
        aria-labelledby={props["aria-labelledby"] ?? titleId}
        className={cn(
          "empty-state",
          variant !== "plain" && `empty-state-${variant}`,
          className,
        )}
        ref={ref}
      >
        {art ? (
          <div aria-hidden="true" className="empty-state-visual">
            {art}
          </div>
        ) : null}
        {variant === "speech" ? (
          <div className="empty-state-bubble">{copy}</div>
        ) : (
          copy
        )}
      </section>
    );
  },
);
