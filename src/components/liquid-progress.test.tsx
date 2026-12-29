// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { LiquidProgress } from "./liquid-progress.js";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
// jsdom draws nothing; the progress element still states the amount.
HTMLCanvasElement.prototype.getContext = () => null;

describe("LiquidProgress", () => {
  it("keeps a real progress element that states each new amount", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const show = (value: number) => {
      act(() => {
        root.render(
          <LiquidProgress
            tone="info"
            className="bar"
            aria-label="Credit"
            value={value}
            max={100}
          />,
        );
      });
    };
    show(62);
    const bar = host.querySelector("progress");
    expect(bar?.value).toBe(62);
    expect(bar?.getAttribute("aria-label")).toBe("Credit");
    expect(
      host.querySelector(".caps-liquid.bar")?.getAttribute("data-tone"),
    ).toBe("info");
    show(40);
    expect(host.querySelector("progress")).toBe(bar);
    expect(bar?.value).toBe(40);
    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
