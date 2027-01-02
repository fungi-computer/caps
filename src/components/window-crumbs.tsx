import { ChevronDown, Ellipsis, FolderTree, Play, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button.js";
import { Status, type StatusTone } from "./status.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu.js";
import { IconButton } from "./icon-button.js";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.js";

/** One place in the content's path; `siblings` makes it a switcher. */
export type WindowCrumb = {
  id: string;
  label: string;
  /** Other places at this level, offered by a ▾ switcher on the crumb. */
  siblings?: readonly { id: string; label: string }[];
};

/** A command that makes something new, which a title bar leads with "+". */
const MAKES_NEW = /^(?:new|add)\b/iu;
/** A main command that states its price, such as "Render final $1.34". */
const SPENDS = /\$\d/u;

/**
 * A command the content offers in the header; the content owns its effect.
 * The title bar draws every command without a face, save one: the main command
 * that spends money, which says its price, is filled. Any other filled button
 * goes in the view's own body.
 */
export type WindowCommand = {
  id: string;
  label: string;
  /** Render a supported glyph alone; label remains the accessible name. */
  icon?: "play" | "folder";
  /** The view's one main command: heavier, inside a hairline. */
  variant?: "primary";
  /** State of the resource controlled by this command. */
  statusTone?: Extract<
    StatusTone,
    "neutral" | "info" | "warning" | "success" | "error"
  >;
  /** A menu item that removes or discards something. */
  tone?: "destructive";
  disabled?: boolean;
  /** Whether what this command opens inside the content is open. */
  expanded?: boolean;
  /** Plain-language reason for an unavailable command. */
  hint?: string;
};

/** A quiet fact about the view: muted text led by the Caps status bead. */
export type WindowStatus = {
  id: string;
  label: string;
  /** Hide only the visible label, retaining it for assistive technology. */
  presentation?: "bead";
  tone?: Extract<
    StatusTone,
    "neutral" | "info" | "warning" | "success" | "error"
  >;
};

/** The longest path shown whole; longer paths fold the middle into "…". */
const CRUMBS_SHOWN = 4;

function Separator() {
  return (
    <span className="caps-window-crumb-separator" aria-hidden="true">
      ›
    </span>
  );
}

function Crumb({
  crumb,
  current,
  popover,
  onCrumb,
}: {
  crumb: WindowCrumb;
  current: boolean;
  popover?: HTMLElement | null | undefined;
  onCrumb?: ((crumbId: string, siblingId?: string) => void) | undefined;
}) {
  const label = <span className="caps-window-crumb-label">{crumb.label}</span>;
  const common = {
    "data-caps-window-crumb": crumb.id,
    "aria-current": current ? ("page" as const) : undefined,
  };
  if (crumb.siblings?.length) {
    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          {...common}
          className="caps-window-crumb shrink"
          render={<Button size="xs" variant="ghost" />}
          aria-label={`${crumb.label}, switch`}
        >
          {label}
          <ChevronDown aria-hidden="true" className="size-3" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" container={popover}>
          {crumb.siblings.map((sibling) => (
            <DropdownMenuItem
              key={sibling.id}
              onSelect={() => {
                onCrumb?.(crumb.id, sibling.id);
              }}
            >
              {sibling.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  if (current || onCrumb === undefined)
    return (
      <span {...common} className="caps-window-crumb">
        {label}
      </span>
    );
  return (
    <Button
      {...common}
      size="xs"
      variant="ghost"
      className="caps-window-crumb shrink"
      onClick={() => {
        onCrumb(crumb.id);
      }}
    >
      {label}
    </Button>
  );
}

/** The path as a trail; on a phone only `‹ parent › current` remain. */
export function WindowCrumbs({
  crumbs,
  popover,
  onCrumb,
}: {
  crumbs: readonly WindowCrumb[];
  popover?: HTMLElement | null | undefined;
  onCrumb?: ((crumbId: string, siblingId?: string) => void) | undefined;
}) {
  const folded = crumbs.length > CRUMBS_SHOWN;
  const head = folded ? crumbs.slice(0, 1) : crumbs.slice(0, -1);
  const middle = folded ? crumbs.slice(1, -2) : [];
  const tail = folded ? crumbs.slice(-2) : crumbs.slice(-1);
  const last = crumbs.at(-1);
  const parts: ReactNode[] = [];
  const add = (crumb: WindowCrumb) => {
    parts.push(
      <span
        key={crumb.id}
        className="caps-window-crumb-item"
        data-caps-crumb-position={
          crumb.id === last?.id
            ? "current"
            : crumb.id === crumbs.at(-2)?.id
              ? "parent"
              : "ancestor"
        }
      >
        {parts.length > 0 ? <Separator /> : null}
        <Crumb
          crumb={crumb}
          current={crumb.id === last?.id}
          popover={popover}
          onCrumb={onCrumb}
        />
      </span>,
    );
  };
  for (const crumb of head) add(crumb);
  if (middle.length > 0)
    parts.push(
      <span
        key="fold"
        className="caps-window-crumb-item"
        data-caps-crumb-position="ancestor"
      >
        <Separator />
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            className="caps-window-crumb"
            render={<Button size="xs" variant="ghost" />}
            aria-label="More of the path"
          >
            <Ellipsis aria-hidden="true" className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" container={popover}>
            {middle.map((crumb) => (
              <DropdownMenuItem
                key={crumb.id}
                onSelect={() => {
                  onCrumb?.(crumb.id);
                }}
              >
                {crumb.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </span>,
    );
  for (const crumb of tail) add(crumb);
  return (
    <nav className="caps-window-crumbs" aria-label="Path">
      {parts}
    </nav>
  );
}

/** Shared rows for window commands and radio-style sibling views. */
export function WindowMenuItems({
  items,
  value,
  onAction,
}: {
  items: readonly (Pick<WindowCommand, "id" | "label" | "disabled" | "tone"> & {
    count?: number;
  })[];
  /** Selected view id for radio rows. */
  value?: string;
  /** Deliver the selected row to its owner. */
  onAction?: ((id: string) => void) | undefined;
}) {
  const radio = value !== undefined;
  return items.map((item) => (
    <DropdownMenuItem
      key={item.id}
      disabled={item.disabled}
      role={radio ? "menuitemradio" : "menuitem"}
      aria-checked={radio ? item.id === value : undefined}
      variant={item.tone ?? "default"}
      onSelect={() => onAction?.(item.id)}
    >
      {item.count === undefined
        ? item.label
        : `${item.label} ${String(item.count)}`}
    </DropdownMenuItem>
  ));
}

function CommandButton({
  command,
  onAction,
}: {
  command: WindowCommand;
  onAction?: ((id: string) => void) | undefined;
}) {
  const makesNew = MAKES_NEW.test(command.label);
  return (
    <Button
      size="xs"
      variant="ghost"
      className="caps-window-command"
      title={command.hint ?? (makesNew ? command.label : undefined)}
      aria-expanded={command.expanded}
      data-lifecycle={command.statusTone !== undefined || undefined}
      data-makes-new={makesNew || undefined}
      data-primary={command.variant === "primary" || undefined}
      data-spends={
        (command.variant === "primary" && SPENDS.test(command.label)) ||
        undefined
      }
      style={command.hint ? { pointerEvents: "auto" } : undefined}
      disabled={command.disabled}
      onClick={() => {
        onAction?.(command.id);
      }}
    >
      {makesNew ? (
        <Plus className="caps-window-command-mark" aria-hidden="true" />
      ) : null}
      {command.statusTone ? (
        <Status size="compact" tone={command.statusTone} />
      ) : null}
      <span className="caps-window-command-label">{command.label}</span>
    </Button>
  );
}

/**
 * Primary commands as quiet buttons, the rest behind a ⋯ menu. A command
 * named "New …" or "Add …" leads with "+" and keeps only that mark in a
 * narrow window, where its label stays its accessible name and tooltip.
 */
export function WindowCommands({
  primary,
  menu,
  popover,
  onAction,
}: {
  primary?: readonly WindowCommand[] | undefined;
  menu?: readonly WindowCommand[] | undefined;
  popover?: HTMLElement | null | undefined;
  onAction?: ((id: string) => void) | undefined;
}) {
  if (!primary?.length && !menu?.length) return null;
  return (
    <div className="caps-window-commands" role="group" aria-label="Commands">
      {primary?.map((command) =>
        command.icon !== undefined ? (
          <IconButton
            key={command.id}
            className="caps-window-command"
            data-primary={command.variant === "primary" || undefined}
            icon={command.icon === "play" ? <Play /> : <FolderTree />}
            aria-label={command.label}
            aria-expanded={command.expanded}
            title={command.hint ?? command.label}
            style={command.hint ? { pointerEvents: "auto" } : undefined}
            variant="ghost"
            disabled={command.disabled}
            onClick={() => {
              onAction?.(command.id);
            }}
          />
        ) : (
          <CommandButton
            key={command.id}
            command={command}
            onAction={onAction}
          />
        ),
      )}
      {menu?.length ? (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={<IconButton icon={<Ellipsis />} aria-label="More" />}
          />
          <DropdownMenuContent align="end" container={popover}>
            <WindowMenuItems items={menu} onAction={onAction} />
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

/** Settled beads reveal their labels on hover/focus; other state stays visible. */
export function WindowStatuses({
  status,
}: {
  status: readonly WindowStatus[];
}) {
  if (status.length === 0) return null;
  return (
    <div className="caps-window-statuses" role="group" aria-label="State">
      {status.map((item) => {
        const beadOnly = item.presentation === "bead";
        const readout = (
          <Status
            key={item.id}
            data-urgent={item.tone === "error" || undefined}
            glyph="dot"
            size="compact"
            tone={item.tone ?? "neutral"}
            label={
              beadOnly ? (
                <span className="sr-only">{item.label}</span>
              ) : (
                item.label
              )
            }
            tabIndex={beadOnly ? 0 : undefined}
            title={beadOnly ? undefined : item.label}
            className="caps-window-status"
          />
        );
        return beadOnly ? (
          <Tooltip key={item.id} side="bottom">
            <TooltipTrigger asChild>{readout}</TooltipTrigger>
            <TooltipContent>{item.label}</TooltipContent>
          </Tooltip>
        ) : (
          readout
        );
      })}
    </div>
  );
}
