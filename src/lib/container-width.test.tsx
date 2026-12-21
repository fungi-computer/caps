// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "../test-utils/index.js";
import { useContainerWidth } from "./container-width.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("follows the container without a viewport resize and retains its width while hidden", () => {
  let width = 1440;
  let notify: () => void = vi.fn();
  const disconnect = vi.fn();
  const observe = vi.fn();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
    () => width,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        notify = () => {
          callback([], this);
        };
      }
      observe = observe;
      unobserve = vi.fn();
      disconnect = disconnect;
    },
  );
  function Probe() {
    const [element, setElement] = useState<HTMLDivElement | null>(null);
    const measured = useContainerWidth(element);
    return <div ref={setElement}>{measured}</div>;
  }
  const view = render(<Probe />);
  expect(view.container.textContent).toBe("1440");
  const viewport = window.innerWidth;
  for (const [next, expected] of [
    [470, "470"],
    [0, "470"],
    [1200, "1200"],
  ] as const) {
    act(() => {
      width = next;
      notify();
    });
    expect(view.container.textContent).toBe(expected);
    expect(window.innerWidth).toBe(viewport);
  }
  expect(observe).toHaveBeenCalledTimes(1);
  cleanup();
  expect(disconnect).toHaveBeenCalledTimes(1);
});
