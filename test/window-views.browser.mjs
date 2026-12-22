import assert from "node:assert/strict";
import console from "node:console";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { chromium } from "playwright";
import {
  launchIsolatedChromium,
  portsOf,
} from "../../../tooling/proof-runner/isolated-chromium.mjs";
import { measureChrome } from "../test-utils/measure-chrome.mjs";

const origin = process.env.CAPS_WORKBENCH_URL ?? "http://127.0.0.1:61004";
const shots = process.env.APP_CHROME_SHOTS;
const browser = await launchIsolatedChromium(chromium, portsOf(origin));
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.goto(`${origin}/?story=layouts--window-views&mode=preview`);
  const pane = page.locator(".caps-window");
  await pane.waitFor();
  if (shots) await mkdir(shots, { recursive: true });
  for (const theme of ["latte", "mocha"]) {
    for (const [name, width, height] of [
      ["1440", 1440, 900],
      ["float", 600, 480],
      ["390", 390, 844],
    ]) {
      await page.setViewportSize({
        width: name === "float" ? 1440 : width,
        height: name === "float" ? 900 : height,
      });
      await page.goto(
        `${origin}/?story=layouts--${name === "float" ? "window-views-float" : "window-views"}&mode=preview&theme=${theme === "mocha" ? "dark" : "light"}`,
      );
      await pane.waitFor();
      await page.waitForFunction(
        (value) =>
          globalThis.document
            .querySelector(".caps-window")
            ?.closest("[data-theme]")
            ?.getAttribute("data-theme") === value,
        theme,
      );
      if (name === "float") {
        const box = await pane.boundingBox();
        assert.ok(box);
        assert.equal(Math.round(box.width), 600);
        assert.equal(Math.round(box.height), 480);
        assert.equal(await pane.getAttribute("data-floating"), "true");
      }
      await page.waitForFunction(
        () =>
          globalThis.document
            .querySelector(".caps-window-views")
            ?.getAttribute("data-presentation") !== "auto",
      );
      await measureChrome(page, ".caps-window");
      if (name === "1440") {
        const sizes = await pane
          .locator(".caps-window-header")
          .evaluate((header) => {
            const font = (node) => globalThis.getComputedStyle(node).fontSize;
            return {
              title: font(header.querySelector(".caps-window-name")),
              views: [...header.querySelectorAll('[role="tab"]')].map(font),
              commands: [
                ...header.querySelectorAll(
                  ".caps-window-commands > .caps-button",
                ),
              ].map(font),
            };
          });
        assert.ok(
          parseFloat(sizes.title) >= 14,
          "readable Caps small header text",
        );
        assert.ok(sizes.views.length > 0);
        assert.deepEqual(
          sizes.views,
          sizes.views.map(() => sizes.title),
        );
        assert.deepEqual(
          sizes.commands,
          sizes.commands.map(() => sizes.title),
        );
      }
      const inset = await pane
        .locator("[data-chrome-content]")
        .evaluate((body) => {
          const text = body.ownerDocument.createRange();
          text.selectNodeContents(body);
          return (
            text.getBoundingClientRect().left -
            body.getBoundingClientRect().left
          );
        });
      assert.ok(inset >= 12, `fixture content has normal padding: ${inset}px`);
      const handle = await pane.locator(".caps-window-title").boundingBox();
      assert.ok(handle && handle.width >= 64, "64px drag handle survives");
      const state = await pane
        .locator(".caps-window-header .caps-window-statuses")
        .count();
      const mode = await pane
        .locator(".caps-window-views")
        .getAttribute("data-presentation");
      if (mode !== "labels") {
        assert.equal(state, 0, "secondary controls leave before view labels");
        assert.equal(
          await pane.locator("footer .caps-window-statuses").count(),
          1,
        );
      }
      if (shots)
        await (name === "float" ? pane : page).screenshot({
          path: join(shots, `caps-${theme}-${name}.png`),
        });
    }
  }
  for (const [story, count] of [
    ["window-views-two", 2],
    ["window-views-six", 6],
  ]) {
    await page.goto(`${origin}/?story=layouts--${story}&mode=preview`);
    await pane.waitFor();
    for (const width of [1440, 600, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await page.waitForTimeout(100);
      await measureChrome(page, ".caps-window");
      assert.equal(
        await pane.locator("[data-view-measure] > span").count(),
        count,
      );
    }
  }
  await page.goto(`${origin}/?story=layouts--window-views&mode=preview`);
  await pane.waitFor();
  // Resize the same window through every measured stage, then grow it back.
  const seen = new Set();
  let spilledWithLabels = false;
  for (const width of [
    1440, 600, 520, 500, 480, 460, 440, 420, 400, 390, 320, 220, 1440,
  ]) {
    await page.setViewportSize({ width, height: 600 });
    await page.waitForTimeout(100);
    const mode = await pane
      .locator(".caps-window-views")
      .getAttribute("data-presentation");
    seen.add(mode);
    if (
      mode === "labels" &&
      (await pane.locator("footer .caps-window-statuses").count()) === 1
    )
      spilledWithLabels = true;
  }
  assert.deepEqual([...seen].sort(), ["icons", "labels", "menu"]);
  assert.ok(
    spilledWithLabels,
    "footer overflow retains view labels before degrading them",
  );
  assert.equal(
    await pane.locator("header .caps-window-statuses").count(),
    1,
    "growing restores secondary controls",
  );
  const first = pane.getByRole("tab", { name: "History", exact: true });
  await first.focus();
  await page.keyboard.press("ArrowLeft");
  await pane
    .getByRole("tab", { name: "Changes", exact: true, selected: true })
    .waitFor();
  await page.setViewportSize({ width: 220, height: 600 });
  await pane.getByRole("button", { name: "View: Changes" }).click();
  await page
    .getByRole("menuitemradio", { name: "Branches", exact: true })
    .click();
  await pane.getByRole("button", { name: "View: Branches" }).waitFor();
  await page.goto(`${origin}/?story=layouts--window-view-path&mode=preview`);
  await pane.waitFor();
  await page.evaluate(() => globalThis.document.fonts.ready);
  const descending = new Map();
  const readLayout = async (width) => {
    await page.setViewportSize({ width, height: 600 });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          globalThis.requestAnimationFrame(() =>
            globalThis.requestAnimationFrame(resolve),
          ),
        ),
    );
    await measureChrome(page, ".caps-window");
    const contained = await pane
      .locator(".caps-window-header")
      .evaluate((header) => {
        const bar = header.getBoundingClientRect();
        return [...header.querySelectorAll("button")].every((button) => {
          const box = button.getBoundingClientRect();
          return (
            box.width === 0 ||
            box.height === 0 ||
            (box.top >= bar.top - 0.5 &&
              box.bottom <= bar.bottom + 0.5 &&
              box.left >= bar.left - 0.5 &&
              box.right <= bar.right + 0.5)
          );
        });
      });
    assert.ok(
      contained,
      `path + views at ${width}px keeps controls inside one bar`,
    );
    return [
      await pane
        .locator(".caps-window-views")
        .getAttribute("data-presentation"),
      await pane.locator("footer .caps-window-statuses").count(),
    ];
  };
  for (const width of [1440, 600, 460, 390])
    descending.set(width, await readLayout(width));
  for (const width of [390, 460, 600, 1440])
    assert.deepEqual(
      await readLayout(width),
      descending.get(width),
      `path + views at ${width}px does not depend on resize direction`,
    );
  // The host can put a narrow App window on a wide desktop.
  await page.setViewportSize({ width: 1440, height: 900 });
  await pane.evaluate((element) => {
    element.style.width = "390px";
  });
  await page.waitForFunction(() =>
    [
      ...globalThis.document.querySelectorAll(
        '.caps-window-crumb-item:not([data-caps-crumb-position="current"])',
      ),
    ].every((element) => element.getBoundingClientRect().width === 0),
  );
  const currentLabel = pane.locator(
    '.caps-window-crumb-item[data-caps-crumb-position="current"] .caps-window-crumb-label',
  );
  assert.ok(
    await currentLabel.isVisible(),
    "the current object stays visible in a desktop split",
  );
  assert.ok(
    (await currentLabel.innerText()).length > 1,
    "the trail does not collapse to one initial",
  );
  await measureChrome(page, ".caps-window");
  await pane.evaluate((element) => {
    element.style.width = "";
  });
  const touch = await browser.newContext({ hasTouch: true, isMobile: true });
  try {
    const finger = await touch.newPage();
    for (const width of [1440, 600, 390]) {
      await finger.setViewportSize({ width, height: 900 });
      await finger.goto(`${origin}/?story=layouts--window-views&mode=preview`);
      const header = finger.locator(".caps-window-header");
      await header.locator(".caps-window-views").waitFor();
      assert.equal((await header.boundingBox())?.height, 44);
      for (const button of await header
        .locator('.caps-button:visible, [role="tab"]:visible')
        .all()) {
        const box = await button.boundingBox();
        assert.ok(
          box && box.width >= 44 && box.height >= 44,
          "coarse-pointer header targets stay 44px",
        );
      }
      const title = await header.locator(".caps-window-title").boundingBox();
      assert.ok(
        title && title.width >= 64,
        "touch header retains its drag floor",
      );
    }
  } finally {
    await touch.close();
  }
  console.log(
    "PASS WindowViews: measured labels → footer spill → icons → menu, resize restoration, keyboard/menu selection, 32px chrome at 1440/600/390 light/dark",
  );
} finally {
  await browser.close();
}
