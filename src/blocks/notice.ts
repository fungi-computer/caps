import type { ReactNode } from "react";

import type { StatusTone } from "../components/status.js";

/** How a notice reads: `progress` is a live task with no end yet. */
export type NoticeTone = "error" | "warning" | "success" | "info" | "progress";

/** One button a notice offers; the host decides what its id does. */
export type NoticeAction = Readonly<{ id: string; label: string }>;

/**
 * The App that raised a notice, stamped by the host, never by the App itself.
 * A desktop notice has none; an App's own tray never shows it.
 */
export type NoticeSourceView = Readonly<{
  label: string;
  /** The App's own 16px icon. */
  icon?: ReactNode;
}>;

/**
 * What a toast and a menu row both show. `cause` is the real reason, said once;
 * `reference` is a support reference the person can copy.
 */
export type NoticeView = Readonly<{
  id: string;
  tone: NoticeTone;
  title: string;
  cause?: string;
  reference?: string;
  /** How many times this same notice was raised; shown from 2. */
  count: number;
  source?: NoticeSourceView;
  /** The first action is primary. */
  actions: readonly NoticeAction[];
}>;

/** A notice whose toast is on screen right now. */
export type NoticeLive = NoticeView &
  Readonly<{
    /** How long the toast stays, or null to stay until acted on or cleared. */
    durationMs: number | null;
  }>;

/** A row of the notification menu. */
export type NoticeEntry = NoticeView &
  Readonly<{
    /** Epoch milliseconds when it was last raised. */
    at: number;
    unread: boolean;
    /** The thing it reported is fixed; the row stays, muted. */
    resolved: boolean;
    /** The App is closed, so its actions do nothing. */
    inert: boolean;
  }>;

/** The status dot a tone is drawn with: tone colour, never a "!" glyph. */
export function noticeDot(tone: NoticeTone): {
  tone: StatusTone;
  busy: boolean;
} {
  return tone === "progress"
    ? { tone: "info", busy: true }
    : { tone, busy: false };
}
