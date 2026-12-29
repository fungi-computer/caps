import {
  Activity,
  Bot,
  Check,
  ChevronsUpDown,
  Folder,
  Monitor,
  Plug,
  ShieldCheck,
} from "lucide-react";
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useRef,
} from "react";

import { Button } from "../components/button.js";
import { Combobox } from "../components/combobox.js";
import { CountBadge } from "../components/count-badge.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/dropdown-menu.js";
import { Separator } from "../components/separator.js";
import { Status } from "../components/status.js";
import { cn } from "../lib/cn.js";
import { stableText } from "../lib/stable-text.js";
import { useIsomorphicLayoutEffect } from "../lib/layout-effect.js";

/** Props accepted by AppStatusBar. */
export type AppStatusBarProps = HTMLAttributes<HTMLElement> & {
  /**
   * What this window is attached to: a StatusBarPicker, or a plain
   * AppStatusItem when it cannot be changed. Every App keeps it first.
   */
  attachment?: ReactNode;
  /** Readouts held at the far end, such as save state. */
  end?: ReactNode;
  /** A StatusBarGrip, always the last thing in the row. */
  grip?: ReactNode;
};

/**
 * One App window's status bar: its attachment first, then the App's own
 * readouts, with an optional far-end readout. One bar per window: 32px with a
 * mouse, with full-height targets for touch.
 * Secondary commands and status spill here before header views lose labels.
 */
export function AppStatusBar({
  attachment,
  end,
  grip,
  children,
  className,
  ...props
}: AppStatusBarProps) {
  const bar = useRef<HTMLElement>(null);
  useLeftOutReadouts(bar);
  return (
    <footer
      {...props}
      ref={bar}
      data-caps-bar
      className={cn("caps-app-status-bar", className)}
    >
      {attachment}
      {attachment !== undefined && children !== undefined ? (
        // The host's attachment ends here; the App's own items follow.
        <Separator
          orientation="vertical"
          className="caps-app-status-bar-rule"
        />
      ) : null}
      {stableText(children)}
      {end === undefined ? null : (
        <span className="caps-app-status-item caps-app-status-bar-end">
          {end}
        </span>
      )}
      {grip}
    </footer>
  );
}

/**
 * The window's resize grip: a small diagonal mark at the bar's far corner.
 * The host spreads its pointer props onto it and owns the geometry; the
 * button takes the arrow keys through the host, so it stays focusable.
 */
export const StatusBarGrip = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "type">
>(function StatusBarGrip({ className, ...props }, ref) {
  return (
    <button
      aria-label="Resize window"
      {...props}
      ref={ref}
      type="button"
      className={cn("caps-app-status-bar-grip", className)}
    >
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 12 12"
        width="12"
        height="12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
      >
        <path d="M11 9 9 11M11 5 5 11M11 1 1 11" />
      </svg>
    </button>
  );
});

/** One quiet status readout. */
export function AppStatusItem({
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  return <span {...props} className={cn("caps-app-status-item", className)} />;
}

/** A readout's words, shortened with an ellipsis when the bar is tight. */
export function AppStatusText({
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span {...props} className={cn("caps-app-status-item-text", className)} />
  );
}

/** A `0` in the bar's face is about 0.55em wide. */
const readableEms = 6 * 0.55;

/**
 * Leave out each readout squeezed under about six characters, so it gives its
 * room back. Every fit starts from all readouts present, so it cannot swing.
 */
function useLeftOutReadouts(bar: RefObject<HTMLElement | null>) {
  useIsomorphicLayoutEffect(() => {
    const element = bar.current;
    if (!element || !("ResizeObserver" in globalThis)) return;
    const fit = () => {
      const texts = [
        ...element.querySelectorAll<HTMLElement>(".caps-app-status-item-text"),
      ];
      for (const text of texts)
        text.closest(".caps-app-status-item")?.removeAttribute("data-left-out");
      const cramped = texts.filter(
        (text) =>
          text.scrollWidth > text.clientWidth &&
          text.clientWidth <
            readableEms * Number.parseFloat(getComputedStyle(text).fontSize),
      );
      for (const text of cramped)
        text
          .closest(".caps-app-status-item")
          ?.setAttribute("data-left-out", "");
    };
    const resized = new ResizeObserver(fit);
    resized.observe(element);
    const changed = new MutationObserver(fit);
    changed.observe(element, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    fit();
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [bar]);
}

/** One choice a status bar picker offers. */
export type StatusBarPickerOption = Readonly<{ id: string; label: string }>;

/** Props accepted by StatusBarPicker. */
export type StatusBarPickerProps = {
  /** What is picked, e.g. "Computer"; the trigger is named "<noun>: <label>". */
  noun: string;
  /** The plural used for searching, e.g. "Computers". */
  pluralNoun: string;
  /** The picked thing's mark, shown before its label. */
  icon: ReactNode;
  options: readonly StatusBarPickerOption[];
  /** The selected option id; `null` when nothing is attached. */
  value: string | null;
  /** Called with a different option's id. */
  onSelect: (id: string) => void;
  /** Shown when the list is empty, e.g. why nothing can be chosen. */
  emptyMessage?: ReactNode;
  /** The trigger's accessible name; defaults to "<noun>: <label>". */
  accessibleLabel?: string;
  disabled?: boolean;
  /** Words shown before the person makes a selection. */
  placeholder?: string;
  /** Host-owned popup visibility; omitted for the ordinary trigger-owned picker. */
  open?: boolean;
  /** Reports popup dismissal or trigger activation to the host. */
  onOpenChange?: (open: boolean) => void;
};

/**
 * The status bar's attachment picker: a quiet label that opens a searchable
 * list above the bar. Selection is a request; the caller owns the change.
 */
export function StatusBarPicker({
  noun,
  pluralNoun,
  icon,
  options,
  value,
  onSelect,
  emptyMessage,
  accessibleLabel,
  disabled = false,
  placeholder,
  open,
  onOpenChange,
}: StatusBarPickerProps) {
  const mark =
    icon ??
    (noun === "Computer" ? (
      <Monitor aria-hidden="true" />
    ) : noun === "Agent" ? (
      <Bot aria-hidden="true" />
    ) : null);
  const label =
    options.find((option) => option.id === value)?.label ??
    (value === null ? (placeholder ?? `No ${noun}`) : noun);
  return (
    <Combobox
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange === undefined ? {} : { onOpenChange })}
      aria-label={noun}
      className="caps-status-bar-picker-root"
      contentClassName="caps-status-bar-picker-list"
      emptyMessage={
        options.length === 0
          ? (emptyMessage ?? `No ${pluralNoun}`)
          : `No matching ${pluralNoun}`
      }
      getKey={(option) => option.id}
      getLabel={(option) => option.label}
      inputProps={{ "aria-label": `Search ${pluralNoun}` }}
      items={options}
      placeholder={`Search ${pluralNoun}…`}
      renderItem={(option) => (
        <span className="caps-status-bar-picker-option">
          {mark}
          {option.label}
        </span>
      )}
      trigger={
        <Button
          variant="ghost"
          size="xs"
          className="caps-status-bar-picker"
          aria-label={accessibleLabel ?? `${noun}: ${label}`}
          title={`${noun}: ${label}`}
          disabled={disabled}
        >
          {mark}
          <span className="caps-status-bar-picker-label">{label}</span>
          <ChevronsUpDown aria-hidden="true" />
        </Button>
      }
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) onSelect(next);
      }}
    />
  );
}

/** Props accepted by StatusBarChip. */
export type StatusBarChipProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children"
> & {
  /** Visible name of the item, e.g. "Ports". */
  label: ReactNode;
  /** Decorative mark before the label; on a phone the chip shows it alone. */
  icon?: ReactNode;
  /** A readout after the label, such as a CountBadge. */
  readout?: ReactNode;
  /**
   * Toggle state. `undefined` is an ordinary action; a boolean adds
   * `aria-pressed` and fills the chip while on.
   */
  pressed?: boolean;
  /**
   * Disclosure state for a chip that opens a menu or panel. A boolean adds
   * `aria-expanded` and fills the chip while open.
   */
  expanded?: boolean;
};

/**
 * One App-declared status bar control (an action, a toggle or a menu
 * trigger): a flat chip with the same quiet face as StatusBarPicker. It
 * forwards its ref and props, so a menu can render it as its trigger.
 */
export const StatusBarChip = forwardRef<HTMLButtonElement, StatusBarChipProps>(
  function StatusBarChip(
    { label, icon, readout, pressed, expanded, className, ...props },
    ref,
  ) {
    return (
      <Button
        {...props}
        ref={ref}
        variant="ghost"
        size="xs"
        className={cn("caps-status-bar-chip", className)}
        aria-pressed={pressed ?? props["aria-pressed"]}
        aria-expanded={expanded ?? props["aria-expanded"]}
      >
        {icon === undefined ? null : (
          <span className="caps-status-bar-chip-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <span className="caps-status-bar-chip-label">{label}</span>
        {stableText(readout)}
      </Button>
    );
  },
);

/** The icons an App may name for a status button. */
export type AppStatusControlIcon = "folder" | "ports" | "processes" | "access";

const controlIcons = {
  folder: <Folder aria-hidden="true" />,
  ports: <Plug aria-hidden="true" />,
  processes: <Activity aria-hidden="true" />,
  access: <ShieldCheck aria-hidden="true" />,
} satisfies Record<AppStatusControlIcon, ReactElement>;

/** The small light before a readout or a button's label. */
export type AppStatusControlTone = "neutral" | "success" | "warning" | "error";

/** One choice in a status menu. */
export type AppStatusControlOption = Readonly<{
  id: string;
  text: string;
  /**
   * Makes the option a choice, and marks whether it is the current one. An
   * option without it is an action, such as "Choose folder…" beside choices.
   */
  checked?: boolean;
  disabled?: boolean;
}>;

/** One status item an App declares as data for its host to draw. */
export type AppStatusControlItem =
  | Readonly<{
      kind: "text";
      id: string;
      text: string;
      tone?: AppStatusControlTone;
    }>
  | Readonly<{
      kind: "button";
      id: string;
      text: string;
      icon?: AppStatusControlIcon;
      /** A positive count after the label; zero is hidden. */
      count?: number;
      tone?: AppStatusControlTone;
      /** Work is under way: the light pulses. */
      busy?: boolean;
      title?: string;
      disabled?: boolean;
      opens?: "dialog";
      expanded?: boolean;
    }>
  | Readonly<{ kind: "toggle"; id: string; text: string; pressed: boolean }>
  | Readonly<{
      kind: "picker";
      id: string;
      text: string;
      plural: string;
      value: string | null;
      placeholder: string;
      disabled?: boolean;
      options: readonly Readonly<{ id: string; text: string }>[];
    }>
  | Readonly<{
      kind: "menu";
      id: string;
      text: string;
      count?: number;
      title?: string;
      options: readonly AppStatusControlOption[];
    }>;

/** Props accepted by AppStatusControl. */
export type AppStatusControlProps = {
  item: AppStatusControlItem;
  /** Where a menu's popup is mounted. */
  container: HTMLElement | null;
  /** The person used the item: its key, and the option a menu's choice names. */
  onUse: (key: HTMLElement | null, optionId?: string) => void;
  /** A menu opened; the host may close its other popups. */
  onMenuOpen?: () => void;
};

/** Draw one App-declared status item as a flat readout, chip or menu. */
export function AppStatusControl({
  item,
  container,
  onUse,
  onMenuOpen,
}: AppStatusControlProps) {
  const count =
    (item.kind === "button" || item.kind === "menu") &&
    item.count !== undefined &&
    item.count > 0 ? (
      <CountBadge count={item.count} />
    ) : null;
  switch (item.kind) {
    case "text":
      return item.tone === undefined ? (
        <AppStatusItem role="status">
          <AppStatusText>{item.text}</AppStatusText>
        </AppStatusItem>
      ) : (
        <Status size="compact" tone={item.tone} label={item.text} />
      );
    case "button": {
      const light =
        item.tone !== undefined || item.busy === true ? (
          <Status
            size="compact"
            aria-hidden="true"
            tone={item.tone ?? "accent"}
            motion={item.busy === true ? "pulse" : "none"}
          />
        ) : undefined;
      return (
        <StatusBarChip
          label={item.text}
          icon={
            item.icon === undefined && light === undefined ? undefined : (
              <>
                {item.icon === undefined ? null : controlIcons[item.icon]}
                {light}
              </>
            )
          }
          readout={count}
          title={item.title ?? item.text}
          disabled={item.disabled}
          aria-haspopup={item.opens}
          {...(item.expanded === undefined ? {} : { expanded: item.expanded })}
          onClick={(event) => {
            onUse(event.currentTarget);
          }}
        />
      );
    }
    case "toggle":
      return (
        <StatusBarChip
          label={item.text}
          pressed={item.pressed}
          onClick={() => {
            onUse(null);
          }}
        />
      );
    case "picker":
      return (
        <StatusBarPicker
          noun={item.text}
          pluralNoun={item.plural}
          icon={null}
          value={item.value}
          placeholder={item.placeholder}
          options={item.options.map((option) => ({
            id: option.id,
            label: option.text,
          }))}
          disabled={item.disabled === true}
          onSelect={(id) => {
            onUse(null, id);
          }}
          onOpenChange={(open) => {
            if (open) onMenuOpen?.();
          }}
        />
      );
    case "menu":
      // An App's menu is a plain chip: only the host's picker wears the
      // up-down mark, so an App can't pass a menu off as the Computer.
      return (
        <DropdownMenu
          modal={false}
          onOpenChange={(open) => {
            if (open) onMenuOpen?.();
          }}
        >
          <DropdownMenuTrigger
            render={
              <StatusBarChip
                label={item.text}
                readout={count}
                title={item.title}
              />
            }
          />
          <DropdownMenuContent container={container} align="start">
            {item.options.map((option) => (
              <DropdownMenuItem
                key={option.id}
                disabled={option.disabled}
                {...(option.checked === undefined
                  ? {}
                  : { role: "menuitemradio", "aria-checked": option.checked })}
                onSelect={() => {
                  onUse(null, option.id);
                }}
              >
                <span className="flex-1">{option.text}</span>
                {option.checked === true ? (
                  <Check aria-hidden="true" size={16} />
                ) : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      );
  }
}
