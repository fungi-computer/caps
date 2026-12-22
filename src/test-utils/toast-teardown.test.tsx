import { act } from "react";
import { createRoot } from "react-dom/client";
import { toast, Toaster } from "sonner";
import { expect, it, vi } from "vitest";

import { unmountWithToasts } from "./toast-teardown.js";

it("waits for a removal that a busy runner delays past a second", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<Toaster />);
  });
  act(() => {
    toast("Saved");
  });
  await vi.waitFor(() => {
    expect(document.querySelector("[data-sonner-toast]")).not.toBeNull();
  });
  const soon = globalThis.setTimeout;
  // Sonner removes a closed toast 200 ms later; a starved runner fires it late.
  const late = vi
    .spyOn(globalThis, "setTimeout")
    .mockImplementation((run, ms) => soon(run, ms === 200 ? 1500 : ms));
  try {
    await unmountWithToasts(() => {
      root.unmount();
    });
  } finally {
    late.mockRestore();
    host.remove();
  }
  expect(document.querySelector("[data-sonner-toast]")).toBeNull();
});
