// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, requireValue } from "../test-utils/index.js";
import { WindowViews } from "./window-views.js";

afterEach(cleanup);
it("keeps one selected tab stop and wraps keyboard selection", () => {
  const select = vi.fn();
  function Views() {
    const [value, setValue] = useState("a");
    return (
      <WindowViews
        items={[
          { id: "a", label: "Alpha" },
          { id: "b", label: "Beta" },
        ]}
        value={value}
        presentation="labels"
        onChange={(id) => {
          select(id);
          setValue(id);
        }}
      />
    );
  }
  const view = render(<Views />);
  const alpha = requireValue(
    view.container.querySelector<HTMLButtonElement>(
      '[role="tab"][aria-label="Alpha"]',
    ),
    "Alpha",
  );
  const beta = requireValue(
    view.container.querySelector<HTMLButtonElement>(
      '[role="tab"][aria-label="Beta"]',
    ),
    "Beta",
  );
  expect(alpha.tabIndex).toBe(0);
  expect(beta.tabIndex).toBe(-1);
  act(() => {
    alpha.focus();
    alpha.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
  });
  expect(document.activeElement).toBe(beta);
  expect(beta.getAttribute("aria-selected")).toBe("true");
  expect(alpha.tabIndex).toBe(-1);
  act(() => {
    beta.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true }),
    );
  });
  expect(document.activeElement).toBe(alpha);
  expect(select.mock.calls).toEqual([["b"], ["a"]]);
});
it("retains accessible names and tooltips when only icons are shown", () => {
  const view = render(
    <WindowViews
      items={[{ id: "a", label: "Alpha", hint: "G A", icon: <svg /> }]}
      value="a"
      onChange={() => undefined}
      presentation="icons"
    />,
  );
  const tab = requireValue(
    view.container.querySelector('[role="tab"]'),
    "icon tab",
  );
  expect(tab.getAttribute("aria-label")).toBe("Alpha");
  expect(tab.getAttribute("title")).toBe("Alpha · G A");
  expect(tab.textContent).toBe("");
});

it("retains intrinsic label space while resizing through automatic presentations", () => {
  let resize: () => void = () => undefined;
  let room = 160;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(measure: () => void) {
        resize = measure;
      }
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
  const width = vi
    .spyOn(HTMLElement.prototype, "offsetWidth", "get")
    .mockReturnValue(120);
  const available = vi
    .spyOn(HTMLElement.prototype, "clientWidth", "get")
    .mockImplementation(() => room);
  try {
    const view = render(
      <WindowViews
        items={[
          { id: "a", label: "Alpha", icon: <svg /> },
          { id: "b", label: "Beta", icon: <svg /> },
        ]}
        value="a"
        onChange={() => undefined}
      />,
    );
    const root = requireValue(
      view.container.querySelector<HTMLDivElement>(".caps-window-views"),
      "view control",
    );
    expect(root.style.flexBasis).toBe("120px");
    expect(root.getAttribute("data-presentation")).toBe("labels");
    room = 80;
    act(() => {
      resize();
    });
    expect(root.getAttribute("data-presentation")).toBe("icons");
    room = 30;
    act(() => {
      resize();
    });
    expect(root.getAttribute("data-presentation")).toBe("menu");
    expect(root.style.flexBasis).toBe("120px");
    room = 160;
    act(() => {
      resize();
    });
    expect(root.getAttribute("data-presentation")).toBe("labels");
  } finally {
    cleanup();
    width.mockRestore();
    available.mockRestore();
    vi.unstubAllGlobals();
  }
});
