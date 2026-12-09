import type { StoryDefault } from "@ladle/react";
import { Palette } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import {
  NoticeBell,
  NoticeMenu,
  NoticeTray,
} from "../src/blocks/notice-menu.js";
import { PopoverAnchor } from "../src/components/popover.js";
import { NoticeToaster } from "../src/blocks/notice-toaster.js";
import type {
  NoticeEntry,
  NoticeLive,
  NoticeSourceView,
  NoticeTone,
  NoticeView,
} from "../src/blocks/notice.js";
import { AppStatusBar, AppStatusItem } from "../src/blocks/app-status-bar.js";
import { OverlayRoot } from "../src/components/overlay-root.js";
import type { StatusTone } from "../src/components/status.js";
import "./notices.css";

export default { title: "Blocks / Notices" } satisfies StoryDefault;

const now = Date.UTC(2026, 11, 9, 12, 0, 0);
const minute = 60_000;
const source: NoticeSourceView = {
  label: "Inkcap",
  icon: <Palette aria-hidden="true" size={16} />,
};

function notice(
  id: string,
  tone: NoticeTone,
  title: string,
  extra: Partial<Pick<NoticeView, "cause" | "reference" | "count">> & {
    actions?: readonly string[];
    from?: NoticeSourceView;
  } = {},
): NoticeView {
  const { actions = [], from, ...rest } = extra;
  const view = {
    id,
    tone,
    title,
    count: 1,
    actions: actions.map((label) => ({ id: label.toLowerCase(), label })),
    ...rest,
  } satisfies NoticeView;
  if (from === undefined) return view;
  return { ...view, source: from };
}

function live(view: NoticeView, durationMs: number | null = null): NoticeLive {
  return { ...view, durationMs };
}

const cause =
  "Your desktop could not refresh because the connection to your Computer dropped.";

const tones = [
  notice("saved", "success", "Saved to Computer", { cause: "hello.md, 2 KB" }),
  notice("info", "info", "Update available", {
    cause: "Version 0.19 is ready.",
  }),
  notice("slow", "warning", "The model is slow", {
    cause: "Replies are taking about 20 seconds.",
  }),
  notice("failed", "error", "Your desktop didn't refresh", { cause }),
];

const withRef = notice("ref", "error", "Couldn't save", {
  cause: "The provider refused the request: the image is larger than 20 MB.",
  reference: "ref_7f3a91c2",
});

const actions = [
  notice("a1", "error", "Couldn't save", {
    cause: "No connection to your Computer.",
    actions: ["Retry"],
  }),
  notice("a2", "warning", "Credit is low", {
    cause: "About 40 images left.",
    actions: ["Add credit", "Not now"],
  }),
  notice("a3", "error", "Couldn't send", {
    cause: "The model is not connected.",
    reference: "ref_29bd04e1",
    actions: ["Retry", "Reconnect", "Copy details"],
  }),
];

const repeated = notice("rep", "error", "Couldn't save", {
  cause: "No connection to your Computer.",
  count: 3,
  actions: ["Retry"],
});

const progress = notice("prog", "progress", "Waiting for your Computer", {
  cause: "Starting it now, usually under a minute.",
});

function entry(
  view: NoticeView,
  minutesAgo: number,
  extra: Partial<Pick<NoticeEntry, "unread" | "resolved" | "inert">> = {},
): NoticeEntry {
  return {
    ...view,
    at: now - minutesAgo * minute,
    unread: false,
    resolved: false,
    inert: false,
    ...extra,
  };
}

/** What the desktop itself raised, and what an App sent to it. */
const desktopEntries: readonly NoticeEntry[] = [
  entry(
    notice("d1", "error", "Your desktop didn't refresh", {
      cause: "The connection to your Computer dropped.",
      actions: ["Reload"],
    }),
    1,
    { unread: true },
  ),
  entry(
    notice("d2", "warning", "Credit is low", {
      cause: "About 40 images left.",
      actions: ["Add credit"],
    }),
    9,
    { unread: true },
  ),
  entry(
    notice("d3", "error", "Couldn't save", {
      cause: "The provider refused the request: the image is too large.",
      reference: "ref_7f3a91c2",
      from: source,
    }),
    26,
    { unread: true },
  ),
];

/** An App's own tray holds only that App's notices; none names a source. */
const inkcapEntries: readonly NoticeEntry[] = [
  entry(
    notice("i1", "error", "Couldn't save the drawing", {
      cause:
        "The provider refused the request: the image is larger than 20 MB.",
      reference: "ref_7f3a91c2",
      actions: ["Retry"],
    }),
    1,
    { unread: true },
  ),
  entry(
    notice("i2", "warning", "Brush pack is out of date", {
      cause: "Version 2 of the pack needs Inkcap 0.19 or newer.",
    }),
    12,
    { unread: true },
  ),
  entry(
    notice("i3", "success", "Exported the drawing", {
      cause: "map.png, 1.2 MB",
    }),
    190,
    { resolved: true },
  ),
];

function manyEntries(count: number): NoticeEntry[] {
  const pool = [...tones, withRef, ...actions, repeated, progress];
  return Array.from({ length: count }, (_, index) => {
    const base = pool[index % pool.length] ?? tones[0];
    if (!base) throw new Error("No sample notices");
    return entry({ ...base, id: `n${String(index)}` }, index * 7 + 1, {
      unread: index < 3,
      resolved: index % 9 === 8,
    });
  });
}

function Stage({ children, title }: { children: ReactNode; title: string }) {
  return (
    <section className="caps-notice-story">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Toasts({
  title,
  items,
  placement = "shell",
}: {
  title: string;
  items: readonly NoticeLive[];
  placement?: "shell" | "app";
}) {
  const [open, setOpen] = useState(items);
  return (
    <Stage title={title}>
      <div className="caps-notice-story-bar">
        <span>Desktop</span>
      </div>
      <p className="caps-notice-story-body">
        {open.length === 0
          ? "Every toast was dismissed."
          : "Toasts sit in the corner on a wide screen and under the bar on a phone."}
      </p>
      <NoticeToaster
        live={open}
        placement={placement}
        onAction={() => undefined}
        onDismiss={(id) => {
          setOpen((current) => current.filter((item) => item.id !== id));
        }}
      />
    </Stage>
  );
}

function Menu({
  title,
  entries,
  unread,
  dotTone,
  busy = false,
  defaultOpen = true,
}: {
  title: string;
  entries: readonly NoticeEntry[];
  unread: number;
  dotTone: StatusTone | null;
  busy?: boolean;
  defaultOpen?: boolean;
}) {
  const [rows, setRows] = useState(entries);
  return (
    <Stage title={title}>
      <div className="caps-notice-story-bar">
        <span>Desktop</span>
        <NoticeMenu
          entries={rows}
          unread={unread}
          dotTone={dotTone}
          busy={busy}
          now={now}
          defaultOpen={defaultOpen}
          onOpenChange={() => undefined}
          onAction={() => undefined}
          onClear={() => {
            setRows([]);
          }}
        />
      </div>
    </Stage>
  );
}

/** One toast for each tone. */
export const Tones = () => (
  <Toasts title="Tones" items={tones.map((item) => live(item, null))} />
);

/** The cause says why, once; the reference copies on click. */
export const CauseAndReference = () => (
  <Toasts title="Cause and reference" items={[live(withRef)]} />
);

/** One, two and three actions: the first is primary. */
export const Actions = () => (
  <Toasts title="Actions" items={actions.map((item) => live(item))} />
);

/** The same notice raised three times is one toast with a count. */
export const Repeated = () => (
  <Toasts title="Repeated" items={[live(repeated)]} />
);

/** A task still running: a pulsing dot, no spinner. The proof runs with reduced motion. */
export const Progress = () => (
  <Toasts title="Progress" items={[live(progress)]} />
);

/** A lone App window follows the App's own header, not the desktop corner. */
export const AppPlacement = () => (
  <Toasts title="App window" items={[live(withRef)]} placement="app" />
);

export const MenuEmpty = () => (
  <Menu title="Menu, empty" entries={[]} unread={0} dotTone={null} />
);

export const MenuThree = () => (
  <Menu
    title="Menu, three rows"
    entries={[
      entry(tones[3] ?? withRef, 1, { unread: true }),
      entry(actions[1] ?? withRef, 12, { unread: true }),
      entry(tones[0] ?? withRef, 190, { resolved: true }),
    ]}
    unread={2}
    dotTone="error"
  />
);

export const MenuFifty = () => (
  <Menu
    title="Menu, fifty rows"
    entries={manyEntries(50)}
    unread={3}
    dotTone="warning"
    busy
  />
);

/** The bell with its tray closed: an unread dot, no number. */
export const BellUnread = () => (
  <Menu
    title="Bell"
    entries={manyEntries(3)}
    unread={3}
    dotTone="error"
    defaultOpen={false}
  />
);

/** The desktop's own menu: two desktop notices and one an App sent, named. */
export const DesktopMenu = () => (
  <Stage title="Desktop menu">
    <div className="caps-notice-story-bar">
      <span>Desktop</span>
      <NoticeMenu
        entries={desktopEntries}
        unread={3}
        dotTone="error"
        busy={false}
        now={now}
        showSource
        defaultOpen
        onOpenChange={() => undefined}
        onAction={() => undefined}
        onClear={() => undefined}
      />
    </div>
  </Stage>
);

/** An App window holds its bell in its status bar; the tray opens above it, inside the window. */
export const AppWindowBell = () => {
  const [open, setOpen] = useState(true);
  const bell = useRef<HTMLButtonElement>(null);
  const rows = inkcapEntries;
  return (
    <Stage title="App window, bell open">
      <div className="caps-notice-story-window">
        <p className="caps-notice-story-body">Inkcap</p>
        <PopoverAnchor>
          <NoticeTray
            side="top"
            entries={rows}
            now={now}
            open={open}
            onOpenChange={setOpen}
            triggerRef={bell}
            onAction={() => undefined}
            onClear={() => undefined}
          />
          <AppStatusBar
            end={
              <NoticeBell
                ref={bell}
                unread={2}
                dotTone="error"
                busy={false}
                aria-expanded={open}
                onClick={() => {
                  setOpen(!open);
                }}
              />
            }
          >
            <AppStatusItem>2 documents</AppStatusItem>
          </AppStatusBar>
        </PopoverAnchor>
      </div>
    </Stage>
  );
};

/** One row expanded in place to its full cause and reference; the rows stay 32px. */
export const MenuExpanded = () => (
  <Stage title="Desktop menu, row expanded">
    <div className="caps-notice-story-bar">
      <span>Desktop</span>
      <NoticeMenu
        entries={desktopEntries}
        unread={3}
        dotTone="error"
        busy={false}
        now={now}
        showSource
        defaultOpen
        defaultExpandedId="d3"
        onOpenChange={() => undefined}
        onAction={() => undefined}
        onClear={() => undefined}
      />
    </div>
  </Stage>
);

export const AppWindowExpanded = () => {
  const [open, setOpen] = useState(true);
  const bell = useRef<HTMLButtonElement>(null);
  return (
    <Stage title="App window, row expanded">
      <div className="caps-notice-story-window">
        <p className="caps-notice-story-body">Inkcap</p>
        <PopoverAnchor>
          <NoticeTray
            side="top"
            entries={inkcapEntries}
            now={now}
            open={open}
            onOpenChange={setOpen}
            triggerRef={bell}
            defaultExpandedId="i1"
            onAction={() => undefined}
            onClear={() => undefined}
          />
          <AppStatusBar
            end={
              <NoticeBell
                ref={bell}
                unread={2}
                dotTone="error"
                busy={false}
                aria-expanded={open}
                onClick={() => {
                  setOpen(!open);
                }}
              />
            }
          >
            <AppStatusItem>2 documents</AppStatusItem>
          </AppStatusBar>
        </PopoverAnchor>
      </div>
    </Stage>
  );
};

/** An App's toast appears inside its window, not on the page. */
export const AppToast = () => {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState<readonly NoticeLive[]>([live(withRef)]);
  return (
    <Stage title="App window, toast">
      <div ref={setLayer} className="caps-notice-story-window">
        <p className="caps-notice-story-body">Inkcap</p>
        <OverlayRoot
          containers={{
            popover: layer,
            dialog: layer,
            toast: layer,
            tooltip: layer,
          }}
        >
          <NoticeToaster
            live={open}
            placement="app"
            onAction={() => undefined}
            onDismiss={(id) => {
              setOpen((current) => current.filter((item) => item.id !== id));
            }}
          />
        </OverlayRoot>
      </div>
    </Stage>
  );
};
