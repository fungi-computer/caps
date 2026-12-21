import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";

import { cn } from "../lib/cn.js";
import { canAnimate, motionEasing, readMotion } from "../lib/motion.js";
import { Loader } from "./loader.js";
import { VisuallyHidden } from "./visually-hidden.js";

/** Where one generated piece of media is in its life. */
export type GenerationStatus =
  "queued" | "generating" | "refining" | "done" | "failed";

/** Props accepted by GenerationFrame. */
export type GenerationFrameProps = {
  status: GenerationStatus;
  /** The finished media (or, while refining, a rough preview of it). */
  children?: ReactNode;
  /** Width over height. Omit when the parent already sizes the frame. */
  aspectRatio?: number;
  /** What is happening, for people using a screen reader. */
  label?: ReactNode;
  /** The working indicator; Caps' bloom loader by default. */
  indicator?: ReactNode;
  /** Shown over the dimmed frame when generation fails. */
  failure?: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "children">;

const defaultLabels = {
  queued: "Waiting to start",
  generating: "Generating",
  refining: "Refining",
  done: undefined,
  failed: undefined,
} satisfies Record<GenerationStatus, string | undefined>;

/**
 * One fixed frame for a generation, from queued to done: the frame keeps
 * its size the whole time, so nothing around it moves. The finished media
 * appears through one short cross-fade, and a failure dims the frame behind
 * its message. Reduced motion updates the contents immediately.
 */
export const GenerationFrame = forwardRef<HTMLDivElement, GenerationFrameProps>(
  function GenerationFrame(
    {
      status,
      children,
      aspectRatio,
      label,
      indicator,
      failure,
      className,
      style,
      ...props
    },
    ref,
  ) {
    const node = useRef<HTMLDivElement>(null);
    useImperativeHandle<HTMLDivElement | null, HTMLDivElement | null>(
      ref,
      () => node.current,
    );
    const previous = useRef(status);
    // The working layer stays under the picture until the picture has
    // developed over it, so the loader never blinks out first.
    const [developing, setDeveloping] = useState(false);
    const [shownStatus, setShownStatus] = useState(status);
    if (shownStatus !== status) {
      setShownStatus(status);
      setDeveloping(status === "done");
    }

    useLayoutEffect(() => {
      const element = node.current;
      const before = previous.current;
      previous.current = status;
      if (!element || before === status) return;
      if (!canAnimate(element)) {
        setDeveloping(false);
        return;
      }
      const motion = readMotion(element);
      if (motion.reduced) {
        setDeveloping(false);
        return;
      }
      const easing = motionEasing(motion, motion.ease);
      const animations: Animation[] = [];
      const media = element.querySelector<HTMLElement>(
        ':scope > [data-layer="media"]',
      );
      const placeholder = element.querySelector<HTMLElement>(
        ':scope > [data-layer="placeholder"]',
      );
      const note = element.querySelector<HTMLElement>(
        ':scope > [data-layer="failure"]',
      );
      if (status === "done" && media) {
        // Completion changes pixels inside the reserved frame, never geometry.
        const develop = media.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: motion.fast,
          easing,
          fill: "backwards",
        });
        develop.addEventListener("finish", () => {
          setDeveloping(false);
        });
        animations.push(develop);
        if (placeholder)
          animations.push(
            placeholder.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: motion.fast,
              easing,
              fill: "forwards",
            }),
          );
      }
      if (status === "failed" && note)
        animations.push(
          note.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: motion.fast,
            easing,
          }),
        );
      if (before === "failed" && placeholder)
        animations.push(
          placeholder.animate([{ opacity: 0.4 }, { opacity: 1 }], {
            duration: motion.fast,
            easing,
          }),
        );
      return () => {
        for (const animation of animations) animation.cancel();
      };
    }, [status]);

    const working =
      status === "queued" || status === "generating" || status === "refining";
    const spoken = label ?? defaultLabels[status];
    const showsMedia = status === "done" || status === "refining";
    return (
      <div
        {...props}
        ref={node}
        className={cn("caps-generation-frame", className)}
        data-status={status}
        data-aspect={aspectRatio === undefined ? undefined : ""}
        aria-busy={working}
        style={aspectRatio === undefined ? style : { aspectRatio, ...style }}
      >
        {status === "done" && !developing ? null : (
          <div
            className={cn(
              "caps-generation-placeholder",
              status === "queued" && "skeleton",
            )}
            data-layer="placeholder"
            role={status === "done" ? undefined : "status"}
            aria-hidden={status === "done" ? true : undefined}
          >
            {status === "generating" ||
            status === "refining" ||
            status === "done"
              ? (indicator ?? <Loader decorative size="lg" variant="bloom" />)
              : null}
            {spoken === undefined ? null : (
              <VisuallyHidden>{spoken}</VisuallyHidden>
            )}
          </div>
        )}
        {showsMedia ? (
          <div className="caps-generation-media" data-layer="media">
            {children}
          </div>
        ) : null}
        {status === "failed" && failure !== undefined ? (
          <div
            className="caps-generation-failure"
            data-layer="failure"
            role="alert"
          >
            {failure}
          </div>
        ) : null}
      </div>
    );
  },
);
