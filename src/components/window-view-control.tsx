import { ChevronDown } from "lucide-react";
import type { CSSProperties, Ref } from "react";
import type {
  WindowView,
  WindowViewsProps,
  WindowViewsPresentation,
} from "./window-views.js";
import { WindowMenuItems } from "./window-crumbs.js";
import { Button } from "./button.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "./dropdown-menu.js";

/** Width of icon targets and their gaps, using the active pointer's CSS size. */
export function windowViewIconsWidth(root: HTMLElement, count: number): number {
  const probe = root.querySelector<HTMLElement>("[data-view-measure]") ?? root;
  const style = getComputedStyle(probe);
  const size = parseFloat(style.getPropertyValue("--caps-touch-target")) || 24;
  const gap = parseFloat(style.columnGap) || 0;
  return count * size + Math.max(0, count - 1) * gap;
}

function viewLabel(item: WindowView) {
  return (
    <>
      {item.icon}
      {item.label}
      {item.count !== undefined && (
        <span className="caps-window-view-count">{item.count}</span>
      )}
    </>
  );
}

/** Render the chosen presentation; its owner measures space and owns the root. */
export function renderWindowViews(
  { items, value, onChange, popover }: WindowViewsProps,
  mode: Exclude<WindowViewsPresentation, "auto">,
  root?: { ref?: Ref<HTMLDivElement>; style?: CSSProperties },
) {
  const label = items.find((item) => item.id === value)?.label ?? "Choose view";
  return (
    <div {...root} className="caps-window-views" data-presentation={mode}>
      <span className="caps-window-view-measure" aria-hidden="true">
        <span data-view-measure>
          {items.map((item) => (
            <span key={item.id}>{viewLabel(item)}</span>
          ))}
        </span>
      </span>
      {mode === "menu" ? (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={<Button size="xs" variant="ghost" />}
            className="caps-window-view-menu"
            aria-label={`View: ${label}`}
          >
            <span className="caps-window-view-label">{label}</span>
            <ChevronDown aria-hidden="true" size={12} />
          </DropdownMenuTrigger>
          <DropdownMenuContent container={popover} align="start">
            <WindowMenuItems items={items} value={value} onAction={onChange} />
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <div role="tablist" aria-label="Views">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-label={item.label}
              aria-selected={item.id === value}
              tabIndex={item.id === value ? 0 : -1}
              title={item.hint ? `${item.label} · ${item.hint}` : item.label}
              onClick={() => {
                onChange(item.id);
              }}
              onKeyDown={(event) => {
                if (event.altKey || event.ctrlKey || event.metaKey) return;
                const index = items.indexOf(item);
                const next =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? items.length - 1
                      : event.key === "ArrowRight"
                        ? (index + 1) % items.length
                        : event.key === "ArrowLeft"
                          ? (index + items.length - 1) % items.length
                          : -1;
                const target = items[next];
                if (!target) return;
                event.preventDefault();
                event.currentTarget.parentElement
                  ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                  .item(next)
                  .focus();
                onChange(target.id);
              }}
            >
              {mode === "icons" ? item.icon : viewLabel(item)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
