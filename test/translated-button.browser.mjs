import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import {
  launchIsolatedChromium,
  portsOf,
} from "../../../tooling/proof-runner/isolated-chromium.mjs";
import { startProofServer } from "../../../tooling/proof-runner/proof-server.mjs";

// A browser's page translation moves every text node into a `<font>` of its
// own. A button that then starts or stops loading must not take the page down.
const shots = process.env.CAPS_TRANSLATED_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const server = await startProofServer(createServer, {
  configFile: false,
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
});
await server.listen();
const origin = server.resolvedUrls?.local[0];
assert.ok(origin, "fixture server has an origin");
const browser = await launchIsolatedChromium(chromium, portsOf(origin));

const translate = (page, root = "#cases") =>
  page.evaluate((selector) => {
    const { document, NodeFilter } = globalThis;
    const walker = document.createTreeWalker(
      document.querySelector(selector),
      NodeFilter.SHOW_TEXT,
    );
    const texts = [];
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (text.data.trim() && !text.parentElement.closest("font"))
        texts.push(text);
    }
    for (const text of texts) {
      const font = document.createElement("font");
      text.replaceWith(font);
      font.append(text);
    }
    return texts.length;
  }, root);

const sizes = (page) =>
  page.locator("#cases > button").evaluateAll((buttons) =>
    buttons.map((button) => {
      const { width, height } = button.getBoundingClientRect();
      return [Math.round(width * 100) / 100, Math.round(height * 100) / 100];
    }),
  );

async function open(options, path = "", ready = "#cases > button") {
  const page = await browser.newPage({ reducedMotion: "reduce", ...options });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL(`test/translated-button.html${path}`, origin).href);
  await page.locator(ready).first().waitFor();
  return { page, errors };
}

async function survives(path, label) {
  const { page, errors } = await open({}, path);
  assert.ok((await translate(page)) > 0, "the mimic moved some text");
  for (const turn of [1, 2, 3]) {
    await page.locator("#toggle").click();
    assert.deepEqual(errors, [], `${label}, change ${turn}`);
    await translate(page);
    assert.equal(await page.locator("#cases > button").count(), 6);
  }
  await page.close();
}

/** Delete, type over and paste digits where the slots' text was moved. */
async function codeSurvives() {
  const { page, errors } = await open({});
  const field = page.getByRole("textbox", { name: "Code" });
  const slots = page.locator(".caps-code-slots");
  await field.focus();
  await page.keyboard.press("End");
  for (const [edit, shown] of [
    [() => page.keyboard.press("Backspace"), "1"],
    [() => page.keyboard.press("Backspace"), ""],
    [() => field.fill("345678"), "345678"],
    [() => field.press("Shift+Home").then(() => field.press("9")), "9"],
    [() => field.fill("908172"), "908172"],
    [() => field.fill(""), ""],
  ]) {
    await translate(page, "#code");
    await edit();
    assert.deepEqual(errors, [], `code input showing "${shown}"`);
    assert.equal(await slots.textContent(), shown);
  }
  await page.close();
}

/**
 * Accessible names of every component that wraps bare words. The expected file
 * was recorded from the components before they wrapped anything.
 */
async function namesUnchanged() {
  const { page, errors } = await open({}, "?names", "main");
  await page.getByText("Build failed").first().waitFor();
  await page.locator("[data-sonner-toast]").waitFor();
  await page.getByRole("button", { name: /queue/iu }).click();
  await page.getByRole("menu").waitFor();
  const said = `${await page.locator("body").ariaSnapshot()}\n`;
  const expected = new URL("translated-names.aria.txt", import.meta.url);
  if (process.env.CAPS_RECORD_NAMES) await writeFile(expected, said);
  assert.equal(said, await readFile(expected, "utf8"));
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  // Looks first, so a run on code that crashes still leaves its pictures.
  for (const width of [1280, 400]) {
    for (const theme of ["latte", "mocha"]) {
      const { page } = await open({ viewport: { width, height: 360 } });
      await page.evaluate((value) => {
        globalThis.document.documentElement.dataset.theme = value;
      }, theme);
      let idle;
      for (const state of ["idle", "loading"]) {
        if (state === "loading") await page.locator("#toggle").click();
        await page.mouse.move(0, 0);
        const measured = await sizes(page);
        process.stdout.write(
          `SIZES ${width} ${theme} ${state} ${JSON.stringify(measured)}\n`,
        );
        if (shots)
          await page.screenshot({
            animations: "disabled",
            path: resolve(shots, `${state}-${width}-${theme}.png`),
          });
        // Loading never changes how tall a button is.
        const heights = measured.map(([, height]) => height);
        idle ??= heights;
        assert.deepEqual(heights, idle);
      }
      await page.close();
    }
  }
  await namesUnchanged();
  await codeSurvives();
  await survives("", "from idle");
  await survives("?busy", "from loading");
  process.stdout.write("PASS: buttons survive a translated page\n");
} finally {
  await browser.close();
  await server.close();
}
