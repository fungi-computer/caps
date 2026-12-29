import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";

import { cleanup } from "../test-utils/index.js";
import { translate } from "../test-utils/translate.js";
import { AppStatusBar, StatusBarChip } from "../blocks/app-status-bar.js";
import { Alert } from "./alert.js";
import { Button } from "./button.js";
import { CodeInput } from "./code-input.js";
import { FactRow } from "./data-list.js";
import { FieldSet } from "./field.js";
import { KeycapButton } from "./keycap.js";
import { Callout } from "./technonomicon.js";

const roots: { unmount: () => void }[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  cleanup();
  document.body.replaceChildren();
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

const icon = <svg data-icon />;

/** Each pair is one component before and after something beside its words changes. */
const changes: [string, ReactNode, ReactNode][] = [
  [
    "Button starts loading",
    <Button>Send</Button>,
    <Button loading>Send</Button>,
  ],
  [
    "Button with an icon starts loading",
    <Button>{icon}Send</Button>,
    <Button loading>{icon}Send</Button>,
  ],
  [
    "Button gains loading words",
    <Button>Send</Button>,
    <Button loading loadingLabel="Sending…">
      Send
    </Button>,
  ],
  [
    "Button with loading words starts loading",
    <Button loadingLabel="Sending…">Send</Button>,
    <Button loading loadingLabel="Sending…">
      Send
    </Button>,
  ],
  [
    "Button gains a result",
    <Button>Send</Button>,
    <Button result="done">Send</Button>,
  ],
  [
    "Button gains the caller's icon",
    <Button>{null}Send</Button>,
    <Button>{icon}Send</Button>,
  ],
  [
    "Button loses the caller's words",
    <Button>{icon}Send</Button>,
    <Button>{icon}</Button>,
  ],
  ["Alert gains a title", <Alert>Body</Alert>, <Alert title="T">Body</Alert>],
  [
    "Alert gains a description",
    <Alert>Body</Alert>,
    <Alert description="D">Body</Alert>,
  ],
  [
    "FactRow gains an icon",
    <FactRow label="Plan">x</FactRow>,
    <FactRow icon={icon} label="Plan">
      x
    </FactRow>,
  ],
  [
    "FieldSet gains an icon",
    <FieldSet legend="Plan">x</FieldSet>,
    <FieldSet icon={icon} legend="Plan">
      x
    </FieldSet>,
  ],
  [
    "Callout gains a title",
    <Callout kind="plan">Body</Callout>,
    <Callout kind="plan" title="T">
      Body
    </Callout>,
  ],
  [
    "KeycapButton gains a lamp before its readout",
    <KeycapButton label={null} readout="3" />,
    <KeycapButton label="Dig" pressed readout="3" />,
  ],
  [
    "StatusBarChip loses its readout",
    <AppStatusBar>
      <StatusBarChip label="Jobs" readout="3" />
    </AppStatusBar>,
    <AppStatusBar>
      <StatusBarChip label="Jobs" />
    </AppStatusBar>,
  ],
  [
    "AppStatusBar with bare words gains an attachment",
    <AppStatusBar>Saved</AppStatusBar>,
    <AppStatusBar attachment={icon}>Saved</AppStatusBar>,
  ],
  [
    "AppStatusBar loses its bare words",
    <AppStatusBar end="x">Saved</AppStatusBar>,
    <AppStatusBar end="x">{null}</AppStatusBar>,
  ],
];

it.each(changes)("survives a translated page: %s", (_name, before, after) => {
  const view = mount();
  view.show(before);
  translate(view.host);
  view.show(after);
  translate(view.host);
  view.show(before);
});

const code = (value: string) => (
  <CodeInput aria-label="Code" value={value} onValueChange={() => undefined} />
);

it("lets digits be deleted, replaced and pasted on a translated page", () => {
  const view = mount();
  view.show(code("12"));
  act(() => {
    view.host.querySelector("input")?.focus();
  });
  // Delete one, delete all, paste a whole code, replace it, clear it.
  for (const value of ["12", "1", "", "345678", "9", "908172", ""]) {
    view.show(code(value));
    const shown = view.host.querySelector(".caps-code-slots")?.textContent;
    expect(shown).toBe(value);
    translate(view.host);
  }
});

it("keeps one element per run of words, so the text stays where it was put", () => {
  const view = mount();
  view.show(<Button loading>Send</Button>);
  const button = view.host.querySelector("button");
  expect(button?.lastElementChild?.classList.contains("caps-loader")).toBe(
    true,
  );
  expect(button?.firstElementChild?.textContent).toBe("Send");
  view.show(<Button>Add ${4}</Button>);
  const words = view.host.querySelector("button")?.children;
  expect(words).toHaveLength(1);
  expect(words?.[0]?.textContent).toBe("Add $4");
});
