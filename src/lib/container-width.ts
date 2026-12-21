import { useState } from "react";
import { useIsomorphicLayoutEffect } from "./layout-effect.js";

/** The element's CSS width; hidden or not-yet-mounted elements keep the last width. */
export function useContainerWidth(element: HTMLElement | null): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (!element) return;
    const measure = () => {
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return width;
}
