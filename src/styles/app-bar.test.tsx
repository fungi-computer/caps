// @vitest-environment node
import { readFileSync } from "node:fs";
import { parse } from "postcss";
import { expect, it } from "vitest";

it("draws no bar under App icons; the active App keeps its filled box", () => {
  const stylesheet = parse(
    readFileSync(new URL("./app-bar.css", import.meta.url), "utf8"),
  );
  const underlined: string[] = [];
  const activeBackgrounds: string[] = [];
  stylesheet.walkRules((rule) => {
    if (
      rule.selector.includes(".caps-app-bar-button") &&
      rule.selector.includes("::after")
    ) {
      underlined.push(rule.selector);
    }
    if (rule.selector === '.caps-app-bar-button[data-active="true"]') {
      rule.walkDecls("background", (declaration) => {
        activeBackgrounds.push(declaration.value);
      });
    }
  });
  expect(underlined).toEqual([]);
  expect(activeBackgrounds).toEqual(["var(--color-base-200)"]);
});
