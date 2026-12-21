import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  renderWindowViews,
  windowViewIconsWidth,
} from "./window-view-control.js";

/** A sibling view; the label is always its accessible name. */
export type WindowView = {
  id: string;
  label: string;
  icon?: ReactNode;
  count?: number;
  hint?: string;
};
/** Measured view presentation, in decreasing order of space. */
export type WindowViewsPresentation = "auto" | "labels" | "icons" | "menu";
/** Props for the frame-free title-bar view switcher. */
export type WindowViewsProps = {
  items: readonly WindowView[];
  value: string;
  /** Select the view requested by pointer or keyboard. */
  onChange: (id: string) => void;
  presentation?: WindowViewsPresentation;
  popover?: HTMLElement | null | undefined;
};

/** 24px tabs with roving focus; a menu retains every view when space runs out. */
export function WindowViews(props: WindowViewsProps) {
  const { items, presentation = "auto" } = props;
  const root = useRef<HTMLDivElement>(null);
  const [auto, setAuto] =
    useState<Exclude<WindowViewsPresentation, "auto">>("labels");
  const [labelWidth, setLabelWidth] = useState<number>();
  useLayoutEffect(() => {
    const node = root.current;
    if (!node || presentation !== "auto") return;
    const measure = () => {
      const labels =
        node.querySelector<HTMLElement>("[data-view-measure]")?.offsetWidth ??
        0;
      setLabelWidth(labels);
      setAuto(
        node.clientWidth >= labels
          ? "labels"
          : items.every((item) => item.icon) &&
              node.clientWidth >= windowViewIconsWidth(node, items.length)
            ? "icons"
            : "menu",
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => {
      observer.disconnect();
    };
  }, [items, presentation]);
  const mode = presentation === "auto" ? auto : presentation;
  return renderWindowViews(props, mode, {
    ref: root,
    style: { flexBasis: presentation === "auto" ? labelWidth : undefined },
  });
}
