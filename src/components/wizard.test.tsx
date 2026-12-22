import { act } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, requireValue } from "../test-utils/index.js";
import { Wizard } from "./wizard.js";
afterEach(cleanup);

test("validation blocks Next while keeping Back and earlier steps usable", () => {
  const change = vi.fn();
  const view = render(
    <Wizard
      steps={[
        { id: "one", title: "One", content: "First" },
        { id: "two", title: "Two", content: "Second" },
        { id: "three", title: "Three", content: "Third" },
      ]}
      current="two"
      onStepChange={change}
      nextDisabled
    />,
  );
  const buttons = [...view.container.querySelectorAll("button")];
  const next = requireValue(
    buttons.find((button) => button.textContent === "Next"),
    "Next button",
  );
  const back = requireValue(
    buttons.find((button) => button.textContent === "Back"),
    "Back button",
  );
  expect(next.disabled).toBe(true);
  expect(back.disabled).toBe(false);
  act(() => {
    next.click();
  });
  expect(change).not.toHaveBeenCalled();
  act(() => {
    back.click();
  });
  expect(change).toHaveBeenCalledWith("one");
});

test("plain progress names the current step without turning steps into buttons", () => {
  const change = vi.fn();
  const view = render(
    <Wizard
      navigation="progress"
      steps={[
        { id: "one", title: "One", content: "First" },
        { id: "two", title: "Two", content: "Second" },
        { id: "three", title: "Three", content: "Third" },
      ]}
      current="two"
      onStepChange={change}
      nextDisabled
    />,
  );
  const progress = requireValue(
    view.container.querySelector("nav"),
    "Progress",
  );
  expect(progress.textContent).toContain("2 of 3");
  expect(progress.textContent).toContain("Two");
  expect(progress.querySelector("button")).toBeNull();
  const section = requireValue(
    view.container.querySelector("section:not([hidden])"),
    "Current step",
  );
  expect(section.getAttribute("aria-label")).toBe("Two");
  const buttons = [...view.container.querySelectorAll("button")];
  const back = requireValue(
    buttons.find((button) => button.textContent === "Back"),
    "Back",
  );
  const next = requireValue(
    buttons.find((button) => button.textContent === "Next"),
    "Next",
  );
  expect(next.disabled).toBe(true);
  act(() => {
    next.click();
  });
  expect(change).not.toHaveBeenCalled();
  act(() => {
    back.click();
  });
  expect(change).toHaveBeenCalledWith("one");
});

test("plain progress preserves the final action and busy navigation guard", () => {
  const change = vi.fn();
  const view = render(
    <Wizard
      navigation="progress"
      steps={[{ id: "last", title: "Review", content: "Check the price" }]}
      current="last"
      onStepChange={change}
      disabled
      actions={<button disabled>Create</button>}
    />,
  );
  expect(view.container.querySelector("nav")?.textContent).toContain("1 of 1");
  expect(view.container.textContent).toContain("Create");
  const back = requireValue(
    view.container.querySelector<HTMLButtonElement>(
      ".caps-wizard-actions button",
    ),
    "Back",
  );
  expect(back.disabled).toBe(true);
  act(() => {
    back.click();
  });
  expect(change).not.toHaveBeenCalled();
});
