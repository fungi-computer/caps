import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { chromium } from "playwright";
import {
  launchIsolatedChromium,
  portsOf,
} from "../../../tooling/proof-runner/isolated-chromium.mjs";

// Loading never moves a neighbour: buttons keep their width, and a waiting
// screen keeps its height when "Still working…" and Retry appear.
const origin = process.env.CAPS_WORKBENCH_URL ?? "http://127.0.0.1:61004";
const shots = process.env.CAPS_STEADY_LOADING_SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const browser = await launchIsolatedChromium(chromium, portsOf(origin));

/** Every button, wait and neighbour, to a hundredth of a pixel. */
const boxes = (page) =>
  page
    .locator(
      "[data-row] > button, [data-row] > span, [data-row] > .caps-loading-state",
    )
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [x, y, width, height].map((side) => Math.round(side * 100));
      }),
    );

try {
  for (const width of [1440, 390]) {
    for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      const shot = async (name) => {
        if (shots)
          await page.screenshot({
            animations: "disabled",
            path: join(shots, `${name}-${width}-${theme}.png`),
          });
      };
      await page.goto(
        `${origin}/?story=buttons--steady-loading&mode=preview&theme=${theme}`,
      );
      const waits = page.locator('[data-row="waits"]');
      await waits.getByText("Opening Prints…").waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Retry" }).count(),
        0,
      );
      const before = await boxes(page);
      assert.equal(before.length, 15);
      await shot("steady-idle");

      await page.getByRole("button", { name: "Toggle loading" }).click();
      const words = page.locator('[data-row="words"]');
      // The words row says "Saving…"; the loader row keeps its own name.
      await words.getByRole("button", { name: "Saving…" }).first().waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Save changes" }).count(),
        5,
      );
      assert.equal(
        await page.locator("[data-row] .btn .caps-loader").count(),
        10,
      );
      assert.deepEqual(await boxes(page), before, "loading moves nothing");
      assert.deepEqual(
        await page.locator("[data-loading-cover]").evaluateAll((buttons) =>
          buttons.map((button) => {
            const outer = button.getBoundingClientRect();
            const loader = button
              .querySelector(".caps-loader")
              .getBoundingClientRect();
            const off = (start, size) =>
              Math.abs(
                outer[start] +
                  outer[size] / 2 -
                  loader[start] -
                  loader[size] / 2,
              );
            return {
              centred: off("x", "width") < 1 && off("y", "height") < 1,
              shadow: globalThis.getComputedStyle(button).textShadow,
            };
          }),
        ),
        Array.from({ length: 5 }, () => ({ centred: true, shadow: "none" })),
        "each loader sits in its own button and the label leaves no shadow",
      );

      await page.getByRole("button", { name: "Retry" }).nth(1).waitFor();
      assert.equal(await waits.getByText("Still working…").count(), 2);
      assert.deepEqual(await boxes(page), before, "a slow wait moves nothing");
      await shot("steady-loading");

      await page.getByRole("button", { name: "Toggle loading" }).click();
      await words
        .getByRole("button", { name: "Save", exact: true })
        .first()
        .waitFor();
      assert.deepEqual(await boxes(page), before, "finishing moves nothing");
      await page.close();
    }
  }
  globalThis.console.log(
    "Steady loading: five buttons with a loader, five with words, and two slow waits keep every box at 1440 and 390, light and dark.",
  );
} finally {
  await browser.close();
}
