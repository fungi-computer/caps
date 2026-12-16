import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Surface } from "../dist/components/surface.js";
import { Select } from "../dist/components/select.js";
import { KeycapButton } from "../dist/components/keycap.js";
import { launchIsolatedChromium } from "../../../tooling/proof-runner/isolated-chromium.mjs";

const css = await readFile(
  new globalThis.URL("../dist/styles.css", import.meta.url),
  "utf8",
);
const browser = await launchIsolatedChromium(chromium, []);
try {
  const page = await browser.newPage({
    viewport: { width: 600, height: 600 },
    reducedMotion: "reduce",
  });
  for (const theme of ["mocha", "latte"]) {
    await page.setContent(
      renderToStaticMarkup(
        h(
          "html",
          { "data-theme": theme },
          h(
            "body",
            {
              style: {
                margin: 0,
                padding: 32,
                background: "var(--color-base-200)",
              },
            },
            h(
              Surface,
              {
                id: "frame",
                style: { width: 300, height: 120, marginBottom: 40 },
              },
              "Surface",
            ),
            h(
              Select,
              { id: "select", style: { width: 200, marginBottom: 40 } },
              h("option", {}, "Computer"),
            ),
            h(KeycapButton, {
              id: "key",
              label: "Build",
              style: { width: 200 },
            }),
          ),
        ),
      ),
    );
    await page.addStyleTag({ content: css });
    for (const id of ["frame", "select", "key"]) {
      const box = await page.locator(`#${id}`).boundingBox();
      assert.ok(box);
      const png = await page.screenshot({
        clip: { x: box.x, y: box.y, width: box.width, height: box.height + 16 },
        animations: "disabled",
      });
      const samples = await page.evaluate(
        async ({ image, height, frame }) => {
          const source = new globalThis.Image();
          source.src = image;
          await source.decode();
          const canvas = globalThis.document.createElement("canvas");
          canvas.width = source.width;
          canvas.height = source.height;
          const context = canvas.getContext("2d");
          context.drawImage(source, 0, 0);
          const x = Math.floor(source.width / 2);
          const brightness = (y) => {
            const p = context.getImageData(x, y, 1, 1).data;
            return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
          };
          return {
            edge: brightness(Math.ceil(height) + (frame ? 3 : 0)),
            background: brightness(Math.ceil(height) + 12),
            face: brightness(Math.floor(height / 2)),
          };
        },
        {
          image: `data:image/png;base64,${png.toString("base64")}`,
          height: box.height,
          frame: id === "frame",
        },
      );
      if (theme === "mocha") {
        assert.ok(
          samples.edge <=
            (id === "key" ? samples.face : samples.background) + 1,
          `${theme} ${id}: the lower edge must not glow against the background: ${JSON.stringify(samples)}`,
        );
      } else if (id === "key") {
        assert.ok(
          samples.edge < samples.face,
          `latte retains its shaded plastic lip: ${JSON.stringify(samples)}`,
        );
      }
    }
  }
  globalThis.console.log(
    "PASS: real Surface, Select and Keycap lower edges stay dark in mocha; latte retains its plastic key lip",
  );
} finally {
  await browser.close();
}
