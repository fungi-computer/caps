import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";

import { canAnimate, motionEasing, readMotion, type Motion } from "./motion.js";

/** The attribute that names one keyed child of a list with list motion. */
export const reorderKeyAttribute = "data-reorder-key";

type Row = Readonly<{
  element: HTMLElement;
  top: number;
  left: number;
  width: number;
  height: number;
}>;

function rowIn(container: HTMLElement, element: HTMLElement): Row {
  const outer = container.getBoundingClientRect();
  const inner = element.getBoundingClientRect();
  // Container-relative, so scrolling between renders never reads as a move.
  return {
    element,
    top: inner.top - outer.top + container.scrollTop,
    left: inner.left - outer.left + container.scrollLeft,
    width: inner.width,
    height: inner.height,
  };
}

/** Rows that arrive fade in over the theme's travel, a sibling at a time. */
function enter(
  rows: readonly HTMLElement[],
  motion: Motion,
  after: number,
  fly: (element: HTMLElement, animation: Animation, arriving: boolean) => void,
) {
  rows.forEach((element, index) => {
    const animation = element.animate(
      motion.reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            {
              opacity: 0,
              transform: `translateY(${String(motion.distance)}px)`,
            },
            { opacity: 1, transform: "none" },
          ],
      {
        duration: motion.normal,
        delay: after + index * motion.stagger,
        easing: motionEasing(motion, motion.ease),
        fill: "backwards",
      },
    );
    fly(element, animation, true);
  });
}

/**
 * The rows that change sides with others. The largest set that keeps its order
 * may glide: rows that never swap never overlap on the way. The rest cross.
 */
function crossingRows(
  before: readonly string[],
  after: readonly string[],
): ReadonlySet<string> {
  const was = new Map(before.map((key, index) => [key, index]));
  const kept = after.flatMap((key) => {
    const index = was.get(key);
    return index === undefined ? [] : [{ key, index }];
  });
  // Longest increasing run of old positions; lists here are a screenful.
  const runs: { length: number; previous: number }[] = [];
  let last = -1;
  kept.forEach((row, i) => {
    let run = { length: 1, previous: -1 };
    for (let j = 0; j < i; j++) {
      const length = (runs[j]?.length ?? 0) + 1;
      if ((kept[j]?.index ?? Infinity) < row.index && length > run.length)
        run = { length, previous: j };
    }
    runs.push(run);
    if (run.length > (runs[last]?.length ?? 0)) last = i;
  });
  const crossing = new Set(kept.map(({ key }) => key));
  for (let i = last; i >= 0; i = runs[i]?.previous ?? -1) {
    const row = kept[i];
    if (row) crossing.delete(row.key);
  }
  return crossing;
}

/** How a list moves where its rows cannot simply glide past each other. */
export type ListMotionOptions = Readonly<{
  /**
   * `glide` sends every moved row to its place, over its neighbours if need
   * be. `fade` never lets text cross text: a row that changes sides fades in
   * at its new place once the others have made room.
   */
  crossing?: "glide" | "fade";
  /** `still` leaves the list's own height alone, as a virtual list sets it. */
  height?: "ease" | "still";
}>;

/**
 * A row that leaves is gone from the DOM already; a quiet copy of its last
 * look fades where it stood while the rows below glide up into its room.
 */
function leave(container: HTMLElement, row: Row, motion: Motion) {
  const ghost = row.element.cloneNode(true);
  if (!(ghost instanceof HTMLElement)) return;
  ghost.removeAttribute(reorderKeyAttribute);
  ghost.removeAttribute("id");
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  Object.assign(ghost.style, {
    position: "absolute",
    top: `${String(row.top - container.clientTop)}px`,
    left: `${String(row.left - container.clientLeft)}px`,
    width: `${String(row.width)}px`,
    height: `${String(row.height)}px`,
    margin: "0",
    pointerEvents: "none",
  });
  const positioned = getComputedStyle(container).position !== "static";
  if (!positioned) container.style.position = "relative";
  container.append(ghost);
  const exit = ghost.animate(
    motion.reduced
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { opacity: 1, transform: "none" },
          {
            opacity: 0,
            transform: `translateY(${String(-motion.distance)}px)`,
          },
        ],
    {
      duration: motion.fast,
      easing: motionEasing(motion, motion.easeExit),
      fill: "forwards",
    },
  );
  const done = () => {
    ghost.remove();
    if (!positioned && container.querySelector(":scope > [inert]") === null)
      container.style.removeProperty("position");
  };
  exit.addEventListener("finish", done);
  exit.addEventListener("cancel", done);
}

/**
 * The list eases to its new height with the rows, so whatever sits below it
 * moves along instead of jumping; rows outside the moving edge are clipped.
 */
function resize(
  container: HTMLElement,
  from: number,
  to: number,
  timing: KeyframeAnimationOptions,
) {
  const clipped = container.style.overflow;
  container.style.overflow = "clip";
  const animation = container.animate(
    [{ height: `${String(from)}px` }, { height: `${String(to)}px` }],
    timing,
  );
  const done = () => {
    container.style.overflow = clipped;
  };
  animation.addEventListener("finish", done);
  animation.addEventListener("cancel", done);
  return animation;
}

/**
 * Motion for a keyed list. Rows that arrive fade in over the theme's travel
 * (staggered by `--stipe-motion-stagger`) once the list has unrolled to make
 * room. A row that leaves fades where it stood first; then the rest close
 * ranks, gliding to their places (FLIP on the Web Animations API) as the list
 * eases to its new height. Everything reads the theme's motion tokens;
 * reduced motion keeps only short fades and nothing travels. Children opt in
 * with `data-reorder-key`, and the first render is still. A change during a
 * move carries on from where each row is seen. The returned function ends every
 * move at once, for a pointer about to aim at a row.
 */
export function useListMotion(
  container: RefObject<HTMLElement | null>,
  order: readonly string[],
  { crossing = "glide", height: heightMotion = "ease" }: ListMotionOptions = {},
): () => void {
  const flights = useRef(
    new Map<
      HTMLElement,
      Readonly<{ animation: Animation; arriving: boolean }>
    >(),
  );
  const previous = useRef<{
    order: string;
    keys: ReadonlySet<string>;
    rows: ReadonlyMap<string, Row>;
  } | null>(null);
  const height = useRef(0);
  const resizing = useRef<Animation | null>(null);
  const orderKey = order.join("\u0000");
  useLayoutEffect(() => {
    const root = container.current;
    if (root === null) {
      // A list that unmounts starts still when it comes back.
      previous.current = null;
      return;
    }
    const before = previous.current;
    const changed = before?.order !== orderKey;
    // Measure the list's own height, not a resize still in flight.
    const heightBefore = resizing.current
      ? root.getBoundingClientRect().height
      : height.current;
    if (changed) {
      resizing.current?.cancel();
      resizing.current = null;
    }
    const heightAfter = changed
      ? root.getBoundingClientRect().height
      : height.current;
    height.current = heightAfter;
    const fly = (
      element: HTMLElement,
      animation: Animation,
      arriving: boolean,
    ) => {
      const flight = { animation, arriving };
      flights.current.set(element, flight);
      const land = () => {
        if (flights.current.get(element) === flight)
          flights.current.delete(element);
      };
      animation.addEventListener("finish", land);
      animation.addEventListener("cancel", land);
    };
    // A second change picks each row up where it is seen, not where it was
    // heading: how far each still had to go, and which had yet to appear.
    const remaining = new Map<HTMLElement, { top: number; left: number }>();
    const appearing = new Set<HTMLElement>();
    if (changed)
      for (const [element, { animation, arriving }] of flights.current) {
        const seen = element.getBoundingClientRect();
        animation.cancel();
        flights.current.delete(element);
        const rest = element.getBoundingClientRect();
        if (arriving) appearing.add(element);
        else
          remaining.set(element, {
            top: seen.top - rest.top,
            left: seen.left - rest.left,
          });
      }
    const next = new Map<string, Row>();
    for (const element of root.querySelectorAll<HTMLElement>(
      `:scope [${reorderKeyAttribute}]`,
    )) {
      const key = element.getAttribute(reorderKeyAttribute);
      if (key === null) continue;
      const was = before?.rows.get(key);
      // Measuring a row during our own animation would replace its target with
      // a halfway pose. A row at rest is measured again: a virtual list may
      // have corrected its place since.
      next.set(
        key,
        was?.element === element && flights.current.has(element)
          ? was
          : rowIn(root, element),
      );
    }
    const keys = new Set(order);
    previous.current = { order: orderKey, keys, rows: next };
    // Virtual lists mount and unmount rows while scrolling. Refresh their
    // baseline every commit, but animate only a change to the logical list.
    if (before === null || !changed || !canAnimate(root)) return;
    // Nothing in common: another list took this one's place, so it is still.
    if (before.keys.size > 0 && !order.some((key) => before.keys.has(key)))
      return;
    const crossed =
      crossing === "fade"
        ? crossingRows([...before.keys], order)
        : new Set<string>();
    const motion = readMotion(root);
    const leaving = [...before.rows].filter(
      ([key, row]) => !keys.has(key) && !row.element.isConnected,
    );
    // Ranks close once the leaving rows have faded, never through them.
    const settle: KeyframeAnimationOptions = {
      duration: motion.slow,
      delay: leaving.length > 0 ? motion.fast : 0,
      easing: motionEasing(motion, motion.ease),
      fill: "backwards",
    };
    const arriving: HTMLElement[] = [];
    const moved: HTMLElement[] = [];
    for (const [key, row] of next) {
      const was = before.rows.get(key);
      if (was === undefined) {
        if (!before.keys.has(key)) arriving.push(row.element);
        continue;
      }
      if (crossed.has(key) || appearing.has(row.element)) {
        arriving.push(row.element);
        continue;
      }
      const left = remaining.get(was.element);
      const dx = was.left - row.left + (left?.left ?? 0);
      const dy = was.top - row.top + (left?.top ?? 0);
      if (dx === 0 && dy === 0) continue;
      moved.push(row.element);
      if (motion.reduced || motion.slow <= 0) continue;
      const glide = row.element.animate(
        [
          { transform: `translate(${String(dx)}px, ${String(dy)}px)` },
          { transform: "none" },
        ],
        settle,
      );
      fly(row.element, glide, false);
    }
    if (motion.reduced) {
      // Nothing travels: rows that changed place settle in with a short fade
      // instead of a fading copy crossing them. With `fade` only the rows that
      // changed sides do; the others merely made room.
      for (const element of crossing === "fade" ? [] : moved)
        element.animate([{ opacity: 0.3 }, { opacity: 1 }], {
          duration: motion.fast,
          easing: motion.ease,
        });
    } else for (const [, row] of leaving) leave(root, row, motion);
    // New rows fade in once the rows around them have made room: in good part,
    // or wholly where text must never cross text.
    enter(
      arriving,
      motion,
      moved.length === 0 || motion.reduced
        ? 0
        : crossing === "fade"
          ? motion.slow + (leaving.length > 0 ? motion.fast : 0)
          : motion.fast,
      fly,
    );
    if (
      heightMotion === "ease" &&
      !motion.reduced &&
      Math.abs(heightBefore - heightAfter) > 0.5
    ) {
      const animation = resize(root, heightBefore, heightAfter, settle);
      resizing.current = animation;
      animation.addEventListener("finish", () => {
        if (resizing.current === animation) resizing.current = null;
      });
    }
  });
  return useCallback(() => {
    for (const { animation } of flights.current.values()) animation.finish();
  }, []);
}
