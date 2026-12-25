import { Menu as BaseMenu } from "@base-ui/react/menu";
import * as React from "react";
import {
  createContext,
  forwardRef,
  useContext,
  useCallback,
  useImperativeHandle,
  useRef,
} from "react";

import { cn, resolveClassName } from "../lib/cn.js";
import { useGlide } from "../lib/glide.js";
import { useOverlayRoot, useOverlayDismiss } from "./overlay-root.js";

/** Details supplied to a DropdownMenu open-change callback. */
export type DropdownMenuChangeDetails = BaseMenu.Root.ChangeEventDetails;
/** Supported DropdownMenuChangeReason values. */
export type DropdownMenuChangeReason = BaseMenu.Root.ChangeEventReason;
/** Supported DropdownMenuInteractionOwner values. */
export type DropdownMenuInteractionOwner = "host" | "local";

type MenuContextValue = {
  actionsRef: React.RefObject<BaseMenu.Root.Actions | null>;
  interactionOwner: DropdownMenuInteractionOwner;
};

const MenuContext = createContext<MenuContextValue | null>(null);
/** Props accepted by DropdownMenu. */
export type DropdownMenuProps<Payload = unknown> =
  BaseMenu.Root.Props<Payload> & {
    interactionOwner?: DropdownMenuInteractionOwner;
  };

/** A menu controller with explicit controlled or uncontrolled open state. */
export function DropdownMenu<Payload = unknown>({
  actionsRef: suppliedActionsRef,
  children,
  interactionOwner = "local",
  onOpenChange,
  ...props
}: DropdownMenuProps<Payload>) {
  const internalActionsRef = useRef<BaseMenu.Root.Actions>(null);
  const actionsRef = suppliedActionsRef ?? internalActionsRef;
  useOverlayDismiss(() => actionsRef.current?.close());
  return (
    <MenuContext.Provider value={{ actionsRef, interactionOwner }}>
      <BaseMenu.Root
        {...props}
        actionsRef={actionsRef}
        onOpenChange={(next, details) => {
          if (
            interactionOwner === "host" &&
            !next &&
            details.reason === "escape-key"
          ) {
            details.cancel();
            details.allowPropagation();
            return;
          }
          onOpenChange?.(next, details);
        }}
      >
        {children}
      </BaseMenu.Root>
    </MenuContext.Provider>
  );
}

/** Access the nearest DropdownMenu close operation. */
export function useDropdownMenu() {
  const menu = useMenu();
  return {
    /** Close the nearest menu, if it is mounted. */
    close: () => menu.actionsRef.current?.close(),
  };
}
function useMenu() {
  const value = useContext(MenuContext);
  if (!value)
    throw new Error("DropdownMenu parts must be used inside <DropdownMenu>");
  return value;
}

/** The trigger control for a DropdownMenu. */
export const DropdownMenuTrigger = forwardRef<
  HTMLButtonElement,
  BaseMenu.Trigger.Props
>(function DropdownMenuTrigger(
  { className, render, type = "button", ...props },
  ref,
) {
  return (
    <BaseMenu.Trigger
      {...props}
      className={(state) =>
        cn("btn caps-dropdown-trigger", resolveClassName(className, state))
      }
      ref={ref}
      render={render}
      type={type}
    />
  );
});

/** Shell popover destination, with Base UI container and mount lifetime overrides. */
export const DropdownMenuPortal = forwardRef<
  HTMLDivElement,
  BaseMenu.Portal.Props
>(function DropdownMenuPortal({ container, className, ...props }, ref) {
  const root = useOverlayRoot("popover");
  if (container == null && root === null) return null;
  // The destination may be a flex/grid content pane. Its portal shell must
  // not become a layout item (and add a gap); the positioner owns the box.
  return (
    <BaseMenu.Portal
      {...props}
      className={(state) => cn("contents", resolveClassName(className, state))}
      container={container ?? root}
      ref={ref}
    />
  );
});

/**
 * Base UI owns placement; a shell's popover root supplies its collision
 * boundary. The positioner sits on the popover layer, so a menu portaled into
 * an App's own document paints over that App's raised content (a sticky
 * header) instead of under it.
 */
export const DropdownMenuPositioner = forwardRef<
  HTMLDivElement,
  BaseMenu.Positioner.Props
>(function DropdownMenuPositioner(
  { className, collisionBoundary, ...props },
  ref,
) {
  const root = useOverlayRoot("popover");
  return (
    <BaseMenu.Positioner
      {...props}
      className={(state) =>
        cn("z-(--stipe-layer-popover)", resolveClassName(className, state))
      }
      collisionBoundary={
        collisionBoundary ?? (root && root !== document.body ? root : undefined)
      }
      ref={ref}
    />
  );
});

type FinalFocus = NonNullable<BaseMenu.Popup.Props["finalFocus"]>;

/**
 * Base UI obeys a caller's own `finalFocus` even after focus has moved on, and
 * asks only once the menu has faded out. A menu opened meanwhile would lose the
 * focus and close, so the caller decides only while nothing else holds it.
 */
const unlessFocusMoved = (
  finalFocus: FinalFocus,
  popup: React.RefObject<HTMLElement | null>,
): FinalFocus => {
  if (finalFocus === true || finalFocus === false) return finalFocus;
  return (closedBy) => {
    const active = document.activeElement;
    const moved =
      active !== null &&
      active !== document.body &&
      popup.current?.contains(active) !== true;
    if (moved) return false;
    return finalFocus instanceof Function
      ? finalFocus(closedBy)
      : finalFocus.current;
  };
};

/** The styled popup for caller-composed menu placement and portal ownership. */
export const DropdownMenuPopup = forwardRef<
  HTMLDivElement,
  BaseMenu.Popup.Props
>(function DropdownMenuPopup({ className, finalFocus, ...props }, ref) {
  const { interactionOwner } = useMenu();
  const popup = useRef<HTMLDivElement | null>(null);
  useImperativeHandle<HTMLDivElement | null, HTMLDivElement | null>(
    ref,
    () => popup.current,
  );
  const glide = useGlide(".caps-dropdown-item[data-highlighted]");
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      popup.current = node;
      glide(node);
    },
    [glide],
  );
  return (
    <BaseMenu.Popup
      {...props}
      className={(state) =>
        cn(
          // Never wider than the room beside its trigger, so a long label is
          // cut on screen instead of pushing the menu past the edge.
          "caps-dropdown-popup min-w-40 max-w-(--available-width) rounded-box border border-base-300 bg-base-100 p-xs shadow-lg outline-none",
          resolveClassName(className, state),
        )
      }
      finalFocus={
        interactionOwner !== "host" &&
        unlessFocusMoved(finalFocus ?? true, popup)
      }
      ref={attach}
    />
  );
});

/** Props accepted by DropdownMenuContent. */
export type DropdownMenuContentProps = BaseMenu.Popup.Props &
  Pick<BaseMenu.Portal.Props, "container" | "keepMounted"> &
  Pick<
    BaseMenu.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >;
/** The positioned content region for a DropdownMenu. */
export const DropdownMenuContent = forwardRef<
  HTMLDivElement,
  DropdownMenuContentProps
>(function DropdownMenuContent(
  {
    align = "end",
    alignOffset,
    children,
    container,
    keepMounted,
    side = "bottom",
    sideOffset = 4,
    ...props
  },
  ref,
) {
  return (
    <DropdownMenuPortal container={container} keepMounted={keepMounted}>
      <DropdownMenuPositioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
      >
        <DropdownMenuPopup {...props} ref={ref}>
          {children}
        </DropdownMenuPopup>
      </DropdownMenuPositioner>
    </DropdownMenuPortal>
  );
});

// A row is 32px with a mouse; touch-targets.css grows it to 44px under
// `pointer: coarse` only.
const itemClasses =
  "caps-dropdown-item flex min-h-2xl w-full items-center gap-sm rounded-field px-md py-xs text-left text-sm outline-none transition-colors hover:bg-base-200 focus-visible:bg-base-200 aria-[current=page]:bg-base-200 aria-[current=page]:font-semibold disabled:cursor-not-allowed disabled:text-base-content/40 data-disabled:cursor-not-allowed data-disabled:text-base-content/40";
/** Props accepted by DropdownMenuItem. */
export type DropdownMenuItemProps = Omit<BaseMenu.Item.Props, "onSelect"> & {
  /** Called when this item is selected. */
  onSelect?: (event: React.SyntheticEvent<HTMLDivElement>) => void;
  variant?: "default" | "destructive";
};
/** An actionable item in a DropdownMenu. */
export const DropdownMenuItem = forwardRef<HTMLElement, DropdownMenuItemProps>(
  function DropdownMenuItem(
    { className, onClick, onSelect, variant = "default", ...props },
    ref,
  ) {
    return (
      <BaseMenu.Item
        {...props}
        className={(state) =>
          cn(
            itemClasses,
            variant === "destructive" &&
              "text-error hover:bg-error hover:text-error-content focus-visible:bg-error focus-visible:text-error-content",
            resolveClassName(className, state),
          )
        }
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) onSelect?.(event);
        }}
        ref={ref}
      />
    );
  },
);

/** Props accepted by DropdownMenuCheckboxItem. */
export type DropdownMenuCheckboxItemProps = Omit<
  BaseMenu.CheckboxItem.Props,
  "onSelect"
> &
  Pick<DropdownMenuItemProps, "onSelect">;
/** A checkable item in a DropdownMenu. */
export const DropdownMenuCheckboxItem = forwardRef<
  HTMLElement,
  DropdownMenuCheckboxItemProps
>(function DropdownMenuCheckboxItem(
  { children, className, onClick, onSelect, ...props },
  ref,
) {
  return (
    <BaseMenu.CheckboxItem
      {...props}
      className={(state) => cn(itemClasses, resolveClassName(className, state))}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) onSelect?.(event);
      }}
      ref={ref}
    >
      {/* One line, cut with an ellipsis: give the item a `title` so a cut
          name shows whole on hover. */}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <BaseMenu.CheckboxItemIndicator aria-hidden="true" className="shrink-0">
        ✓
      </BaseMenu.CheckboxItemIndicator>
    </BaseMenu.CheckboxItem>
  );
});

/** A set of radio items in a DropdownMenu, of which one is chosen. */
export const DropdownMenuRadioGroup = BaseMenu.RadioGroup;

/** Props accepted by DropdownMenuRadioItem. */
export type DropdownMenuRadioItemProps = Omit<
  BaseMenu.RadioItem.Props,
  "onSelect"
> &
  Pick<DropdownMenuItemProps, "onSelect">;
/**
 * One choice in a DropdownMenuRadioGroup: choosing one of many, such as which
 * open file to show, where a checkbox item would mean an independent toggle.
 */
export const DropdownMenuRadioItem = forwardRef<
  HTMLElement,
  DropdownMenuRadioItemProps
>(function DropdownMenuRadioItem(
  { children, className, onClick, onSelect, ...props },
  ref,
) {
  return (
    <BaseMenu.RadioItem
      {...props}
      className={(state) => cn(itemClasses, resolveClassName(className, state))}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) onSelect?.(event);
      }}
      ref={ref}
    >
      {/* One line, cut with an ellipsis: give the item a `title` so a cut
          name shows whole on hover. */}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <BaseMenu.RadioItemIndicator aria-hidden="true" className="shrink-0">
        ✓
      </BaseMenu.RadioItemIndicator>
    </BaseMenu.RadioItem>
  );
});

/** A visual separator in a DropdownMenu. */
export const DropdownMenuSeparator = forwardRef<
  HTMLDivElement,
  BaseMenu.Separator.Props
>(function DropdownMenuSeparator({ className, ...props }, ref) {
  return (
    <BaseMenu.Separator
      {...props}
      className={(state) =>
        cn("my-xs h-px bg-base-300", resolveClassName(className, state))
      }
      ref={ref}
    />
  );
});

/** A named set of related items; pair it with a DropdownMenuLabel. */
export const DropdownMenuGroup = BaseMenu.Group;

/** The visible name of a DropdownMenuGroup, announced with its items. */
export const DropdownMenuLabel = forwardRef<
  HTMLDivElement,
  BaseMenu.GroupLabel.Props
>(function DropdownMenuLabel({ className, ...props }, ref) {
  return (
    <BaseMenu.GroupLabel
      {...props}
      className={(state) =>
        cn(
          "px-md pb-xs pt-sm text-xs font-semibold text-base-content/60",
          resolveClassName(className, state),
        )
      }
      ref={ref}
    />
  );
});
