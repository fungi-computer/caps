import process from "node:process";
import { expect, test as base } from "playwright/test";
import {
  launchIsolatedChromium,
  portsOf,
} from "../../../tooling/proof-runner/isolated-chromium.mjs";

const test = base.extend({
  browser: [
    async ({ playwright }, use) => {
      const browser = await launchIsolatedChromium(
        playwright.chromium,
        portsOf(process.env.CAPS_WORKBENCH_URL),
      );
      try {
        await use(browser);
      } finally {
        await browser.close();
      }
    },
    { scope: "worker" },
  ],
});

test("overlay menu inside a window", async ({ page }) => {
  await page.goto("/?story=overlays--window-composition&mode=preview");
  await page
    .getByRole("button", { name: "Window details", exact: true })
    .click();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("menu")).toMatchAriaSnapshot(`
    - menu "More":
      - menuitem "Duplicate"
      - menuitem "Share" [disabled]
  `);
});

test("dialog name, description and close action", async ({ page }) => {
  await page.goto("/?story=overlays--dialog&mode=preview");
  await page.getByRole("button", { name: "Show details" }).click();
  await expect(page.getByRole("dialog")).toMatchAriaSnapshot(`
    - dialog "Details":
      - heading "Details" [level=2]
      - paragraph: Shiitake runs on this Computer. Press Escape to close.
      - button "Close"
  `);
});

test("combobox expanded, selected and disabled choices", async ({ page }) => {
  await page.goto("/?story=forms--combobox&mode=preview");
  const trigger = page.locator(".caps-combobox-trigger");
  await expect(trigger).toMatchAriaSnapshot(`- button "Computers": Workbench`);
  await trigger.click();
  await expect(page.getByRole("combobox")).toMatchAriaSnapshot(`
    - combobox "Search Computers" [expanded]
  `);
  await expect(page.getByRole("listbox")).toMatchAriaSnapshot(`
    - listbox:
      - option "Workbench" [selected]
      - option "Studio"
      - option "Travel laptop"
      - option "Archive · unavailable" [disabled]
  `);
});

test("error toast announces the failure and recovery detail", async ({
  page,
}) => {
  await page.goto("/?story=feedback--toaster&mode=preview");
  await page.getByRole("button", { name: "Show error toast" }).click();
  await expect(page.getByRole("region", { name: "Notifications alt+T" }))
    .toMatchAriaSnapshot(`
      - region "Notifications alt+T":
        - list:
          - listitem:
            - button "Close toast"
            - text: Couldn’t upload image Connection interrupted. Your original file is safe.
    `);
});

test("notice toast names its cause once and has one live region", async ({
  page,
}) => {
  await page.goto("/?story=blocks--notices--cause-and-reference&mode=preview");
  const region = page.getByRole("region", { name: "Notifications alt+T" });
  await expect(region).toMatchAriaSnapshot(`
    - region "Notifications alt+T":
      - list:
        - listitem:
          - button "Dismiss Couldn't save"
          - paragraph:
            - button "Copy reference ref_7f3a91c2": Ref ref_7f3a91c2
  `);
  await expect(page.locator("[aria-live]")).toHaveCount(1);
  await expect(page.locator("[aria-live]")).toHaveAttribute(
    "aria-live",
    "polite",
  );
});

test("notification bell opens a dialog of compact rows", async ({ page }) => {
  await page.goto("/?story=blocks--notices--bell-unread&mode=preview");
  const bell = page.getByRole("button", { name: "Notifications, 3 unread" });
  await expect(bell).toHaveAttribute("aria-haspopup", "dialog");
  await expect(bell).toHaveAttribute("aria-expanded", "false");
  await bell.click();
  await expect(bell).toHaveAttribute("aria-expanded", "true");
  const dialog = page.getByRole("dialog", { name: "Notifications" });
  await expect(dialog).toBeVisible();
  const heights = await dialog
    .locator(".caps-status-tray-item")
    .evaluateAll((rows) =>
      rows.map((row) => ({
        height: row.getBoundingClientRect().height,
        // A row with a reason has a second line for it, so it is 40px.
        limit: row.closest("[data-cause]") ? 40 : 32,
      })),
    );
  expect(heights.length).toBe(3);
  for (const { height, limit } of heights)
    expect(height).toBeLessThanOrEqual(limit);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(bell).toBeFocused();
});
