// Absent outside a browser, which the DOM types do not say.
const globals: Partial<Pick<Window, "matchMedia">> & {
  navigator?: Partial<Pick<Navigator, "userAgent" | "maxTouchPoints">>;
} = globalThis;

/**
 * Whether this is a phone or tablet by its own account. A touch-screen computer
 * is not one; an iPad that calls itself a Mac is.
 */
export function isPhone(
  browser: Readonly<{ userAgent?: string; maxTouchPoints?: number }>,
): boolean {
  const userAgent = browser.userAgent ?? "";
  return (
    /Android|iPhone|iPad|iPod|Mobi/u.test(userAgent) ||
    (userAgent.includes("Macintosh") && (browser.maxTouchPoints ?? 0) > 1)
  );
}

/**
 * Whether to expect a real keyboard. Only a phone or tablet whose primary
 * pointer is touch answers false. Large Android tablets ask for desktop sites
 * as Linux, so a touch-first Linux touchscreen is read as one of them, at the
 * cost of a Linux laptop that reports the same. A touchscreen PC counts, so does a
 * tablet driven by a trackpad or mouse, and so does an unknown device.
 *
 * Pointer and hover queries alone cannot tell them apart: some Android phones
 * report a fine pointer and hover they do not have.
 */
export function expectsHardwareKeyboard(): boolean {
  if (globals.matchMedia?.("(pointer: coarse)").matches !== true) return true;
  const browser = globals.navigator ?? {};
  const androidAsLinux =
    browser.userAgent?.includes("X11; Linux") === true &&
    (browser.maxTouchPoints ?? 0) > 1;
  return !isPhone(browser) && !androidAsLinux;
}
