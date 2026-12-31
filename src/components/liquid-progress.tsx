import {
  forwardRef,
  useRef,
  type ProgressHTMLAttributes,
  type RefObject,
} from "react";

import { cn } from "../lib/cn.js";
import { useIsomorphicLayoutEffect } from "../lib/layout-effect.js";
import type { ProgressTone } from "./progress.js";
import { Liquid, type LiquidColors } from "./liquid-progress-motion.js";

/** Props accepted by LiquidProgress. */
export type LiquidProgressProps = ProgressHTMLAttributes<HTMLProgressElement> &
  Readonly<{
    tone?: ProgressTone;
    /** What `value` would be after a spend still being decided; tinted. */
    preview?: number | undefined;
  }>;

/** The amount as a share of the tube, 0 to 100. */
const share = (value: LiquidProgressProps["value"], max: number) =>
  Math.min(100, Math.max(0, (Number(value ?? 0) / max) * 100)) || 0;

/** The browser turns the tone's tokens into colours a canvas can use. */
const colorsOf = (tube: Element, tint: Element): LiquidColors => ({
  color: getComputedStyle(tube).color,
  tint: getComputedStyle(tint).color,
});

function useLiquid(
  percent: number,
  planned: number | null,
  tone: string,
  tube: RefObject<HTMLSpanElement | null>,
  canvas: RefObject<HTMLCanvasElement | null>,
  tint: RefObject<HTMLElement | null>,
) {
  const drive = useRef<Readonly<{
    fill: (percent: number) => void;
    tintTo: (percent: number | null) => void;
    recolor: () => void;
  }> | null>(null);
  const first = useRef(percent);
  useIsomorphicLayoutEffect(() => {
    const element = tube.current;
    const drawing = canvas.current;
    const pale = tint.current;
    if (!element || !drawing || !pale) return;
    const made = new Liquid(first.current, colorsOf(element, pale));
    const detach = made.attach(element, drawing);
    // A theme change re-colours the liquid already in the tube.
    const recolor = () => {
      made.color(colorsOf(element, pale));
    };
    drive.current = {
      fill: (next) => {
        made.amount(next);
      },
      tintTo: (next) => {
        made.tintTo(next);
      },
      recolor,
    };
    const themes = new MutationObserver(recolor);
    for (let parent = element.parentElement; parent;) {
      themes.observe(parent, {
        attributes: true,
        attributeFilter: ["data-theme", "class"],
      });
      parent = parent.parentElement;
    }
    const view: Partial<Pick<Window, "matchMedia">> | null =
      element.ownerDocument.defaultView;
    const scheme = view?.matchMedia?.("(prefers-color-scheme: dark)");
    scheme?.addEventListener("change", recolor);
    return () => {
      scheme?.removeEventListener("change", recolor);
      themes.disconnect();
      detach();
      drive.current = null;
      first.current = made.amountNow;
    };
  }, [tube, canvas, tint]);
  useIsomorphicLayoutEffect(() => {
    drive.current?.fill(percent);
  }, [percent]);
  useIsomorphicLayoutEffect(() => {
    drive.current?.tintTo(planned);
  }, [planned]);
  useIsomorphicLayoutEffect(() => {
    drive.current?.recolor();
  }, [tone]);
}

/**
 * A Progress drawn as liquid: a fall hits and a rise pours. The progress element
 * still states the amount; the canvas over it only draws it.
 */
export const LiquidProgress = forwardRef<
  HTMLProgressElement,
  LiquidProgressProps
>(function LiquidProgress(
  { className, tone = "primary", value, max = 1, preview, ...props },
  ref,
) {
  const tube = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tint = useRef<HTMLElement>(null);
  const planned = preview === undefined ? null : share(preview, Number(max));
  useLiquid(share(value, Number(max)), planned, tone, tube, canvas, tint);
  return (
    <span ref={tube} className={cn("caps-liquid", className)} data-tone={tone}>
      <progress
        {...props}
        ref={ref}
        className="progress caps-liquid-track"
        value={value}
        max={max}
      />
      <canvas ref={canvas} aria-hidden />
      <i ref={tint} aria-hidden />
    </span>
  );
});
