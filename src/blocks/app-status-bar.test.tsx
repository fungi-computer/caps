import { act, createRef } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, requireValue } from "../test-utils/index.js";
import {
  AppStatusBar,
  AppStatusControl,
  StatusBarChip,
  StatusBarGrip,
} from "./app-status-bar.js";
import { OverlayRoot } from "../components/overlay-root.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/dropdown-menu.js";

afterEach(cleanup);

/** A desktop's layers: any part may ask every open popup to close. */
function sharedDismissal() {
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dismiss: () => {
      for (const listener of listeners) listener();
    },
  };
}

const chip = (container: HTMLElement, name: string) =>
  requireValue(
    [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === name,
    ),
    name,
  );

it("runs an action chip and forwards its ref", () => {
  const onClick = vi.fn();
  const ref = createRef<HTMLButtonElement>();
  const view = render(
    <AppStatusBar>
      <StatusBarChip ref={ref} label="Ports" title="Ports" onClick={onClick} />
    </AppStatusBar>,
  );
  const ports = chip(view.container, "Ports");
  expect(ref.current).toBe(ports);
  expect(ports.getAttribute("type")).toBe("button");
  expect(ports.hasAttribute("aria-pressed")).toBe(false);
  act(() => {
    ports.click();
  });
  expect(onClick).toHaveBeenCalledOnce();
});

it("says a toggle chip's state and keeps an icon chip named by its label", () => {
  const view = render(
    <>
      <StatusBarChip label="Wrap" pressed />
      <StatusBarChip label="Follow" pressed={false} />
      <StatusBarChip label="Access" icon={<svg />} expanded={false} />
    </>,
  );
  expect(chip(view.container, "Wrap").getAttribute("aria-pressed")).toBe(
    "true",
  );
  expect(chip(view.container, "Follow").getAttribute("aria-pressed")).toBe(
    "false",
  );
  const access = chip(view.container, "Access");
  expect(access.getAttribute("aria-expanded")).toBe("false");
  expect(
    access
      .querySelector(".caps-status-bar-chip-icon")
      ?.getAttribute("aria-hidden"),
  ).toBe("true");
});

it("serves as a menu trigger and reports the open menu", () => {
  const view = render(
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger render={<StatusBarChip label="Branch" />} />
      <DropdownMenuContent>
        <DropdownMenuItem>main</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  const branch = chip(view.container, "Branch");
  act(() => {
    branch.click();
  });
  expect(branch.getAttribute("aria-expanded")).toBe("true");
});

it("ends the bar with a named, focusable resize grip that forwards pointer props", () => {
  const onPointerDown = vi.fn();
  const view = render(
    <AppStatusBar
      end="Saved"
      grip={<StatusBarGrip onPointerDown={onPointerDown} />}
    >
      <StatusBarChip label="Ports" />
    </AppStatusBar>,
  );
  const bar = requireValue(view.container.querySelector("footer"), "bar");
  const grip = requireValue(
    bar.querySelector<HTMLButtonElement>('button[aria-label="Resize window"]'),
    "grip",
  );
  expect(bar.lastElementChild).toBe(grip);
  expect(grip.getAttribute("type")).toBe("button");
  expect(grip.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  act(() => {
    grip.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  });
  expect(onPointerDown).toHaveBeenCalledOnce();
});

it("draws each kind of declared item and reports how it was used", () => {
  const used = vi.fn();
  const items = [
    { kind: "text", id: "live", text: "Live", tone: "success" },
    { kind: "button", id: "activity", text: "Activity", count: 2, busy: true },
    { kind: "button", id: "folder", text: "prints", icon: "folder" },
    { kind: "button", id: "idle", text: "Idle", count: 0, disabled: true },
    { kind: "toggle", id: "wrap", text: "Wrap", pressed: true },
  ] as const;
  const view = render(
    <AppStatusBar>
      {items.map((item) => (
        <AppStatusControl
          key={item.id}
          item={item}
          container={null}
          onUse={(key) => {
            used(item.id, key?.tagName);
          }}
        />
      ))}
    </AppStatusBar>,
  );
  const button = (name: string) =>
    requireValue(
      [...view.container.querySelectorAll("button")].find((candidate) =>
        candidate.textContent.startsWith(name),
      ),
      name,
    );
  expect(view.container.textContent).toContain("Live");
  expect(button("Activity").textContent).toBe("Activity2");
  expect(button("Idle").textContent).toBe("Idle");
  expect(button("Wrap").getAttribute("aria-pressed")).toBe("true");
  act(() => {
    button("Activity").click();
    button("Idle").click();
    button("Wrap").click();
  });
  expect(used.mock.calls).toEqual([
    ["activity", "BUTTON"],
    ["wrap", undefined],
  ]);
});

it("draws options that say whether they are current as choices, and the rest as actions", async () => {
  const view = render(
    <AppStatusBar>
      <AppStatusControl
        item={{
          kind: "menu",
          id: "sort",
          text: "Sort",
          options: [
            { id: "new", text: "Newest", checked: true },
            { id: "old", text: "Oldest", checked: false },
            { id: "pick", text: "Choose…" },
          ],
        }}
        container={null}
        onUse={() => undefined}
      />
    </AppStatusBar>,
  );
  act(() => {
    chip(view.container, "Sort").click();
  });
  const choices = await vi.waitFor(() => {
    const found = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    ];
    expect(found).toHaveLength(2);
    return found;
  });
  expect(
    choices.map((choice) => [
      choice.textContent,
      choice.getAttribute("aria-checked"),
    ]),
  ).toEqual([
    ["Newest", "true"],
    ["Oldest", "false"],
  ]);
  expect(
    [...document.querySelectorAll('[role="menuitem"]')].map(
      (action) => action.textContent,
    ),
  ).toEqual(["Choose…"]);
});

it("draws a plain text readout in a part that can shorten on its own", () => {
  const view = render(
    <AppStatusBar>
      <AppStatusControl
        item={{ id: "path", kind: "text", text: "/field-notes/src/garden.ts" }}
        container={null}
        onUse={() => undefined}
      />
    </AppStatusBar>,
  );
  const readout = requireValue(
    view.container.querySelector('[role="status"]'),
    "readout",
  );
  const text = requireValue(
    readout.querySelector(".caps-app-status-item-text"),
    "text part",
  );
  expect(text.textContent).toBe("/field-notes/src/garden.ts");
});

it("uses the existing searchable picker for an Agent without a Computer", async () => {
  const used = vi.fn();
  const view = render(
    <AppStatusControl
      item={{
        kind: "picker",
        id: "computer",
        text: "Computer",
        plural: "Computers",
        value: null,
        placeholder: "Choose a Computer",
        options: Array.from({ length: 40 }, (_, index) => ({
          id: `computer-${String(index)}`,
          text: `Computer ${String(index)}`,
        })),
      }}
      container={null}
      onUse={used}
    />,
  );
  act(() => {
    chip(view.container, "Choose a Computer").click();
  });
  const choices = await vi.waitFor(() => {
    const found =
      document.querySelectorAll<HTMLButtonElement>('[role="option"]');
    expect(found).toHaveLength(40);
    return found;
  });
  act(() => {
    requireValue(choices[39], "last Computer").click();
  });
  expect(used).toHaveBeenCalledExactlyOnceWith(null, "computer-39");
});

it("opens a footer picker or menu that closes every other popup, and keeps it open", async () => {
  const { subscribe, dismiss } = sharedDismissal();
  const body = document.body;
  const picker = (id: string, text: string, option: string) => (
    <AppStatusControl
      item={{
        kind: "picker",
        id,
        text,
        plural: `${text}s`,
        value: null,
        placeholder: `Choose ${text}`,
        options: [{ id: option, text: option }],
      }}
      container={body}
      onMenuOpen={dismiss}
      onUse={vi.fn()}
    />
  );
  const view = render(
    <OverlayRoot
      containers={{ popover: body, dialog: body, toast: body, tooltip: body }}
      subscribeDismiss={subscribe}
    >
      <AppStatusBar>
        {picker("home", "Computer", "Workbench")}
        {picker("agent", "Agent", "Gardener")}
        <AppStatusControl
          item={{
            kind: "menu",
            id: "more",
            text: "More",
            options: [{ id: "rename", text: "Rename" }],
          }}
          container={body}
          onMenuOpen={dismiss}
          onUse={vi.fn()}
        />
      </AppStatusBar>
    </OverlayRoot>,
  );
  const press = async (name: string) => {
    await act(async () => {
      chip(view.container, name).click();
      await Promise.resolve();
    });
  };
  const shown = () =>
    [...body.querySelectorAll('[role="option"], [role="menuitem"]')].map(
      (choice) => choice.textContent,
    );
  await press("Choose Computer");
  await vi.waitFor(() => {
    expect(shown()).toEqual(["Workbench"]);
  });
  await press("Choose Agent");
  await vi.waitFor(() => {
    expect(shown()).toEqual(["Gardener"]);
  });
  await press("More");
  await vi.waitFor(() => {
    expect(shown()).toEqual(["Rename"]);
  });
  await press("Choose Computer");
  await vi.waitFor(() => {
    expect(shown()).toEqual(["Workbench"]);
  });
});

it("gives App-declared Computer and Agent pickers a mark beside their named choice", () => {
  const view = render(
    <AppStatusBar>
      {[
        {
          id: "computer",
          text: "Computer",
          plural: "Computers",
          name: "Workbench",
        },
        { id: "agent", text: "Agent", plural: "Agents", name: "Gardener" },
      ].map(({ id, text, plural, name }) => (
        <AppStatusControl
          key={id}
          container={null}
          item={{
            kind: "picker",
            id,
            text,
            plural,
            value: id,
            placeholder: `Choose ${text}`,
            options: [{ id, text: name }],
          }}
          onUse={() => undefined}
        />
      ))}
    </AppStatusBar>,
  );
  for (const [noun, name] of [
    ["Computer", "Workbench"],
    ["Agent", "Gardener"],
  ] as const) {
    const trigger = requireValue(
      view.container.querySelector<HTMLButtonElement>(
        `button[aria-label="${noun}: ${name}"]`,
      ),
      "named picker",
    );
    expect(trigger.title).toBe(`${noun}: ${name}`);
    expect(trigger.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(trigger.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    expect(
      trigger.querySelector(".caps-status-bar-picker-label")?.textContent,
    ).toBe(name);
  }
});
