import assert from "node:assert/strict";
import process from "node:process";
import { URL } from "node:url";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright";
import { launchIsolatedChromium } from "../../../tooling/proof-runner/isolated-chromium.mjs";
import { StoreCard } from "../dist/components/store-card.js";
import { ListingDetail } from "../dist/blocks/listing-detail.js";
import { Button } from "../dist/components/button.js";

const styles = await readFile(
  new URL("../dist/styles.css", import.meta.url),
  "utf8",
);
const markup = renderToStaticMarkup(
  createElement(StoreCard, {
    layout: "split",
    variant: "cartridge",
    title: "A small world",
    tagline:
      "Fell the grove, raise walls and brew the first ale before the guests lose patience.",
    cover: createElement("img", {
      src:
        "data:image/svg+xml," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"/>',
        ),
      alt: "World",
    }),
    href: "/play",
    seller: "Made by Ada · 37 plays",
    badges: ["Colony sim", "Staff pick"],
    action: createElement("a", { href: "/play" }, "Play"),
  }),
);
const browser = await launchIsolatedChromium(chromium, []);
try {
  const page = await browser.newPage();
  await page.setContent(markup);
  await page.addStyleTag({ content: styles });
  for (const width of [390, 1440])
    for (const theme of ["latte", "mocha"]) {
      await page.setViewportSize({ width, height: 900 });
      await page.locator("html").evaluate((root, theme) => {
        root.dataset.theme = theme;
      }, theme);
      const layout = await page.locator(".caps-store-card").evaluate((card) => {
        const rect = (selector) => {
          const box = card.querySelector(selector).getBoundingClientRect();
          return { x: box.x, y: box.y, right: box.right, bottom: box.bottom };
        };
        return {
          cover: rect(".caps-store-cover"),
          heading: rect(".caps-store-heading"),
          footer: rect(".caps-store-footer"),
          overflow:
            card.ownerDocument.documentElement.scrollWidth -
            card.ownerDocument.defaultView.innerWidth,
          nestedLinks: card.querySelectorAll("a a").length,
        };
      });
      assert.equal(
        layout.overflow,
        0,
        `${width}/${theme}: horizontal overflow`,
      );
      assert.equal(layout.nestedLinks, 0);
      const imagePosition = await page
        .locator(".caps-store-cover img")
        .evaluate((image) => {
          const style = globalThis.getComputedStyle(image);
          return {
            position: style.objectPosition,
            origin: style.transformOrigin,
          };
        });
      assert.equal(
        imagePosition.position,
        "0% 0%",
        "App pictures keep their top-left words and controls visible",
      );
      assert.equal(
        imagePosition.origin,
        "0px 0px",
        "Hover enlargement keeps the same top-left anchor",
      );
      assert.ok(
        layout.footer.y >= layout.heading.bottom - 1,
        "metadata overlaps description",
      );
      if (width === 1440) {
        assert.ok(
          layout.heading.x >= layout.cover.right - 1,
          "copy must sit beside the cover",
        );
        assert.ok(
          layout.footer.x >= layout.cover.right - 1,
          "metadata and action must sit beside the cover",
        );
      } else {
        assert.ok(
          layout.heading.y >= layout.cover.bottom - 1,
          "mobile copy must follow the cover",
        );
      }
    }
  await page.locator(".caps-store-open").focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await page
      .locator(".caps-store-action a")
      .evaluate((link) => link === link.ownerDocument.activeElement),
    true,
  );
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const icon of [undefined, createElement("span", null, "Mark")]) {
      await page.setContent(
        renderToStaticMarkup(
          createElement(ListingDetail, {
            identity: "server",
            title: "Friday world",
            tagline: "Minecraft",
            facts: [
              { label: "Players online", value: "7 / 20" },
              { label: "Price", value: "$0.03 an hour while awake" },
            ],
            icon,
            action: createElement(
              Button,
              { size: "sm", variant: "outline" },
              "Start server",
            ),
          }),
        ),
      );
      await page.addStyleTag({ content: styles });
      const alignment = await page
        .locator(".caps-listing-detail")
        .evaluate((article) => {
          const body = article.getBoundingClientRect();
          const action = article
            .querySelector(".caps-listing-detail-action button")
            .getBoundingClientRect();
          return { right: body.right, actionRight: action.right };
        });
      assert.ok(
        Math.abs(alignment.right - alignment.actionRight) <= 1,
        `${width}, icon ${Boolean(icon)}: action belongs at the detail's right edge`,
      );
    }
    const factHeights = await page
      .locator(".caps-listing-facts > div")
      .evaluateAll((rows) =>
        rows.map((row) => row.getBoundingClientRect().height),
      );
    assert.equal(factHeights.length, 2);
    assert.ok(
      factHeights.every((height) => height <= 32),
      "Listing facts stay within one 32px row",
    );
    await page.setContent(
      renderToStaticMarkup(
        createElement(StoreCard, {
          density: "compact",
          title: "Prints",
          tagline: "Make pictures",
          seller: "Fungi",
          action: createElement(
            Button,
            { size: "sm", variant: "outline" },
            "Install $4.99",
          ),
        }),
      ),
    );
    await page.addStyleTag({ content: styles });
    const footer = await page.locator(".caps-store-footer").boundingBox();
    assert.ok(
      footer && footer.height <= 32,
      "Compact metadata has one 32px footer line",
    );
    const control = page.locator(".caps-store-action button");
    await control.focus();
    assert.ok(
      await control.evaluate(
        (button) =>
          Number.parseFloat(
            globalThis.getComputedStyle(button).outlineOffset,
          ) <= 0,
      ),
      "Compact footer focus stays inside the card edge",
    );
    assert.equal(
      await page.evaluate(
        () =>
          globalThis.document.documentElement.scrollWidth <=
          globalThis.innerWidth,
      ),
      true,
    );
  }
  process.stdout.write(
    "PASS StoreCard split and compact footer, optional-icon detail alignment: 390/1440, separate keyboard controls\n",
  );
} finally {
  await browser.close();
}
