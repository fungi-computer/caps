import {
  forwardRef,
  useId,
  useCallback,
  useImperativeHandle,
  useRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { useGlide } from "../lib/glide.js";
import { useSelectableCollection } from "../components/selectable.js";

/** Caller-provided command menu item data. */
export type CommandMenuItem = {
  description?: string;
  disabled?: boolean;
  id: string;
  label: string;
  /** Key hint shown before the label, e.g. `z` in a which-key list. */
  shortcut?: string;
  /** Decorative leading visual, such as a thumbnail, shown before the label. */
  media?: ReactNode;
};

/** Props accepted by CommandMenu. */
export type CommandMenuProps = Omit<
  HTMLAttributes<HTMLUListElement>,
  "children" | "onSelect"
> & {
  items: readonly CommandMenuItem[];
  /** Called after a non-disabled item is selected. */
  onSelect: (id: string) => void;
  /** Caller-owned selected state; distinct from local keyboard focus. */
  selected?: string;
  /**
   * `end` (default) sets each description at the row's end. `inline` keeps the
   * label at its own width and starts the description right after it,
   * truncated, so long descriptions never push the row's text apart.
   */
  descriptionPlacement?: "end" | "inline";
};

/** A single-focus listbox with local navigation and caller-owned selection. */
export const CommandMenu = forwardRef<HTMLUListElement, CommandMenuProps>(
  function CommandMenu(
    {
      className,
      descriptionPlacement = "end",
      items,
      onKeyDown,
      onSelect,
      selected,
      ...props
    },
    ref,
  ) {
    const instanceId = useId();
    const list = useRef<HTMLUListElement | null>(null);
    useImperativeHandle<HTMLUListElement | null, HTMLUListElement | null>(
      ref,
      () => list.current,
    );
    const glide = useGlide('[role="option"][data-active]');
    const attach = useCallback(
      (node: HTMLUListElement | null) => {
        list.current = node;
        glide(node);
      },
      [glide],
    );
    const collection = useSelectableCollection({
      getKey: (item) => item.id,
      isDisabled: (item) => item.disabled === true,
      items,
      // The lit row is the one chosen while it is still listed, else the
      // caller's selection, else the first enabled row.
      getFallbackKey: (rows) =>
        selected !== undefined && rows.some((item) => item.id === selected)
          ? selected
          : (rows[0]?.id ?? null),
    });
    const { activeKey: activeId, enabledItems: enabled } = collection;
    const optionId = (id: string) =>
      `${instanceId}-option-${encodeURIComponent(id)}`;
    return (
      <ul
        {...props}
        ref={attach}
        aria-activedescendant={activeId ? optionId(activeId) : undefined}
        className={[
          "group/command-menu menu max-h-56 overflow-y-auto rounded-none bg-base-100 shadow-lg focus-visible:outline-none",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.defaultPrevented || !enabled.length) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            collection.move(1);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            collection.move(-1);
          } else if (event.key === "Home") {
            event.preventDefault();
            collection.move(-1, "start");
          } else if (event.key === "End") {
            event.preventDefault();
            collection.move(1, "end");
          } else if ((event.key === "Enter" || event.key === " ") && activeId) {
            event.preventDefault();
            onSelect(activeId);
          }
        }}
        role="listbox"
        tabIndex={0}
      >
        {items.map((item) => (
          <li key={item.id} role="none">
            <div
              aria-disabled={item.disabled === true ? true : undefined}
              aria-selected={selected === item.id}
              data-active={activeId === item.id || undefined}
              className={[
                "flex w-full items-center gap-sm px-md py-xs text-left text-xs",
                activeId === item.id
                  ? // The lit row carries the focus ring, not the whole list.
                    "bg-base-300 text-base-content ring-inset ring-[var(--caps-focus-ring)] group-focus-visible/command-menu:ring-2"
                  : "text-base-content",
                item.disabled
                  ? "cursor-not-allowed bg-[var(--stipe-surface)] text-base-content outline outline-1 outline-dashed outline-base-300"
                  : "cursor-pointer",
              ].join(" ")}
              aria-keyshortcuts={item.shortcut}
              data-search-option={item.id}
              id={optionId(item.id)}
              onPointerMove={() => {
                // The row under the pointer is the lit row, so a caller that
                // follows the active row (a preview) never disagrees with it.
                if (!item.disabled && activeId !== item.id)
                  collection.setActiveKey(item.id);
              }}
              onClick={() => {
                if (!item.disabled) onSelect(item.id);
              }}
              role="option"
            >
              {item.shortcut ? (
                <kbd className="kbd kbd-sm min-w-6 shrink-0">
                  {item.shortcut}
                </kbd>
              ) : null}
              {item.media ? (
                <span aria-hidden="true" className="flex shrink-0">
                  {item.media}
                </span>
              ) : null}
              <span
                className={
                  descriptionPlacement === "inline"
                    ? "max-w-[50%] shrink-0 truncate"
                    : "flex-1 truncate"
                }
              >
                {item.label}
              </span>
              {item.description ? (
                <span
                  className={
                    descriptionPlacement === "inline"
                      ? "min-w-0 flex-1 truncate text-xs text-base-content"
                      : "text-xs text-base-content"
                  }
                  title={
                    descriptionPlacement === "inline"
                      ? item.description
                      : undefined
                  }
                >
                  {item.description}
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    );
  },
);
