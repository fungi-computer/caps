import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { cleanup } from "../test-utils/index.js";
import { Button } from "./button.js";

/**
 * jsdom has no layout, so a stand-in lays a button out: 8px per character,
 * 20px per icon, plus whatever room its parent hands it. Screen rects carry the
 * ancestor scale; `offsetWidth` stays in layout pixels like the real thing.
 */
const layout = { hidden: false, scale: 1, room: 0 };
let glides: { from: string; to: string }[] = [];
let cancels = 0;
let running: { onfinish: (() => void) | null }[] = [];
const roots: { unmount: () => void }[] = [];

function cssWidth(button: HTMLElement) {
  if (layout.hidden) return 0;
  return (
    8 * button.textContent.length +
    20 * button.querySelectorAll("svg").length +
    layout.room
  );
}

beforeEach(() => {
  layout.hidden = false;
  layout.scale = 1;
  layout.room = 0;
  glides = [];
  running = [];
  cancels = 0;
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
    function (this: HTMLElement) {
      return cssWidth(this);
    },
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const width = this instanceof HTMLElement ? cssWidth(this) : 0;
      return new DOMRect(0, 0, width * layout.scale, 30 * layout.scale);
    },
  );
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value(this: Element, frames: Keyframe[]) {
      const [first, last] = frames;
      glides.push({ from: String(first?.width), to: String(last?.width) });
      const animation = {
        cancel() {
          cancels += 1;
        },
        onfinish: null,
        oncancel: null,
      };
      running.push(animation);
      return animation;
    },
  });
});

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => {
      root.unmount();
    });
  }
  cleanup();
  document.body.innerHTML = "";
  Reflect.deleteProperty(Element.prototype, "animate");
  vi.restoreAllMocks();
});

function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  return {
    host,
    show: (ui: ReactNode) => {
      act(() => {
        root.render(ui);
      });
    },
  };
}

it("does not tween when a re-render brings the same text in new children", () => {
  const view = mount();
  view.show(<Button>{["Add ", "beat"]}</Button>);
  // The parent hands the button more room; the words are unchanged.
  layout.room = 40;
  view.show(<Button>{["Add ", "beat"]}</Button>);
  view.show(
    <Button>
      <span>Add beat</span>
    </Button>,
  );
  expect(glides).toEqual([]);
  expect(cancels).toBe(0);
});

it("does not tween from zero when a button is shown after being hidden", () => {
  layout.hidden = true;
  const view = mount();
  view.show(
    <div style={{ display: "none" }}>
      <Button>{["Add ", "beat"]}</Button>
    </div>,
  );
  layout.hidden = false;
  view.show(
    <div>
      <Button>{["Add ", "beat"]}</Button>
    </div>,
  );
  view.show(
    <div>
      <Button>{["Add ", "beat"]}</Button>
    </div>,
  );
  expect(glides).toEqual([]);
});

it("glides between layout widths under a scaled ancestor", () => {
  layout.scale = 1.15;
  const view = mount();
  view.show(<Button>Save</Button>);
  view.show(<Button>Saving now</Button>);
  expect(glides).toEqual([{ from: "32px", to: "80px" }]);
});

it("still glides when the label text changes", () => {
  const view = mount();
  view.show(<Button>Save</Button>);
  view.show(<Button>Saving…</Button>);
  expect(glides).toEqual([{ from: "32px", to: "56px" }]);
});

it("covers its label with the loader, so loading changes no width", () => {
  const view = mount();
  view.show(<Button>Save</Button>);
  view.show(<Button loading>Save</Button>);
  const button = view.host.querySelector("button");
  expect(button?.hasAttribute("data-loading-cover")).toBe(true);
  expect(button?.querySelectorAll(".caps-loader")).toHaveLength(1);
  // The label stays in the layout and stays the button's name.
  expect(button?.textContent).toBe("Save");
  view.show(<Button>Save</Button>);
  expect(button?.hasAttribute("data-loading-cover")).toBe(false);
});

it("reserves its loading words before it loads, without putting them in the page", () => {
  const view = mount();
  view.show(<Button loadingLabel="Saving…">Save</Button>);
  const button = view.host.querySelector("button");
  expect(button?.textContent).toBe("Save");
  const reserve = button?.querySelector(".caps-button-reserve");
  expect(reserve?.getAttribute("data-words")).toBe("Saving…");
  expect(reserve?.getAttribute("aria-hidden")).toBe("true");
  view.show(
    <Button loading loadingLabel="Saving…">
      Save
    </Button>,
  );
  expect(button?.disabled).toBe(true);
  expect(button?.hasAttribute("data-loading-cover")).toBe(false);
  expect(button?.querySelector('[data-face="loading"]')?.textContent).toBe(
    "Saving…",
  );
  expect(
    button?.querySelector('[data-face="label"]')?.getAttribute("aria-hidden"),
  ).toBe("true");
});

it("reserves the words of its result, too", () => {
  const view = mount();
  view.show(<Button resultLabel="Saved">Save</Button>);
  expect(
    view.host.querySelector(".caps-button-reserve")?.getAttribute("data-words"),
  ).toBe("Saved");
  expect(view.host.textContent).toBe("Save");
});

it("still glides into the result beat", () => {
  const view = mount();
  view.show(<Button resultLabel="Saved">Save</Button>);
  glides = [];
  view.show(
    <Button result="done" resultLabel="Saved">
      Save
    </Button>,
  );
  expect(glides.length).toBeGreaterThan(0);
});

it("refuses a loading link's activation without losing its focus", () => {
  const view = mount();
  const click = vi.fn();
  const capture = vi.fn();
  const childCapture = vi.fn();
  view.show(
    <Button asChild loading onClickCapture={capture}>
      <a href="#saved" onClick={click} onClickCapture={childCapture}>
        Save
      </a>
    </Button>,
  );
  const link = view.host.querySelector("a");
  if (link === null) throw new Error("Missing Save link");
  link.focus();
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  act(() => {
    link.dispatchEvent(event);
  });
  expect(event.defaultPrevented).toBe(true);
  expect(click).not.toHaveBeenCalled();
  expect(capture).not.toHaveBeenCalled();
  expect(childCapture).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(link);
  view.show(
    <Button asChild onClickCapture={capture}>
      <a href="#saved" onClick={click} onClickCapture={childCapture}>
        Save
      </a>
    </Button>,
  );
  act(() => {
    link.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
  });
  expect(click).toHaveBeenCalledOnce();
  expect(capture).toHaveBeenCalledOnce();
  expect(childCapture).toHaveBeenCalledOnce();
});
