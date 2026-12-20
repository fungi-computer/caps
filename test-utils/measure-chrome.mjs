import assert from "node:assert/strict";

/** Assert the shared bars and the first real content row, in CSS pixels.
 * Apps mark that row with data-chrome-content (or supply its selector).
 * A collection may explicitly allow its one 32px AppToolbar.
 */
export async function measureChrome(
  page,
  paneSelector,
  { contentSelector = "[data-chrome-content]", toolbar = false } = {},
) {
  const pane = page.locator(paneSelector);
  const header = await pane.locator(".caps-window-header").boundingBox();
  const content = await pane.locator(contentSelector).first().boundingBox();
  assert.ok(header, "window header must be visible");
  assert.ok(content, "first content row must be visible");
  assert.ok(header.height <= 32, `header is ${header.height}px, maximum 32px`);
  const footers = await pane.locator(".caps-app-status-bar").all();
  let footer = 0;
  for (const element of footers) {
    const box = await element.boundingBox();
    if (!box) continue;
    assert.ok(box.height <= 32, `footer is ${box.height}px, maximum 32px`);
    footer = Math.max(footer, box.height);
  }
  const gap = content.y - header.y - header.height;
  assert.ok(
    gap >= -0.5 && gap <= (toolbar ? 32.5 : 0.5),
    `content starts ${gap}px below header`,
  );
  return { header: header.height, footer, gap };
}
