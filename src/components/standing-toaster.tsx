import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
} from "react";
import { useSonner } from "sonner";
import { cn } from "../lib/cn.js";
import { Toaster } from "./toaster.js";

type Spot = "left" | "right" | "top-right" | "top-left";
/** At the top, `below` is where what the toast must not cover ends. */
type Place = { spot: Spot; below: number; held?: boolean };

/** Props accepted by StandingToaster. */
export type StandingToasterProps = Omit<
  ComponentProps<typeof Toaster>,
  "corner" | "id" | "offset" | "mobileOffset" | "position" | "swipeDirections"
> & {
  /** The `toasterId` its toasts name. */
  id: string;
  /**
   * The notice can wait: it never lies over a window or an App's frame, and is
   * held out of sight until there is a place beside them.
   */
  waits?: boolean;
  /** Called while a toast is on screen and not held: the person can see it. */
  onShow?: () => void;
};

/** A window, or anything else that says it stands in a bottom corner. */
const taken = ".caps-window:not([hidden]), [data-caps-corner]";
/**
 * Title bars and their controls, message boxes and footers: what a toast keeps
 * off. Every bundle on the page marks them with the same names, so they are
 * read from the page.
 */
const titleBars = ".caps-window-header, [data-caps-app-header]";
const controls = `${titleBars}, .caps-composer, .caps-app-status-bar`;
/**
 * A window's content, which the desktop cannot read: an App in its frame may
 * put a control anywhere in it.
 */
const appContent = ".caps-window:not([hidden]), iframe";
const standing = "caps-standing-toaster";
/** The room a toast needs in its corner, its gap to the edges included. */
const room = { width: 468, height: 208 };
/** What starts above this is the chrome a top toast always stands under. */
const topReach = 80;
/** Sonner's own phone breakpoint: there a toast always spans the top edge. */
const phoneWidth = 600;

const boxesOf = (elements: Iterable<Element>) =>
  Array.from(elements, (element) => element.getBoundingClientRect()).filter(
    (box) => box.width > 0 && box.height > 0,
  );

/** The toasts of the standing toasters that come before this one on the page. */
function toastsBefore(own: string): Element[] {
  const before: Element[] = [];
  for (const toaster of document.getElementsByClassName(standing)) {
    if (toaster.classList.contains(own)) break;
    if (toaster instanceof HTMLElement && toaster.style.visibility !== "hidden")
      before.push(...toaster.children);
  }
  return before;
}

/**
 * Slides a top toast down past everything it would cover. `moved` says that
 * the top chrome alone did not clear it: something lower was in its way.
 */
function slideDown(boxes: DOMRect[]) {
  const chrome = boxes.filter((box) => box.top < topReach);
  const start = Math.ceil(Math.max(0, ...chrome.map((box) => box.bottom)));
  let below = start;
  for (;;) {
    const hit = boxes.filter(
      (box) => box.bottom > below && box.top < below + room.height,
    );
    if (hit.length === 0) return { start, below, moved: below > start };
    below = Math.ceil(Math.max(...hit.map((box) => box.bottom)));
  }
}

/** A toast spans the phone's screen, and one side of a wider one. */
function slideRight(boxes: DOMRect[]) {
  const { innerWidth: width } = window;
  return slideDown(
    boxes.filter(
      (box) => width <= phoneWidth || box.right > width - room.width,
    ),
  );
}

/**
 * The top right corner, unless the left one is clear higher up. Nothing when
 * neither has room for a toast above the bottom of the screen.
 */
function clearTop(boxes: DOMRect[]): Place | undefined {
  const { innerWidth: width, innerHeight: height } = window;
  const fits = ({ below }: { below: number }) => below + room.height <= height;
  const right = slideRight(boxes);
  if (fits(right) && !right.moved)
    return { spot: "top-right", below: right.below };
  // A phone has no other corner.
  if (width > phoneWidth) {
    const left = slideDown(boxes.filter((box) => box.left < room.width));
    if (fits(left) && (!left.moved || !fits(right) || left.below < right.below))
      return { spot: "top-left", below: left.below };
  }
  return fits(right) ? { spot: "top-right", below: right.below } : undefined;
}

/**
 * A toast off the screen could not be read or closed. With no clear room it
 * covers a message box or footer rather than a title bar, and with no room
 * under the title bars either it stands just under the top chrome.
 */
function topPlace(others: DOMRect[]): Place {
  const high = others.filter((box) => box.top < window.innerHeight / 2);
  const kept = [...boxesOf(document.querySelectorAll(controls)), ...high];
  const bars = [...boxesOf(document.querySelectorAll(titleBars)), ...high];
  return (
    clearTop(kept) ??
    clearTop(bars) ?? { spot: "top-right", below: slideRight(kept).start }
  );
}

function clearPlace(own: string, waits: boolean): Place {
  const { innerWidth: width, innerHeight: height } = window;
  const others = boxesOf(toastsBefore(own));
  const phone = width <= phoneWidth;
  const used = waits
    ? `${taken}, ${controls}, ${appContent}`
    : `${taken}, ${controls}`;
  const low = [...boxesOf(document.querySelectorAll(used)), ...others].filter(
    (box) => box.bottom > height - room.height && box.top < height,
  );
  if (!phone && low.every((box) => box.left >= room.width))
    return { spot: "left", below: 0 };
  if (!phone && low.every((box) => box.right <= width - room.width))
    return { spot: "right", below: 0 };
  if (!waits) return topPlace(others);
  const covered = boxesOf(document.querySelectorAll(used));
  return (
    clearTop([...covered, ...others]) ?? {
      spot: "top-right",
      below: 0,
      held: true,
    }
  );
}

/** Follows the page for as long as this toaster has a toast on screen. */
function useClearPlace(
  own: string,
  shown: boolean,
  waits: boolean,
  onShow: (() => void) | undefined,
): Place {
  const report = useRef(onShow);
  report.current = onShow;
  const [spot, setSpot] = useState<Spot>("left");
  const [below, setBelow] = useState(0);
  const [held, setHeld] = useState(false);
  useLayoutEffect(() => {
    if (!shown) return;
    let frame = 0;
    const measure = () => {
      const place = clearPlace(own, waits);
      setSpot(place.spot);
      setBelow(place.below);
      setHeld(place.held === true);
      if (place.held !== true) report.current?.();
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    // Opening, moving, tiling and hiding a window all change these.
    const page = new MutationObserver(schedule);
    page.observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ["style", "class", "hidden"],
    });
    window.addEventListener("resize", schedule);
    // A window that glides to its place has moved without a further change.
    document.addEventListener("transitionend", schedule);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      page.disconnect();
      window.removeEventListener("resize", schedule);
      document.removeEventListener("transitionend", schedule);
    };
  }, [own, shown, waits]);
  return { spot, below, held };
}

function placeProps({
  spot,
  below,
}: Place): Partial<ComponentProps<typeof Toaster>> {
  if (spot === "left")
    return {
      corner: true,
      position: "bottom-left",
      swipeDirections: ["left"],
    };
  if (spot === "right") return { corner: true };
  const side: Partial<ComponentProps<typeof Toaster>> =
    spot === "top-left"
      ? { position: "top-left", swipeDirections: ["left", "top"] }
      : {};
  if (below === 0) return side;
  const offset = {
    top: `calc(${String(below)}px + var(--spacing-sm))`,
    left: 16,
    right: 16,
  };
  return { ...side, offset, mobileOffset: offset };
}

/**
 * The Toaster for toasts that stay until the person closes them. When there is
 * room it covers no title bar, message box or footer. It takes a bottom corner
 * no window reaches, the left one first, or else a top corner, the right one
 * first, moved down past whatever is in its way. It never leaves the screen. A
 * phone shows it along the top edge. It moves when the windows do, and stands
 * clear of the standing toasters before it on the page. One that `waits` covers
 * no window either, and is held until it can stand beside them.
 */
export function StandingToaster({
  id,
  className,
  style,
  waits = false,
  onShow,
  ...props
}: StandingToasterProps) {
  const own = `caps-standing-${useId()}`;
  const shown = useSonner().toasts.some((toast) => toast.toasterId === id);
  const place = useClearPlace(own, shown, waits, onShow);
  const wide: CSSProperties = {};
  Object.assign(wide, { "--width": "420px" }, style);
  if (place.held === true) wide.visibility = "hidden";
  return (
    <Toaster
      {...props}
      id={id}
      className={cn(standing, own, className)}
      style={wide}
      {...placeProps(place)}
    />
  );
}
