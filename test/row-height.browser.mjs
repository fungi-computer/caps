import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mkdir } from "node:fs/promises";
import process from "node:process";
import { join } from "node:path";
import { URL } from "node:url";
import { chromium } from "playwright";
import { launchIsolatedChromium } from "../../../tooling/proof-runner/isolated-chromium.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WindowHeader, WindowActions } from "../dist/components/window.js";
import { AppStatusBar } from "../dist/blocks/app-status-bar.js";
import { LoadingState } from "../dist/blocks/loading-state.js";
import { Stat } from "../dist/components/stat.js";
import { Button } from "../dist/components/button.js";

// Rows stay at 32px at every window width. Only a touch-first device
// (`pointer: coarse`) grows them to 44px. Each App runs in its own frame, so
// two windows side by side must not read as a phone.
const shots = process.env.CAPS_ROW_SHOTS;
const noop = () => undefined;
const windowMarkup = renderToStaticMarkup(
  createElement(
    "section",
    { className: "caps-window" },
    createElement(WindowHeader, {
      title: "Backpack",
      density: "compact",
      handleProps: {},
      primary: [
        { id: "run", label: "Run", icon: "play" },
        {
          id: "queued",
          label: "Queued",
          disabled: true,
          statusTone: "warning",
        },
      ],
      actions: createElement(WindowActions, {
        title: "Backpack",
        onClose: noop,
        onMinimize: noop,
        onToggleMaximize: noop,
      }),
    }),
    createElement(
      "div",
      { style: { padding: "8px" } },
      createElement(
        "button",
        { type: "button", className: "btn caps-button caps-button-filled" },
        "Take",
      ),
      createElement(
        Button,
        { size: "sm", variant: "outline", "data-compact-control": "detach" },
        "Detach",
      ),
      createElement(
        Button,
        { size: "sm", asChild: true },
        createElement(
          "a",
          { href: "#workspace", "data-compact-control": "workspace" },
          "Open workspace",
        ),
      ),
      createElement(
        "button",
        {
          type: "button",
          className: "caps-keycap-button",
          "data-density": "compact",
          "data-compact-key": "",
        },
        "Rotate",
      ),
      createElement(LoadingState, {
        framed: false,
        size: "sm",
        message: "Loading usage",
        className: "px-xl py-xs",
        "data-loading-inset": "usage",
      }),
      createElement(LoadingState, {
        framed: false,
        size: "sm",
        message: "Loading file",
        className: "p-md",
        "data-loading-inset": "file",
      }),
      createElement(Stat, {
        label: "Recorded awake today",
        value: "2h 14m",
        density: "compact",
        appearance: "plain",
      }),
      createElement(
        "p",
        { "data-stat-note": "" },
        "Billed per second while awake.",
      ),
    ),
    createElement(
      AppStatusBar,
      null,
      createElement(
        "button",
        {
          type: "button",
          className: "caps-keycap-button",
        },
        "Ready",
      ),
    ),
  ),
);
const css = await readFile(
  new URL("../dist/styles.css", import.meta.url),
  "utf8",
);
// Stipe supplies the spacing scale in a host; the bar's height reads it.
const tokens = ":root{--spacing-2xl:2rem}";
const frameDoc = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${tokens}</style><style>${css}</style><body style="margin:0">${windowMarkup}</body>`;

// iPhone Safari zooms the page into any text field below 16px. The App styles
// here are the two that used to win over a component's own size: a utility
// class and an unlayered App rule.
const fields = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><style>.palette input{font:14px sans-serif}</style><body>
<input class="input caps-input" data-field="caps input">
<input class="input caps-input input-sm text-sm" data-field="small caps input">
<div class="palette"><input data-field="raw input"></div>
<textarea class="textarea text-sm" data-field="textarea with a utility"></textarea>
<select class="select caps-select" data-field="select"><option>One</option></select>
<div contenteditable="true" style="font-size:12px" data-field="editable"></div>
<label style="font-size:12px" data-label>Label</label>
</body>`;
const fieldSizes = (frame) =>
  frame.evaluate(() =>
    [...globalThis.document.querySelectorAll("[data-field]")].map((field) => ({
      name: field.dataset.field,
      size: parseFloat(globalThis.getComputedStyle(field).fontSize),
    })),
  );
async function assertTouchFields(frame) {
  await frame.setContent(fields);
  const sizes = await fieldSizes(frame);
  assert.equal(sizes.length, 6);
  for (const { name, size } of sizes)
    assert.ok(size >= 16, `${name} zooms an iPhone at ${size}px`);
  assert.equal(
    await frame
      .locator("[data-label]")
      .evaluate((label) => globalThis.getComputedStyle(label).fontSize),
    "12px",
    "only places that take text grow",
  );
}

async function measure(frame) {
  const measured = await frame.evaluate(() => {
    const height = (selector) =>
      globalThis.document.querySelector(selector).getBoundingClientRect()
        .height;
    return {
      loading: [
        ...globalThis.document.querySelectorAll("[data-loading-inset]"),
      ].map((el) => {
        const style = globalThis.getComputedStyle(el);
        return {
          name: el.dataset.loadingInset,
          left: style.paddingLeft,
          top: style.paddingTop,
        };
      }),
      pendingOutline: (() => {
        const style = globalThis.getComputedStyle(
          globalThis.document.querySelector(
            ".caps-window-header .caps-button:disabled",
          ),
        );
        return {
          width: style.outlineWidth,
          style: style.outlineStyle,
          offset: style.outlineOffset,
        };
      })(),
      width: globalThis.innerWidth,
      header: height(".caps-window-header"),
      // The title is a drag handle and leaves room for the header border.
      // Measure a real Caps control for the touch-target requirement.
      headerButton: height(".caps-window-header .caps-button"),
      handleFits: (() => {
        const handle = globalThis.document
          .querySelector(".caps-window-title")
          .getBoundingClientRect();
        const header = globalThis.document
          .querySelector(".caps-window-header")
          .getBoundingClientRect();
        return handle.top >= header.top && handle.bottom <= header.bottom;
      })(),
      statusBar: height(".caps-app-status-bar"),
      statusKeyFits: (() => {
        const bar = globalThis.document
          .querySelector(".caps-app-status-bar")
          .getBoundingClientRect();
        const key = globalThis.document
          .querySelector(".caps-app-status-bar .caps-keycap-button")
          .getBoundingClientRect();
        return key.top >= bar.top && key.bottom <= bar.bottom;
      })(),
      bodyButton: height(".caps-window > div .caps-button"),
      compactControls: [
        ...globalThis.document.querySelectorAll("[data-compact-control]"),
      ].map((element) => {
        const box = element.getBoundingClientRect();
        return {
          name: element.dataset.compactControl,
          width: box.width,
          height: box.height,
        };
      }),
      compactKey: height("[data-compact-key]"),
      stat: (() => {
        const label = globalThis.document.querySelector(".caps-stat-plain dt");
        const value = globalThis.document.querySelector(".caps-stat-plain dd");
        const note = globalThis.document.querySelector("[data-stat-note]");
        return {
          label: label.getBoundingClientRect().left,
          value: value.getBoundingClientRect().left,
          note: note.getBoundingClientRect().left,
          fontSize: globalThis.getComputedStyle(value).fontSize,
        };
      })(),
    };
  });
  assert.deepEqual(
    measured.loading,
    [
      { name: "usage", left: "24px", top: "4px" },
      { name: "file", left: "12px", top: "12px" },
    ],
    "unframed LoadingState honours caller padding",
  );
  assert.equal(
    measured.pendingOutline.style,
    "none",
    "a disabled header action has one border without an extra rim",
  );
  assert.ok(
    measured.handleFits,
    "the title handle fits inside the header border",
  );
  assert.equal(
    measured.stat.label,
    measured.stat.note,
    "plain Stat label aligns with surrounding copy",
  );
  assert.equal(
    measured.stat.value,
    measured.stat.note,
    "plain Stat value aligns with surrounding copy",
  );
  assert.equal(
    measured.stat.fontSize,
    "18px",
    "plain compact Stat uses the tool scale",
  );
  return measured;
}

const browser = await launchIsolatedChromium(chromium, []);
try {
  // Desktop: two narrow App frames side by side in a wide viewport.
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 800 },
  });
  const page = await desktop.newPage();
  await page.setContent(
    `<body style="margin:0;display:flex">${[1, 2]
      .map(
        () =>
          `<iframe style="width:600px;height:300px;border:0" srcdoc="${frameDoc.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"></iframe>`,
      )
      .join("")}</body>`,
  );
  await page.waitForFunction(() =>
    [...globalThis.document.querySelectorAll("iframe")].every((f) =>
      f.contentDocument?.querySelector(".caps-app-status-bar"),
    ),
  );
  if (shots) {
    await mkdir(shots, { recursive: true });
    await page.screenshot({
      path: join(shots, "side-by-side.png"),
      clip: { x: 0, y: 0, width: 1440, height: 180 },
    });
  }
  for (const handle of await page.locator("iframe").elementHandles()) {
    const frame = await handle.contentFrame();
    const m = await measure(frame);
    assert.equal(
      m.stat.label,
      m.stat.note,
      "plain Stat label aligns with surrounding copy",
    );
    assert.equal(
      m.stat.value,
      m.stat.note,
      "plain Stat value aligns with surrounding copy",
    );
    assert.equal(
      m.stat.fontSize,
      "18px",
      "plain compact Stat uses the tool scale",
    );
    for (const control of m.compactControls)
      assert.equal(control.height, 32, `${control.name} desktop row`);
    assert.ok(m.width < 640, `frame is narrow (${m.width})`);
    assert.ok(m.header <= 32, `side-by-side header ${m.header}`);
    assert.ok(m.headerButton <= 32, `side-by-side button ${m.headerButton}`);
    assert.ok(m.statusBar <= 32, `side-by-side status bar ${m.statusBar}`);
    assert.ok(m.bodyButton <= 40, `side-by-side body button ${m.bodyButton}`);
    assert.equal(m.compactKey, 32, `side-by-side compact key ${m.compactKey}`);
  }

  await desktop.close();

  // A 390px viewport with a mouse is still 32px.
  const mouse = await browser.newContext({
    viewport: { width: 390, height: 800 },
  });
  const mousePage = await mouse.newPage();
  await mousePage.setContent(frameDoc);
  const mouseRows = await measure(mousePage);
  for (const control of mouseRows.compactControls)
    assert.equal(control.height, 32, `${control.name} narrow mouse row`);
  assert.ok(mouseRows.header <= 32, `390 mouse header ${mouseRows.header}`);
  assert.ok(
    mouseRows.headerButton <= 32,
    `390 mouse button ${mouseRows.headerButton}`,
  );
  assert.ok(
    mouseRows.statusBar <= 32,
    `390 mouse status bar ${mouseRows.statusBar}`,
  );
  assert.ok(
    mouseRows.bodyButton <= 40,
    `390 mouse body button ${mouseRows.bodyButton}`,
  );
  assert.equal(
    mouseRows.compactKey,
    32,
    `390 mouse compact key ${mouseRows.compactKey}`,
  );
  if (shots) await mousePage.screenshot({ path: join(shots, "mouse-390.png") });
  await mousePage.setContent(fields);
  assert.equal(
    (await fieldSizes(mousePage)).find(({ name }) => name === "raw input").size,
    14,
    "a mouse keeps the App's own field size",
  );
  await mouse.close();

  // Touch-first bars and their controls reach 44px.
  const touch = await browser.newContext({
    viewport: { width: 390, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const touchPage = await touch.newPage();
  await touchPage.setContent(frameDoc);
  assert.equal(
    await touchPage.evaluate(
      () => globalThis.matchMedia("(pointer: coarse)").matches,
    ),
    true,
  );
  const touchRows = await measure(touchPage);
  if (shots) await touchPage.screenshot({ path: join(shots, "touch-390.png") });
  for (const control of touchRows.compactControls)
    assert.ok(
      control.height >= 44 && control.width >= 44,
      `${control.name} touch target: ${control.width}x${control.height}`,
    );
  assert.ok(
    touchRows.headerButton >= 44,
    `touch button ${touchRows.headerButton}`,
  );
  assert.equal(
    touchRows.statusBar,
    44,
    `touch status bar ${touchRows.statusBar}`,
  );
  assert.ok(
    touchRows.statusKeyFits,
    "status controls fit inside the touch bar",
  );
  assert.ok(
    touchRows.bodyButton >= 44,
    `touch body button ${touchRows.bodyButton}`,
  );
  assert.ok(
    touchRows.compactKey >= 44,
    `touch compact key ${touchRows.compactKey}`,
  );
  await assertTouchFields(touchPage);
  await touch.close();
  globalThis.console.log(
    "Row height: compact bars stay 32px; touch controls reach 44px; touch text fields are at least 16px; plain Stat aligns with surrounding copy.",
  );
} finally {
  await browser.close();
}
