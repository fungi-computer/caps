import { useAppHeaderRef } from "./app-header.js";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Columns2,
  Maximize2,
  Minimize2,
  Minus,
  PanelsTopLeft,
  X,
} from "lucide-react";
import {
  forwardRef,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { WindowView, WindowViewsPresentation } from "./window-views.js";
import {
  renderWindowViews,
  windowViewIconsWidth,
} from "./window-view-control.js";
export { WindowViews } from "./window-views.js";
export type {
  WindowView,
  WindowViewsProps,
  WindowViewsPresentation,
} from "./window-views.js";
import { cn } from "../lib/cn.js";
import { IconButton } from "./icon-button.js";
import {
  WindowCommands,
  WindowCrumbs,
  WindowStatuses,
  type WindowStatus,
  type WindowCommand,
  type WindowCrumb,
} from "./window-crumbs.js";

export type {
  WindowCommand,
  WindowCrumb,
  WindowStatus,
} from "./window-crumbs.js";

export { WindowMenuItems } from "./window-crumbs.js";

/** Window presentation only. The host owns geometry, focus order and lifecycle. */
export type WindowFrameProps = HTMLAttributes<HTMLElement> & {
  active?: boolean;
  floating?: boolean;
  /** Shrink a floating panel to its contents, up to the host's max-height. */
  fitContent?: boolean;
};

/** A clipped, rounded shell for either a tiled or floating application. */
export const WindowFrame = forwardRef<HTMLElement, WindowFrameProps>(
  function WindowFrame(
    {
      active = false,
      floating = false,
      fitContent = false,
      className,
      ...props
    },
    ref,
  ) {
    return (
      <section
        {...props}
        ref={ref}
        className={cn("caps-window", className)}
        data-active={active}
        data-floating={floating}
        data-fit-content={fitContent}
      />
    );
  },
);

/** Decorative snap destination. Geometry and visibility belong to the layout owner. */
export function WindowSnapPreview({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      aria-hidden="true"
      className={cn("caps-window-snap-preview", className)}
    />
  );
}

/** A host-owned request to go back inside the window's content. */
export type WindowBackAction = {
  /** Accessible name, e.g. "Back in Games". */
  label: string;
  /** Request going back; the host owns the history and the outcome. */
  onBack: () => void;
  /** Tooltip text, e.g. the keyboard route to the same action. */
  hint?: string;
  /** Shown but inert while there is nothing to go back to. */
  disabled?: boolean;
};

/** A host-owned request to go forward inside the window's content. */
export type WindowForwardAction = {
  /** Accessible name, e.g. "Forward in Games". */
  label: string;
  /** Request going forward; the host owns the history and the outcome. */
  onForward: () => void;
  /** Tooltip text, e.g. the keyboard route to the same action. */
  hint?: string;
  /** Shown but inert while there is nothing to go forward to. */
  disabled?: boolean;
};

/** Supply handleProps only when the title is an interactive layout handle. */
export type WindowHeaderProps = Omit<
  HTMLAttributes<HTMLElement>,
  "title" | "children"
> & {
  title: string;
  views?: readonly WindowView[];
  view?: string;
  /** Select a sibling view in the hosted App. */
  onView?: (id: string) => void;
  /** Existing footer slot; secondary commands and status move here first. */
  overflowContainer?: HTMLElement | null;
  /** Where the content is now, shown after the title and truncated first. */
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  /** Present only for content that keeps a history; disabled at its start. */
  back?: WindowBackAction;
  /** Present with `back`; disabled while there is nothing to go forward to. */
  forward?: WindowForwardAction;
  /**
   * The content's path, shown in place of the title and subtitle. The last
   * crumb is the current place; earlier ones are links, and a crumb with
   * siblings is a switcher.
   */
  crumbs?: readonly WindowCrumb[];
  /** Selected crumb, or the sibling chosen from a switcher crumb. */
  onCrumb?: (crumbId: string, siblingId?: string) => void;
  /** Quiet facts about the view, such as "Valid" or "Saved", with beads. */
  status?: readonly WindowStatus[];
  /** The view's own commands, as buttons before the window controls. */
  primary?: readonly WindowCommand[];
  /** Less common commands, behind a ⋯ menu. */
  menu?: readonly WindowCommand[];
  /** A primary or menu command the person used, by its id. */
  onAction?: (id: string) => void;
  /** Where header menus open; the host's popover layer. */
  popover?: HTMLElement | null;
  /** `compact` is a 28px tiled bar; every header stays at most 32px. */
  density?: "regular" | "compact";
  handleProps?: Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "children" | "type"
  >;
};

/** The handle, Back, Forward and actions are siblings, so presses never start a drag. */
export function WindowHeader({
  title,
  views,
  view,
  onView,
  overflowContainer,
  subtitle,
  icon,
  actions,
  back,
  forward,
  crumbs,
  onCrumb,
  primary,
  menu,
  status,
  onAction,
  popover,
  density = "regular",
  handleProps,
  className,
  ...props
}: WindowHeaderProps) {
  const header = useRef<HTMLElement | null>(null);
  const appHeader = useAppHeaderRef();
  const headerRef = useCallback(
    (element: HTMLElement | null) => {
      header.current = element;
      appHeader(element);
    },
    [appHeader],
  );
  const secondary = useRef<HTMLDivElement>(null);
  const trail = crumbs !== undefined && crumbs.length > 0;
  const [spill, setSpill] = useState(false);
  const [presentation, setPresentation] =
    useState<Exclude<WindowViewsPresentation, "auto">>("labels");
  useLayoutEffect(() => {
    const node = header.current;
    if (!node || !views?.length) return;
    let children: NodeListOf<Element>;
    const measure = () => {
      const labelWidth =
        node.querySelector<HTMLElement>("[data-view-measure]")?.offsetWidth ??
        0;
      const style = getComputedStyle(node);
      // The title retains a 64px drag handle. Gaps and padding are measured,
      // not viewport breakpoints. The path can truncate to 64px independently
      // of the drag handle; its current flex width must not feed back into
      // presentation, or resizing to the same width gives different results.
      // Secondary controls leave before any view label.
      const gap = parseFloat(style.columnGap) || 0;
      let available =
        node.clientWidth -
        (trail ? 3 : 2) * gap -
        (trail ? 128 : 64) -
        (parseFloat(style.paddingLeft) || 0) -
        (parseFloat(style.paddingRight) || 0);
      for (const child of children)
        available -= child.getBoundingClientRect().width + gap;
      const secondaryWidth =
        secondary.current?.getBoundingClientRect().width ?? 0;
      const spill =
        !!overflowContainer && labelWidth + secondaryWidth > available;
      const room = available - (spill ? 0 : secondaryWidth);
      const presentation =
        labelWidth <= room
          ? "labels"
          : views.every((item) => item.icon) &&
              windowViewIconsWidth(node, views.length) <= room
            ? "icons"
            : "menu";
      setSpill(spill);
      setPresentation(presentation);
    };
    const observer = new ResizeObserver(measure);
    const observe = () => {
      children = node.querySelectorAll(
        ":scope > :not(.caps-window-title, .caps-window-crumbs, .caps-window-views, .caps-window-secondary)",
      );
      observer.disconnect();
      for (const child of [
        node,
        ...children,
        secondary.current,
        node.querySelector("[data-view-measure]"),
      ]) {
        if (child) observer.observe(child);
      }
      measure();
    };
    // Reconnect only when actual header controls are added or removed.
    const mutations = new MutationObserver(observe);
    mutations.observe(node, { childList: true });
    observe();
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [views, trail, overflowContainer]);
  const secondaryContent = (
    <div ref={secondary} className="caps-window-secondary">
      {status ? <WindowStatuses status={status} /> : null}
      <WindowCommands menu={menu} popover={popover} onAction={onAction} />
    </div>
  );
  const label = subtitle ? `${title} · ${subtitle}` : title;
  const content = trail ? null : (
    <>
      {icon && (
        <span className="caps-window-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="caps-window-name">{title}</span>
      {subtitle && (
        <span className="caps-window-subtitle">
          <span aria-hidden="true">·</span> {subtitle}
        </span>
      )}
    </>
  );
  return (
    <header
      {...props}
      ref={headerRef}
      data-caps-bar
      className={cn("caps-window-header", className)}
      data-density={density}
    >
      {back && (
        <IconButton
          className="caps-window-back"
          aria-label={back.label}
          title={back.hint ?? back.label}
          icon={<ArrowLeft />}
          onClick={back.onBack}
          disabled={back.disabled}
        />
      )}
      {forward && (
        <IconButton
          className="caps-window-forward"
          aria-label={forward.label}
          title={forward.hint ?? forward.label}
          icon={<ArrowRight />}
          onClick={forward.onForward}
          disabled={forward.disabled}
        />
      )}
      {trail ? (
        <>
          {icon && (
            <span className="caps-window-icon" aria-hidden="true">
              {icon}
            </span>
          )}
          <WindowCrumbs crumbs={crumbs} popover={popover} onCrumb={onCrumb} />
        </>
      ) : null}
      {handleProps ? (
        <button
          {...handleProps}
          type="button"
          data-caps-window-handle
          className={cn("caps-window-title", handleProps.className)}
          title={handleProps.title ?? label}
          {...(trail ? { "aria-label": label } : {})}
        >
          {content}
        </button>
      ) : (
        <div
          className="caps-window-title"
          title={label}
          {...(trail ? { "aria-hidden": true } : {})}
        >
          {content}
        </div>
      )}
      {views?.length && view !== undefined && onView ? (
        <>
          {renderWindowViews(
            { items: views, value: view, onChange: onView, popover },
            presentation,
          )}
          <WindowCommands
            primary={primary}
            popover={popover}
            onAction={onAction}
          />
          {spill && overflowContainer
            ? createPortal(secondaryContent, overflowContainer)
            : secondaryContent}
        </>
      ) : (
        <>
          {status ? <WindowStatuses status={status} /> : null}
          <WindowCommands
            primary={primary}
            menu={menu}
            popover={popover}
            onAction={onAction}
          />
        </>
      )}
      {actions ? <div className="caps-window-controls">{actions}</div> : null}
    </header>
  );
}

/** Available callbacks determine available controls; no inert placeholder actions. */
export type WindowActionsProps = {
  title: string;
  floating?: boolean;
  maximized?: boolean;
  /** Request making this window the main tiled window. */
  onPromote?: () => void;
  /** Request switching between floating and tiled placement. */
  onToggleFloating?: () => void;
  /** Request toggling maximized presentation. */
  onToggleMaximize?: () => void;
  /** Request minimizing; the caller owns window visibility. */
  onMinimize?: () => void;
  /** Request closing; the caller owns disposal and removal. */
  onClose?: () => void;
  /** Select a compact game panel for reading on a narrow screen. */
  onSelect?: () => void;
};

/** Consistent icons, ordering and accessible names for host-owned commands. */
export function WindowActions({
  title,
  floating = false,
  maximized = false,
  onPromote,
  onToggleFloating,
  onToggleMaximize,
  onMinimize,
  onClose,
  onSelect,
}: WindowActionsProps) {
  return (
    <div
      className="caps-window-actions"
      role="group"
      aria-label={`${title} window actions`}
    >
      {onSelect && (
        <IconButton
          aria-label={`Show ${title}`}
          title={`Show ${title}`}
          icon={<Maximize2 />}
          onClick={onSelect}
        />
      )}
      {onPromote && (
        <IconButton
          aria-label={`Make ${title} main`}
          title="Make main"
          icon={<ArrowUpRight />}
          onClick={onPromote}
        />
      )}
      {onToggleFloating && (
        <IconButton
          aria-label={`${floating ? "Tile" : "Float"} ${title}`}
          title={floating ? "Tile" : "Float"}
          icon={floating ? <Columns2 /> : <PanelsTopLeft />}
          onClick={onToggleFloating}
        />
      )}
      {onToggleMaximize && (
        <IconButton
          aria-label={`${maximized ? "Restore" : "Zoom"} ${title}`}
          title={maximized ? "Restore" : "Zoom"}
          icon={maximized ? <Minimize2 /> : <Maximize2 />}
          onClick={onToggleMaximize}
        />
      )}
      {onMinimize && (
        <IconButton
          aria-label={`Minimize ${title}`}
          title="Minimize"
          icon={<Minus />}
          onClick={onMinimize}
        />
      )}
      {onClose && (
        <IconButton
          aria-label={`Close ${title}`}
          title="Close"
          tone="destructive"
          icon={<X />}
          onClick={onClose}
        />
      )}
    </div>
  );
}

/** The scrolling region stays inside the shell, beneath a stationary title bar. */
export const WindowBody = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function WindowBody({ className, ...props }, ref) {
  return (
    <div {...props} ref={ref} className={cn("caps-window-body", className)} />
  );
});

/** Reading rhythm for compact game-window blocks and action keys. */
export const GameWindowContent = forwardRef<
  HTMLDivElement,
  HTMLAttributes<HTMLDivElement>
>(function GameWindowContent({ className, ...props }, ref) {
  return (
    <div
      {...props}
      ref={ref}
      className={cn("caps-game-window-content", className)}
    />
  );
});
