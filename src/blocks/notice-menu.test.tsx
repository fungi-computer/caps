import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireKey, render, requireValue } from "../test-utils/index.js";
import { NoticeMenu, noticeAge } from "./notice-menu.js";
import type { NoticeEntry } from "./notice.js";

afterEach(cleanup);

const now = 1_000_000_000;

function entry(id: string, extra: Partial<NoticeEntry> = {}): NoticeEntry {
  return {
    id,
    tone: "error",
    title: `Title ${id}`,
    cause: "Your Computer is offline.",
    reference: "ref_1",
    count: 1,
    actions: [{ id: "retry", label: "Retry" }],
    at: now - 120_000,
    unread: true,
    resolved: false,
    inert: false,
    ...extra,
  };
}

function setup(entries: readonly NoticeEntry[], showSource = false) {
  const spies = {
    onOpenChange: vi.fn(),
    onAction: vi.fn(),
    onClear: vi.fn(),
  };
  const view = render(
    <NoticeMenu
      entries={entries}
      unread={entries.filter((row) => row.unread).length}
      dotTone="error"
      busy={false}
      now={now}
      showSource={showSource}
      {...spies}
    />,
  );
  const bell = requireValue(
    view.container.querySelector<HTMLButtonElement>(".caps-notice-bell"),
    "bell",
  );
  return { ...view, ...spies, bell };
}

describe("noticeAge", () => {
  it("reads as now, minutes, hours and days", () => {
    expect(noticeAge(now - 5_000, now)).toBe("now");
    expect(noticeAge(now - 120_000, now)).toBe("2m");
    expect(noticeAge(now - 3 * 3_600_000, now)).toBe("3h");
    expect(noticeAge(now - 2 * 86_400_000, now)).toBe("2d");
  });
});

describe("NoticeMenu", () => {
  it("names the unread count on the bell and shows a dot, never a number", () => {
    const { bell, container } = setup([entry("a"), entry("b")]);
    expect(bell.getAttribute("aria-label")).toBe("Notifications, 2 unread");
    expect(bell.getAttribute("aria-haspopup")).toBe("dialog");
    expect(container.querySelector(".caps-notice-bell-dot")).not.toBeNull();
    expect(bell.textContent).toBe("");
  });

  it("opens a dialog, tells the host, and Escape returns focus to the bell", () => {
    const { bell, container, onOpenChange } = setup([entry("a")]);
    act(() => {
      bell.click();
    });
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(bell.getAttribute("aria-expanded")).toBe("true");
    const dialog = requireValue(
      container.querySelector('[role="dialog"]'),
      "dialog",
    );
    expect(dialog.getAttribute("aria-label")).toBe("Notifications");
    act(() => {
      fireKey(document, { key: "Escape" });
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(document.activeElement).toBe(bell);
  });

  it("shows the cause once, the source only when asked, and the first action", () => {
    const row = entry("a", {
      source: { label: "Inkcap" },
      count: 3,
    });
    const hidden = setup([row]);
    act(() => {
      hidden.bell.click();
    });
    expect(hidden.container.textContent).not.toContain("Inkcap");
    expect(hidden.container.textContent).toContain("2m ×3");
    expect(hidden.container.textContent).toContain("Retry");
    cleanup();
    const shown = setup([row], true);
    act(() => {
      shown.bell.click();
    });
    expect(shown.container.textContent).toContain("Inkcap");
    // The closed row says why on its own line; opening it says it once, in full.
    const cause = "Your Computer is offline.";
    expect(
      shown.container.querySelector(".caps-notice-row-cause")?.textContent,
    ).toBe(cause);
    act(() => {
      shown.container
        .querySelector<HTMLButtonElement>(".caps-notice-row-toggle")
        ?.click();
    });
    expect(shown.container.querySelector(".caps-notice-row-cause")).toBeNull();
    expect(shown.container.textContent.split(cause).length).toBe(2);
  });

  it("runs the row action and clears", () => {
    const { bell, container, onAction, onClear } = setup([entry("a")]);
    act(() => {
      bell.click();
    });
    const retry = requireValue(
      [...container.querySelectorAll("button")].find(
        (node) => node.textContent === "Retry",
      ),
      "Retry",
    );
    act(() => {
      retry.click();
    });
    expect(onAction).toHaveBeenCalledWith("a", "retry");
    const clear = requireValue(
      [...container.querySelectorAll("button")].find(
        (node) => node.textContent === "Clear",
      ),
      "Clear",
    );
    act(() => {
      clear.click();
    });
    expect(onClear).toHaveBeenCalled();
  });

  it("expands a row in place to its reference and drops actions once resolved", () => {
    const { bell, container } = setup([entry("a", { resolved: true })]);
    act(() => {
      bell.click();
    });
    expect(container.textContent).toContain("Resolved");
    expect(container.textContent).not.toContain("Retry");
    const toggle = requireValue(
      container.querySelector<HTMLButtonElement>(".caps-notice-row-toggle"),
      "toggle",
    );
    act(() => {
      toggle.click();
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("Ref ref_1");
  });

  it("says all caught up when empty", () => {
    const { bell, container } = setup([]);
    act(() => {
      bell.click();
    });
    expect(container.textContent).toContain("All caught up.");
  });

  it("expands one row at a time to the full cause and reference", () => {
    const { bell, container } = setup([
      entry("a", { cause: "Cause A is long and complete." }),
      entry("b", {
        cause: "Cause B is long and complete.",
        reference: "ref_b",
      }),
    ]);
    act(() => {
      bell.click();
    });
    const toggles = [
      ...container.querySelectorAll<HTMLButtonElement>(
        ".caps-notice-row-toggle",
      ),
    ];
    act(() => {
      toggles[0]?.click();
    });
    act(() => {
      toggles[1]?.click();
    });
    expect(toggles[0]?.getAttribute("aria-expanded")).toBe("false");
    expect(toggles[1]?.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelectorAll(".caps-notice-detail").length).toBe(1);
    expect(container.textContent).toContain("Ref ref_b");
  });

  it("shows an action once: on the row, or under the cause when expanded", () => {
    const { bell, container } = setup([entry("a")]);
    act(() => {
      bell.click();
    });
    const retries = () =>
      [...container.querySelectorAll("button")].filter(
        (node) => node.textContent === "Retry",
      ).length;
    expect(retries()).toBe(1);
    act(() => {
      container
        .querySelector<HTMLButtonElement>(".caps-notice-row-toggle")
        ?.click();
    });
    expect(retries()).toBe(1);
  });
});
