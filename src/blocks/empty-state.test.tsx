// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, render, requireValue } from "../test-utils/index.js";
import { Button } from "../components/button.js";
import { EmptyState } from "./empty-state.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** jsdom has no matchMedia; the shared motion preference reads it when present. */
function stubMotionPreference(reduce: boolean) {
  vi.stubGlobal("matchMedia", () => ({
    matches: reduce,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("EmptyState", () => {
  it("keeps the secondary action available when the primary action is unavailable", () => {
    const open = vi.fn();
    const create = vi.fn();
    const view = render(
      <EmptyState
        title="Open a saved file"
        description="Choose a file to keep working."
        variant="panel"
        primaryAction={{
          label: "Open notes.md",
          onSelect: open,
          disabled: true,
          disabledReason: "The file is unavailable.",
        }}
        secondaryAction={<Button onClick={create}>New file</Button>}
      />,
    );
    const buttons = view.container.querySelectorAll("button");
    const primary = requireValue(buttons[0], "primary action");
    const secondary = requireValue(buttons[1], "secondary action");
    expect(primary.disabled).toBe(true);
    const reason = primary.getAttribute("aria-describedby");
    expect(reason).not.toBeNull();
    expect(document.getElementById(reason ?? "")?.textContent).toBe(
      "The file is unavailable.",
    );
    act(() => {
      primary.click();
      secondary.click();
    });
    expect(open).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledOnce();
  });

  it("tells a speech visual it is speaking for a moment, then settles", () => {
    vi.useFakeTimers();
    stubMotionPreference(false);
    const seen: boolean[] = [];
    render(
      <EmptyState
        description="The stalls are still going up."
        title="Nothing here yet"
        variant="speech"
        renderVisual={({ speaking }) => {
          seen.push(speaking);
          return <span>{speaking ? "speaking" : "idle"}</span>;
        }}
      />,
    );
    expect(seen.at(-1)).toBe(true);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(seen.at(-1)).toBe(false);
  });

  it("never speaks when motion is reduced, and other variants never speak", () => {
    stubMotionPreference(true);
    const reduced: boolean[] = [];
    render(
      <EmptyState
        description="Quiet."
        title="Reduced"
        variant="speech"
        renderVisual={({ speaking }) => {
          reduced.push(speaking);
          return <span />;
        }}
      />,
    );
    expect(reduced.every((speaking) => !speaking)).toBe(true);
    stubMotionPreference(false);
    const panel: boolean[] = [];
    render(
      <EmptyState
        description="Panel."
        title="Panel"
        variant="panel"
        renderVisual={({ speaking }) => {
          panel.push(speaking);
          return <span />;
        }}
      />,
    );
    expect(panel.every((speaking) => !speaking)).toBe(true);
  });

  it("offers suggestion chips that call back with their own choice", () => {
    const chosen: string[] = [];
    const view = render(
      <EmptyState
        description="Try one."
        suggestions={[
          { label: "a mushroom knight", onSelect: () => chosen.push("knight") },
          { label: "moss on a keyboard", onSelect: () => chosen.push("moss") },
        ]}
        title="Nothing printed"
        variant="panel"
      />,
    );
    const list = requireValue(
      view.container.querySelector("ul[aria-label]"),
      "suggestion list",
    );
    const chips = Array.from(list.querySelectorAll("button"));
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "a mushroom knight",
      "moss on a keyboard",
    ]);
    act(() => {
      chips[1]?.click();
    });
    expect(chosen).toEqual(["moss"]);
  });

  it("tells the visual it is thinking while the host works, and thinking outranks speaking", () => {
    stubMotionPreference(false);
    const seen: { speaking: boolean; thinking: boolean }[] = [];
    const visual = (state: { speaking: boolean; thinking: boolean }) => {
      seen.push(state);
      return <span />;
    };
    render(
      <EmptyState
        description="Working on it."
        thinking
        title="One moment"
        variant="speech"
        renderVisual={visual}
      />,
    );
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((state) => state.thinking && !state.speaking)).toBe(true);
    const idle: boolean[] = [];
    render(
      <EmptyState
        description="Idle."
        title="Idle"
        variant="panel"
        renderVisual={({ thinking }) => {
          idle.push(thinking);
          return <span />;
        }}
      />,
    );
    expect(idle.every((thinking) => !thinking)).toBe(true);
  });

  it("titles a nested absence below the heading it sits under", () => {
    const view = render(
      <EmptyState
        description="Agents use Fungi models until you add a provider key."
        headingLevel={3}
        title="No model keys"
        variant="quiet"
      />,
    );
    const section = requireValue(
      view.container.querySelector("section"),
      "empty state",
    );
    const heading = requireValue(section.querySelector("h3"), "title");
    expect(section.querySelector("h2")).toBeNull();
    expect(heading.className).toBe("empty-state-title");
    expect(section.classList.contains("empty-state-quiet")).toBe(true);
    expect(section.getAttribute("aria-labelledby")).toBe(heading.id);
  });

  it("lists up to four action rows with real shortcuts, and only chosen rows act", () => {
    const opened = vi.fn();
    const blocked = vi.fn();
    const view = render(
      <EmptyState
        actionList={[
          {
            label: "Open Grove",
            shortcut: ["Ctrl", "K", "G"],
            onSelect: opened,
          },
          { label: "Read the docs", meta: "docs", onSelect: vi.fn() },
          { label: "Connect a model", onSelect: blocked, disabled: true },
        ]}
        description="Chats start with an Agent."
        title="No chats yet"
        variant="list"
      />,
    );
    const section = requireValue(
      view.container.querySelector("section"),
      "empty state",
    );
    expect(section.classList.contains("empty-state-list")).toBe(true);
    const rows = Array.from(section.querySelectorAll("button"));
    expect(rows.map((row) => row.textContent)).toEqual([
      "Open GroveCtrl K G",
      "Read the docsdocs",
      "Connect a model",
    ]);
    expect(section.querySelectorAll("kbd")).toHaveLength(0);
    act(() => {
      rows[0]?.click();
      rows[2]?.click();
    });
    expect(opened).toHaveBeenCalledOnce();
    expect(blocked).not.toHaveBeenCalled();
    expect(rows[2]?.disabled).toBe(true);
  });

  it("shows no art unless the host supplies one glyph", () => {
    const view = render(
      <EmptyState description="Nothing." title="Empty" variant="list" />,
    );
    expect(view.container.querySelector(".empty-state-visual")).toBeNull();
    expect(view.container.querySelector(".empty-state-action-list")).toBeNull();
  });

  it("mounts list and quiet states without reading motion tokens", () => {
    // A host whose matchMedia stub has no listeners must not break an empty state.
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    for (const variant of ["list", "quiet"] as const) {
      const view = render(
        <EmptyState description="Nothing." title="Empty" variant={variant} />,
      );
      expect(view.container.querySelector("h2")?.textContent).toBe("Empty");
    }
  });
});
