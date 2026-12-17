import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import process from "node:process";
import { URL } from "node:url";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright";
import { launchIsolatedChromium } from "../../../tooling/proof-runner/isolated-chromium.mjs";
import { TradingCard } from "../dist/components/trading-card.js";
import { Input } from "../dist/components/input.js";

// Only the public component and compiled stylesheet; no Oyster descendant rules.
const styles = await readFile(
  new URL("../dist/styles.css", import.meta.url),
  "utf8",
);
const cards = renderToStaticMarkup(
  h(
    "main",
    null,
    ...[false, true].map((dense) =>
      h(
        "div",
        { key: String(dense), className: "fixture" },
        h(TradingCard, {
          name: "Shiitake",
          stage: "Spore",
          stat: "✦",
          typeLine: "Garden companion",
          art: h("span", null, "Artwork"),
          move: {
            name: "Say hello",
            children: dense
              ? h(
                  "form",
                  null,
                  h("label", { htmlFor: "garden-email" }, "Your email"),
                  h(Input, { id: "garden-email", type: "email" }),
                  h("p", null, "A little room for your next idea."),
                )
              : h("p", null, "Hello, Fernwood Garden Co."),
          },
          setNumber: "001/001",
          rarity: "★",
        }),
      ),
    ),
  ),
);
const browser = await launchIsolatedChromium(chromium, []);
try {
  const page = await browser.newPage();
  await page.setContent(cards);
  await page.addStyleTag({ content: styles });
  // Consumers size the outer card; Caps alone arranges everything inside it.
  await page.addStyleTag({
    content:
      ".fixture{width:400px}@media(max-width:700px){.fixture{width:290px}}",
  });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["latte", "mocha"]) {
      await page.locator("html").evaluate((root, value) => {
        root.dataset.theme = value;
      }, theme);
      const metrics = await page
        .locator(".caps-trading-card")
        .evaluateAll((cards) =>
          cards.map((card) => {
            const box = card.getBoundingClientRect();
            const window = card
              .querySelector(".caps-trading-card-window")
              .getBoundingClientRect();
            const panels = [
              ...card.querySelector(".caps-trading-card-face").children,
            ].map((el) => el.getBoundingClientRect());
            return {
              ratio: box.width / box.height,
              artHeight: window.height,
              nameSize: parseFloat(
                globalThis.getComputedStyle(
                  card.querySelector(".caps-trading-card-name"),
                ).fontSize,
              ),
              moveSize: parseFloat(
                globalThis.getComputedStyle(
                  card.querySelector(".caps-trading-card-move-name"),
                ).fontSize,
              ),
              panelsFit: panels.every(
                (panel, index) =>
                  panel.height > 0 &&
                  panel.top >= box.top &&
                  panel.bottom <= box.bottom &&
                  (index === 0 || panels[index - 1].bottom <= panel.top + 1),
              ),
              fits: card.scrollHeight <= card.clientHeight + 1,
            };
          }),
        );
      const label = `${width}px ${theme}`;
      assert.ok(
        metrics[0].artHeight > metrics[1].artHeight + 10,
        `${label}: artwork must absorb space left by shorter content, without consumer overrides (${metrics.map((m) => m.artHeight)})`,
      );
      for (const card of metrics) {
        assert.ok(
          Math.abs(card.ratio - 63 / 88) < 0.002,
          `${label}: preserve 63/88`,
        );
        assert.ok(
          card.panelsFit && card.fits,
          `${label}: text and form stay visible without overlapping art`,
        );
        assert.ok(
          Math.abs(card.nameSize - (width === 390 ? 18 : 21.6)) < 0.01,
          `${label}: Caps owns responsive name type`,
        );
        assert.equal(
          card.moveSize,
          width === 390 ? 14 : 16,
          `${label}: Caps owns responsive move type`,
        );
      }
    }
  }
} finally {
  await browser.close();
}
process.stdout.write(
  "TradingCard: flexible art, visible text/form, 63/88 and responsive type pass at both widths/themes.\n",
);
