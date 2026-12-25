// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "../test-utils/index.js";
import { unmountWithToasts } from "../test-utils/toast-teardown.js";
import { StandingToaster } from "./standing-toaster.js";
import { toast } from "./toaster.js";

const extra: HTMLElement[] = [];
afterEach(async () => {
  await unmountWithToasts(cleanup);
  for (const element of extra.splice(0)) element.remove();
  vi.restoreAllMocks();
});

/** jsdom lays nothing out: each element says where it is in `data-box`. */
function layOut(): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const toaster = this.closest<HTMLElement>("[data-sonner-toaster]");
      const [x = 0, y = 0, width = 0, height = 0] =
        toaster === null
          ? (this.dataset.box ?? "").split(" ").map(Number)
          : [
              toaster.dataset.xPosition === "left" ? 24 : 580,
              toaster.dataset.yPosition === "top" ? 40 : 630,
              420,
              114,
            ];
      return new DOMRect(x, y, width, height);
    },
  );
}

function add(className: string, box: string): void {
  const element = document.createElement("section");
  element.className = className;
  element.dataset.box = box;
  document.body.append(element);
  extra.push(element);
}

const places = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>("[data-sonner-toaster]"),
    ({ dataset }) => `${dataset.yPosition ?? ""} ${dataset.xPosition ?? ""}`,
  );

function show(...ids: string[]): void {
  render(
    <>
      {ids.map((id) => (
        <StandingToaster key={id} id={id} />
      ))}
    </>,
  );
  act(() => {
    for (const id of ids)
      toast(`Notice ${id}`, { toasterId: id, duration: Infinity });
  });
}

// jsdom's window is 1024 by 768.
it.each([
  ["no window", [], "bottom left"],
  ["a window bottom right", ["500 200 500 540"], "bottom left"],
  ["a window bottom left", ["16 200 480 540"], "bottom right"],
  ["a full window", ["0 32 1024 736"], "top right"],
])("stands clear of %s", async (_name, windows, place) => {
  layOut();
  for (const box of windows) add("caps-window", box);
  show("one");
  await vi.waitFor(() => {
    expect(places()).toEqual([place]);
  });
});

it("moves when a window opens under it", async () => {
  layOut();
  show("one");
  await vi.waitFor(() => {
    expect(places()).toEqual(["bottom left"]);
  });
  act(() => {
    add("caps-window", "0 32 1024 736");
  });
  await vi.waitFor(() => {
    expect(places()).toEqual(["top right"]);
  });
});

it("never puts two staying notices in one corner", async () => {
  layOut();
  show("one", "two");
  await vi.waitFor(() => {
    expect(places()).toEqual(["bottom left", "bottom right"]);
  });
});

/** The place of each toaster, with how far down a top one was sent. */
const tops = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>("[data-sonner-toaster]"),
    ({ style }) => style.getPropertyValue("--offset-top"),
  );

const full = ["caps-window", "0 32 1024 736"] as const;
const fullBar = ["caps-window-header", "0 32 1024 29"] as const;

type Control = readonly [className: string, box: string];

it.each<[string, Control[], string, string]>([
  [
    "a floating window's bar under the top right corner",
    [["caps-window-header", "545 147 479 32"]],
    "top left",
    "61px",
  ],
  [
    "the title bar of a wide floating window, such as Settings",
    [["caps-window-header", "200 107 1040 32"]],
    "top right",
    "139px",
  ],
  [
    "floating bars under both top corners",
    [
      ["caps-window-header", "545 147 479 32"],
      ["caps-window-header", "0 120 480 32"],
    ],
    "top left",
    "152px",
  ],
  [
    "a message box under the top right corner",
    [["caps-composer", "545 140 479 100"]],
    "top left",
    "61px",
  ],
  [
    "a footer under both top corners",
    [["caps-app-status-bar", "0 200 1024 32"]],
    "top right",
    "232px",
  ],
])("never covers %s", async (_name, controls, place, below) => {
  layOut();
  for (const [className, box] of [full, fullBar, ...controls])
    add(className, box);
  show("one");
  await vi.waitFor(() => {
    expect(places()).toEqual([place]);
    expect(tops()).toEqual([`calc(${below} + var(--spacing-sm))`]);
  });
});

it.each(["caps-composer", "caps-app-status-bar"])(
  "leaves a bottom corner to a %s outside any window",
  async (className) => {
    layOut();
    add(className, "0 700 480 60");
    show("one");
    await vi.waitFor(() => {
      expect(places()).toEqual(["bottom right"]);
    });
  },
);

it("goes below a window's bar on a phone", async () => {
  layOut();
  vi.spyOn(window, "innerWidth", "get").mockReturnValue(390);
  add("caps-window-header", "0 147 390 32");
  show("one");
  await vi.waitFor(() => {
    expect(tops()).toEqual(["calc(179px + var(--spacing-sm))"]);
  });
});

const column = (x: number, width: number): Control[] => [
  ["caps-window-header", `${String(x)} 147 ${String(width)} 32`],
  ["caps-composer", `${String(x)} 380 ${String(width)} 320`],
  ["caps-app-status-bar", `${String(x)} 700 ${String(width)} 32`],
];

it.each<[string, Control[], string, string]>([
  [
    "the other corner when one column runs to the bottom",
    [...column(545, 479), ["caps-window-header", "0 120 480 32"]],
    "top left",
    "152px",
  ],
  [
    "a place on screen, clear of the title bar, when neither corner fits",
    column(0, 1024),
    "top right",
    "179px",
  ],
])("takes %s", async (_name, controls, place, below) => {
  layOut();
  for (const [className, box] of [full, fullBar, ...controls])
    add(className, box);
  show("one");
  await vi.waitFor(() => {
    expect(places()).toEqual([place]);
    expect(tops()).toEqual([`calc(${below} + var(--spacing-sm))`]);
  });
});

it("stays on a short screen with no clear room", async () => {
  layOut();
  vi.spyOn(window, "innerWidth", "get").mockReturnValue(390);
  vi.spyOn(window, "innerHeight", "get").mockReturnValue(400);
  add("caps-window-header", "0 0 390 48");
  add("caps-composer", "0 230 390 100");
  show("one");
  await vi.waitFor(() => {
    expect(tops()).toEqual(["calc(48px + var(--spacing-sm))"]);
  });
});

function showWaiting(onShow: () => void): void {
  render(<StandingToaster id="one" waits onShow={onShow} />);
  act(() => {
    toast("Notice one", { toasterId: "one", duration: Infinity });
  });
}

const visibility = () =>
  document.querySelector<HTMLElement>("[data-sonner-toaster]")?.style
    .visibility;

it("holds a waiting notice off a window that leaves no place", async () => {
  layOut();
  const onShow = vi.fn();
  add("caps-window", "0 32 1024 736");
  showWaiting(onShow);
  await vi.waitFor(() => {
    expect(visibility()).toBe("hidden");
  });
  expect(onShow).not.toHaveBeenCalled();
  act(() => {
    document.querySelector(".caps-window")?.remove();
  });
  await vi.waitFor(() => {
    expect(visibility()).toBe("");
    expect(onShow).toHaveBeenCalled();
  });
});

it("stands a waiting notice beside a window", async () => {
  layOut();
  const onShow = vi.fn();
  add("caps-window", "512 32 512 736");
  showWaiting(onShow);
  await vi.waitFor(() => {
    expect(places()).toEqual(["bottom left"]);
    expect(onShow).toHaveBeenCalled();
  });
});
