import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render } from "../test-utils/index.js";
import { AppGrid } from "./launcher-grid.js";

afterEach(cleanup);
it("keeps an installed App's context actions outside its launch button", () => {
  const launch = vi.fn();
  const fork = vi.fn();
  const { container } = render(
    <AppGrid
      items={[
        {
          id: "notes",
          label: "Notes",
          icon: <span />,
          onSelect: launch,
          actions: <button onClick={fork}>Fork</button>,
        },
      ]}
    />,
  );
  const action = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Fork",
  );
  expect(
    action,
    "context action must remain separately reachable",
  ).toBeTruthy();
  expect(action?.parentElement?.closest("button")).toBeNull();
  act(() => {
    action?.click();
  });
  expect(fork).toHaveBeenCalledOnce();
  expect(launch).not.toHaveBeenCalled();
});
