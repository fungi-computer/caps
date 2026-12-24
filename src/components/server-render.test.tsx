// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import { Button } from "./button.js";
import { Status } from "./status.js";

afterEach(() => {
  vi.restoreAllMocks();
});

it("renders on a server without React's useLayoutEffect warning", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const markup = renderToStaticMarkup(
    <>
      <Button type="submit">Sign in</Button>
      <Button loading>Install</Button>
      <Button result="done" resultLabel="Installed">
        Install
      </Button>
      <Status glyph="dot" tone="warning" />
    </>,
  );
  expect(markup).toContain("Sign in");
  expect(error.mock.calls).toEqual([]);
});
