// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { expectsHardwareKeyboard } from "./hardware-keyboard.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

const windows =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const galaxy =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const galaxyTab =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const iPhone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const iPad =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

const linux =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const coarse = "(pointer: coarse)";
const claimsFine = ["(any-pointer: fine)", "(any-hover: hover)"];

it.each([
  ["a Windows touchscreen laptop", windows, 10, [coarse, ...claimsFine], true],
  [
    "a Galaxy phone claiming a mouse",
    galaxy,
    5,
    [coarse, ...claimsFine],
    false,
  ],
  ["an Android tablet", galaxyTab, 5, [coarse], false],
  [
    "an Android tablet asking for desktop sites",
    linux,
    10,
    [coarse, ...claimsFine],
    false,
  ],
  ["a Linux touchscreen laptop, pointer first", linux, 10, claimsFine, true],
  ["a Linux touchscreen reporting coarse", linux, 10, [coarse], false],
  ["an iPhone", iPhone, 5, [coarse], false],
  ["an iPad used by touch", iPad, 5, [coarse], false],
  ["an iPad with a trackpad", iPad, 5, claimsFine, true],
  ["a desktop with a mouse", windows, 0, claimsFine, true],
])(
  "answers for %s",
  (_device, userAgent, maxTouchPoints, matching, expected) => {
    vi.stubGlobal("navigator", { userAgent, maxTouchPoints });
    vi.stubGlobal("matchMedia", (media: string) => ({
      matches: matching.includes(media),
    }));
    expect(expectsHardwareKeyboard()).toBe(expected);
  },
);

it("expects a keyboard when the browser has no matchMedia", () => {
  vi.stubGlobal("matchMedia", undefined);
  expect(expectsHardwareKeyboard()).toBe(true);
});
