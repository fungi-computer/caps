import { Bell } from "lucide-react";
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type RefObject,
} from "react";

import { Button } from "../components/button.js";
import { IconButton } from "../components/icon-button.js";
import { Popover, PopoverAnchor } from "../components/popover.js";
import { ScrollArea } from "../components/scroll-area.js";
import { Status, type StatusTone } from "../components/status.js";
import { cn } from "../lib/cn.js";
import { stableText } from "../lib/stable-text.js";
import { type NoticeEntry } from "./notice.js";
import { NoticeDot } from "./notice-toaster.js";
import {
  StatusTrayList,
  StatusTrayNote,
  StatusTrayRow,
} from "./status-tray.js";

export type { NoticeEntry } from "./notice.js";

const minute = 60_000;

/** "now", "2m", "3h" or "4d": a row's age, as short as the row needs. */
export function noticeAge(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < minute) return "now";
  if (elapsed < 60 * minute) return `${String(Math.floor(elapsed / minute))}m`;
  if (elapsed < 24 * 60 * minute)
    return `${String(Math.floor(elapsed / (60 * minute)))}h`;
  return `${String(Math.floor(elapsed / (24 * 60 * minute)))}d`;
}

function summary(entry: NoticeEntry, now: number, showSource: boolean): string {
  const parts: string[] = [];
  if (entry.resolved) parts.push("Resolved");
  if (entry.inert) parts.push("App closed");
  if (showSource && entry.source) parts.unshift(entry.source.label);
  parts.push(
    entry.count > 1
      ? `${noticeAge(entry.at, now)} ×${String(entry.count)}`
      : noticeAge(entry.at, now),
  );
  return parts.join(" · ");
}

function NoticeRow({
  entry,
  now,
  expanded,
  showSource,
  onToggle,
  onAction,
}: {
  entry: NoticeEntry;
  now: number;
  showSource: boolean;
  expanded: boolean;
  onToggle: () => void;
  onAction: (id: string, actionId: string) => void;
}) {
  const detail = useId();
  const [first] = entry.actions;
  const live = !entry.resolved && !entry.inert;
  // The reason has its own line, so neither it nor the title cuts the other.
  // An open row shows it in full below instead.
  const cause = entry.resolved || expanded ? undefined : entry.cause;
  return (
    <div
      role="listitem"
      className="caps-notice-item"
      data-resolved={entry.resolved}
      data-unread={entry.unread}
      data-cause={cause === undefined ? undefined : ""}
    >
      <StatusTrayRow
        onClick={onToggle}
        icon={
          <span
            className="caps-notice-row-icon"
            data-bare={showSource && entry.source?.icon ? undefined : ""}
          >
            {showSource && entry.source?.icon ? (
              <span aria-hidden="true">{entry.source.icon}</span>
            ) : null}
            <span className="caps-notice-row-dot">
              <NoticeDot tone={entry.tone} />
            </span>
          </span>
        }
        primary={
          <button
            type="button"
            className="caps-notice-row-toggle"
            aria-expanded={expanded}
            aria-controls={detail}
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
          >
            {entry.title}
          </button>
        }
        secondary={
          <>
            {summary(entry, now, showSource)}
            {cause === undefined ? null : (
              <span className="caps-notice-row-cause" title={cause}>
                {cause}
              </span>
            )}
          </>
        }
        actions={
          first && live && !expanded ? (
            <Button
              variant="ghost"
              size="xs"
              onClick={(event) => {
                event.stopPropagation();
                onAction(entry.id, first.id);
              }}
            >
              {first.label}
            </Button>
          ) : null
        }
      />
      {expanded ? (
        <div className="caps-notice-detail" id={detail}>
          <p className="caps-notice-detail-cause">
            {showSource && entry.source ? (
              <span className="caps-notice-source">{entry.source.label}</span>
            ) : null}
            {stableText([
              showSource && entry.source && entry.cause !== undefined
                ? " · "
                : null,
              entry.cause,
            ])}
          </p>
          {entry.reference === undefined ? null : (
            <p className="caps-notice-detail-ref">Ref {entry.reference}</p>
          )}
          {live && entry.actions.length > 0 ? (
            <div className="caps-notice-actions">
              {entry.actions.map((action, index) => (
                <Button
                  key={action.id}
                  size="xs"
                  variant={index === 0 ? "outline" : "ghost"}
                  onClick={() => {
                    onAction(entry.id, action.id);
                  }}
                >
                  {action.label}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The dot a bell wears: the highest unread tone, pulsing while a task runs. */
type BellState = Readonly<{
  unread: number;
  dotTone: StatusTone | null;
  busy: boolean;
}>;

/**
 * The bell: a 24px ghost key with a status dot at its corner when something is
 * unread, and no number. It fits a window's 32px status bar and the desktop's
 * 32px menu bar alike, so the host places it and `NoticeMenu` opens its tray.
 */
export const NoticeBell = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & BellState
>(function NoticeBell({ unread, dotTone, busy, className, ...props }, ref) {
  const dot = dotTone ?? (busy ? "info" : null);
  return (
    <span className="caps-notice-bell-wrap">
      <IconButton
        ref={ref}
        size="menubar"
        {...props}
        aria-label={
          unread > 0
            ? `Notifications, ${String(unread)} unread`
            : "Notifications"
        }
        aria-haspopup="dialog"
        className={cn("caps-notice-bell", className)}
        icon={<Bell aria-hidden="true" />}
        iconSize="sm"
      />
      {dot === null ? null : (
        <Status
          className="caps-notice-bell-dot"
          size="compact"
          glyph="dot"
          tone={dot}
          motion={busy ? "pulse" : "none"}
          aria-hidden="true"
        />
      )}
    </span>
  );
});

/** What the tray and the menu show and say, shared by both. */
export type NoticeTrayProps = {
  /** The rows, newest first. */
  entries: readonly NoticeEntry[];
  /** A row's action was pressed: the notice id and the action id. */
  onAction: (id: string, actionId: string) => void;
  /** The Clear key was pressed: the host drops the history. */
  onClear: () => void;
  /** The time the ages count from, in epoch milliseconds. */
  now?: number;
  /** Which way the tray opens: below a menu bar, or above a status bar. */
  side?: "top" | "bottom";
  /** Name the App that sent each row; only the desktop's menu needs it. */
  showSource?: boolean;
  /** The row that starts expanded to its full cause and reference. */
  defaultExpandedId?: string;
};

/**
 * The tray of notices, one 32px row each, newest first. It draws only the
 * panel, so a host seats it where it fits: inside a `PopoverAnchor` above an
 * App window's status bar (the way Prints' Activity tray sits, clear of the
 * bar's clipping), or beside the bell in the desktop's menu bar. It is
 * controlled: `open` and `onOpenChange` are the host's, and it closes on
 * Escape (returning focus to `triggerRef`) and on a press outside both.
 */
export function NoticeTray({
  entries,
  open,
  onOpenChange,
  triggerRef,
  onAction,
  onClear,
  now = Date.now(),
  side = "bottom",
  showSource = false,
  defaultExpandedId,
}: NoticeTrayProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The bell that opens it: it keeps its own press, and gets focus back. */
  triggerRef: RefObject<HTMLElement | null>;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(
    defaultExpandedId ?? null,
  );
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) panel.current?.focus();
    else setExpandedId(null);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      triggerRef.current?.focus();
      onOpenChange(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (
        panel.current?.contains(event.target) ||
        triggerRef.current?.contains(event.target)
      )
        return;
      onOpenChange(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, [open, onOpenChange, triggerRef]);
  return (
    <Popover
      open={open}
      ref={panel}
      side={side}
      tabIndex={-1}
      role="dialog"
      aria-label="Notifications"
      className="caps-notice-panel"
    >
      <div className="caps-notice-panel-head">
        <span className="caps-notice-panel-title">Notifications</span>
        <Button
          variant="ghost"
          size="xs"
          disabled={entries.length === 0}
          onClick={onClear}
        >
          Clear
        </Button>
      </div>
      {entries.length === 0 ? (
        <StatusTrayNote>All caught up.</StatusTrayNote>
      ) : (
        <ScrollArea className="caps-notice-scroll">
          <StatusTrayList role="list" aria-label="Notifications">
            {entries.map((entry) => (
              <NoticeRow
                key={entry.id}
                entry={entry}
                now={now}
                showSource={showSource}
                expanded={expandedId === entry.id}
                onToggle={() => {
                  setExpandedId(expandedId === entry.id ? null : entry.id);
                }}
                onAction={onAction}
              />
            ))}
          </StatusTrayList>
        </ScrollArea>
      )}
    </Popover>
  );
}

/**
 * The bell and its tray together, for a bar the tray cannot be clipped by: the
 * desktop's menu bar. It holds only its open state; the host owns the entries
 * and what opening does (`onOpenChange(true)` is when it marks them read).
 * An App window instead puts a `NoticeBell` in its status bar and a
 * `NoticeTray` above it, so its own tray opens inside the window.
 */
export function NoticeMenu({
  unread,
  dotTone,
  busy,
  onOpenChange,
  defaultOpen = false,
  className,
  ...tray
}: NoticeTrayProps & {
  /** How many entries are unread; the bell's name says it, the bell shows no number. */
  unread: number;
  /** The dot's colour: the highest unread tone, or null when nothing is unread. */
  dotTone: StatusTone | null;
  /** A task is still running: the dot pulses. */
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  /** Start with the tray open, for a host that restores it. */
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bell = useRef<HTMLButtonElement>(null);
  const change = (next: boolean) => {
    setOpen(next);
    onOpenChange(next);
  };
  return (
    <PopoverAnchor
      className={cn("caps-notice-menu", className)}
      data-open={open}
    >
      <NoticeBell
        ref={bell}
        unread={unread}
        dotTone={dotTone}
        busy={busy}
        aria-expanded={open}
        onClick={() => {
          change(!open);
        }}
      />
      <NoticeTray
        {...tray}
        open={open}
        onOpenChange={change}
        triggerRef={bell}
      />
    </PopoverAnchor>
  );
}
