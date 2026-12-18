// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, render, requireValue } from "../test-utils/index.js";
import { PermissionGrid } from "./permission-grid.js";

afterEach(cleanup);

describe("PermissionGrid", () => {
  it("reads as one named row per capability with state in words", () => {
    const view = render(
      <PermissionGrid
        caption="Website channel"
        sections={[
          {
            id: "session",
            label: "Session",
            rows: [
              {
                id: "browser",
                label: "Visitor browser commands",
                mark: <svg data-mark="browser" />,
                state: "allowed",
                stateLabel: "On",
                scope: "Default",
              },
              {
                id: "computer",
                label: "Computers and Home files",
                mark: <svg />,
                state: "denied",
                stateLabel: "Off",
                scope: "Owner grant",
                control: <button type="button">Allow Computers</button>,
              },
            ],
          },
        ]}
      />,
    );
    const table = requireValue(view.queryBySelector("table"), "a table");
    const rows = [...table.querySelectorAll("tbody tr[data-state]")];
    expect(rows.map((row) => row.getAttribute("data-state"))).toEqual([
      "allowed",
      "denied",
    ]);
    expect(
      [...table.querySelectorAll("tbody th[scope='row']")].map(
        (cell) => cell.textContent,
      ),
    ).toEqual(["Visitor browser commands", "Computers and Home files"]);
    // One line per row: no index column and no second-line family label.
    expect(rows[0]?.textContent).not.toContain("01");
    expect(rows[0]?.textContent).toContain("On");
    expect(rows[1]?.textContent).toContain("Off");
    expect(view.queryByText("Session")).not.toBeNull();
    // A narrow sheet cuts a long scope; its whole text stays in the title.
    expect(
      rows[1]
        ?.querySelector(".caps-permission-grid-scope")
        ?.getAttribute("title"),
    ).toBe("Owner grant");
    const mark = requireValue(
      view.queryBySelector("[data-mark='browser']"),
      "the decorative mark",
    );
    expect(mark.closest("[aria-hidden='true']")).not.toBeNull();
    // A control column appears only when some row carries a control.
    expect(table.querySelectorAll("col")).toHaveLength(5);
    expect(view.queryByText("Allow Computers")).not.toBeNull();
  });

  it("omits the control column when no row is editable", () => {
    const view = render(
      <PermissionGrid
        caption="Owner Session"
        sections={[
          {
            id: "owner",
            rows: [
              {
                id: "browser",
                label: "Browser",
                mark: null,
                state: "allowed",
                stateLabel: "On",
                scope: "Owner",
              },
            ],
          },
        ]}
      />,
    );
    expect(
      requireValue(view.queryBySelector("table"), "a table").querySelectorAll(
        "col",
      ),
    ).toHaveLength(4);
  });

  it("shares one table across sections and hides a collapsed section's rows", () => {
    const onOpenChange = vi.fn();
    const row = (id: string) => ({
      id,
      label: id,
      mark: null,
      state: "allowed" as const,
      stateLabel: "On",
      scope: "This App",
    });
    const view = render(
      <PermissionGrid
        caption="Bazaar"
        sections={[
          { id: "asks", label: "Bazaar asks for", rows: [row("first")] },
          {
            id: "other",
            label: "Other permissions · 1",
            rows: [row("second")],
            collapse: { open: false, onOpenChange },
          },
        ]}
      />,
    );
    expect(view.container.querySelectorAll("table")).toHaveLength(1);
    expect(view.queryByText("first")).not.toBeNull();
    expect(view.queryByText("second")).toBeNull();
    const toggle = requireValue(
      view.queryBySelector("button[aria-expanded]"),
      "the collapse button",
    );
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });
});
