// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "../test-utils/index.js";
import {
  FADE_MS,
  MIN_SHOWN_MS,
  SKELETON_DELAY_MS,
  STATUS_DELAY_MS,
  useShowAfter,
  type ShowAfterOptions,
} from "./show-after.js";

const roots: Root[] = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const root of roots.splice(0))
    act(() => {
      root.unmount();
    });
  document.body.innerHTML = "";
  vi.useRealTimers();
});

function Probe(props: {
  active: boolean;
  options?: ShowAfterOptions | undefined;
}) {
  const shown = useShowAfter(props.active, props.options);
  return <p data-shown={shown ? "yes" : "no"} />;
}

/** Mounts a Probe; `set` re-renders it with a new `active`. */
function mount(active: boolean, options?: ShowAfterOptions) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  const set = (next: boolean) => {
    act(() => {
      root.render(<Probe active={next} options={options} />);
    });
  };
  set(active);
  return {
    set,
    shown: () => container.querySelector("p")?.getAttribute("data-shown"),
  };
}

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe("useShowAfter", () => {
  it("holds the plan's timing constants", () => {
    expect([SKELETON_DELAY_MS, STATUS_DELAY_MS, MIN_SHOWN_MS, FADE_MS]).toEqual(
      [150, 1000, 300, 150],
    );
  });

  it("stays hidden until the wait outlasts the delay", () => {
    const view = mount(true);
    expect(view.shown()).toBe("no");
    advance(SKELETON_DELAY_MS - 1);
    expect(view.shown()).toBe("no");
    advance(1);
    expect(view.shown()).toBe("yes");
  });

  it("never shows a wait that ends inside the delay", () => {
    const view = mount(true);
    advance(140);
    view.set(false);
    advance(10_000);
    expect(view.shown()).toBe("no");
  });

  it("stays at least the minimum once shown", () => {
    const view = mount(true);
    advance(SKELETON_DELAY_MS);
    expect(view.shown()).toBe("yes");
    advance(100);
    view.set(false);
    expect(view.shown()).toBe("yes");
    advance(MIN_SHOWN_MS - 100 - 1);
    expect(view.shown()).toBe("yes");
    advance(1);
    expect(view.shown()).toBe("no");
  });

  it("hides at once when the minimum has already passed", () => {
    const view = mount(true);
    advance(SKELETON_DELAY_MS + MIN_SHOWN_MS + 50);
    view.set(false);
    expect(view.shown()).toBe("no");
  });

  it("keeps showing when the wait returns during the minimum hold", () => {
    const view = mount(true);
    advance(SKELETON_DELAY_MS);
    view.set(false);
    advance(100);
    view.set(true);
    advance(10_000);
    expect(view.shown()).toBe("yes");
  });

  it("starts a fresh delay for a second wait", () => {
    const view = mount(true);
    advance(SKELETON_DELAY_MS + MIN_SHOWN_MS);
    view.set(false);
    expect(view.shown()).toBe("no");
    view.set(true);
    advance(SKELETON_DELAY_MS - 1);
    expect(view.shown()).toBe("no");
    advance(1);
    expect(view.shown()).toBe("yes");
  });

  it("honours a status delay and a custom minimum", () => {
    const options = { delayMs: STATUS_DELAY_MS, minMs: 500 };
    const view = mount(true, options);
    advance(STATUS_DELAY_MS - 1);
    expect(view.shown()).toBe("no");
    advance(1);
    expect(view.shown()).toBe("yes");
    view.set(false);
    advance(499);
    expect(view.shown()).toBe("yes");
    advance(1);
    expect(view.shown()).toBe("no");
  });

  it("shows on the first render with a zero delay", () => {
    const view = mount(true, { delayMs: 0 });
    expect(view.shown()).toBe("yes");
  });
});
