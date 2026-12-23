// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "../test-utils/index.js";
import { unmountWithToasts } from "../test-utils/toast-teardown.js";
import { OverlayRoot } from "./overlay-root.js";
import { Toaster, toast as toastApi } from "./toaster.js";
import { useAppHeaderRef } from "./app-header.js";
import { WindowHeader } from "./window.js";

const hosts: HTMLElement[] = [];
afterEach(async () => {
  await unmountWithToasts(cleanup);
  for (const host of hosts.splice(0)) host.remove();
  // jsdom has no matchMedia; each test installs its own.
  Reflect.deleteProperty(window, "matchMedia");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function screenWidth(narrow: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({
      matches: narrow,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

async function placement(corner = false): Promise<string | null | undefined> {
  const host = document.createElement("section");
  document.body.append(host);
  hosts.push(host);
  const make = () => document.createElement("section");
  render(
    <OverlayRoot
      containers={{
        popover: make(),
        dialog: make(),
        toast: host,
        tooltip: make(),
      }}
    >
      <Toaster corner={corner} />
    </OverlayRoot>,
  );
  act(() => {
    toastApi("Your Computer didn't start");
  });
  await vi.waitFor(() => {
    expect(host.querySelector("[data-sonner-toaster]")).not.toBeNull();
  });
  return host
    .querySelector("[data-sonner-toaster]")
    ?.getAttribute("data-y-position");
}

it("keeps a toast off the bottom edge on a phone, where the composer and a decision card sit", async () => {
  screenWidth(true);
  expect(await placement()).toBe("top");
});

it("shows the notice when ResizeObserver reports during observe", async () => {
  screenWidth(true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      readonly callback: ResizeObserverCallback;
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }
      observe() {
        this.callback([], this);
      }
      unobserve() {
        // This synchronous observer does not retain targets.
      }
      disconnect() {
        // This synchronous observer does not retain targets.
      }
    },
  );
  expect(await placement()).toBe("top");
});

it("keeps a toast top-right on a wide screen", async () => {
  screenWidth(false);
  expect(await placement()).toBe("top");
});

it("puts a corner toast at the bottom on a wide screen, clear of window title bars and their close controls", async () => {
  screenWidth(false);
  expect(await placement(true)).toBe("bottom");
});

it("keeps a corner toast on the top edge on a phone", async () => {
  screenWidth(true);
  expect(await placement(true)).toBe("top");
});

function TopBar() {
  const ref = useAppHeaderRef();
  return <header ref={ref} data-test-top-bar />;
}

function ContentHeader() {
  const ref = useAppHeaderRef();
  return <header ref={ref} />;
}

it.each([0, 27])(
  "clears contiguous shell and window headers with a %ipx host inset",
  async (inset) => {
    screenWidth(true);
    let hostInset = inset;
    const host = document.createElement("section");
    document.body.append(host);
    hosts.push(host);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        const top =
          this === host
            ? hostInset
            : this.hasAttribute("data-test-top-bar")
              ? hostInset
              : this.classList.contains("caps-window-header")
                ? hostInset + 33
                : 300;
        const height = this === host ? 600 : 32;
        return {
          top,
          bottom: top + height,
          left: 0,
          right: 390,
          x: 0,
          y: top,
          width: 390,
          height,
          toJSON: () => ({}),
        };
      },
    );
    const make = () => document.createElement("section");
    render(
      <OverlayRoot
        containers={{
          popover: make(),
          dialog: make(),
          toast: host,
          tooltip: make(),
        }}
      >
        <WindowHeader title="Grove" />
        <TopBar />
        <ContentHeader />
        <Toaster />
      </OverlayRoot>,
    );
    act(() => {
      toastApi("Grove could not be opened");
    });
    await vi.waitFor(() => {
      const toaster = host.querySelector<HTMLElement>("[data-sonner-toaster]");
      expect(toaster?.style.getPropertyValue("--caps-app-header-height")).toBe(
        `${String(inset + 65)}px`,
      );
    });
    hostInset += 19;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    await vi.waitFor(() => {
      const toaster = host.querySelector<HTMLElement>("[data-sonner-toaster]");
      expect(toaster?.style.getPropertyValue("--caps-app-header-height")).toBe(
        `${String(hostInset + 65)}px`,
      );
    });
  },
);
