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

const forever = { duration: Infinity, closeButton: true };
const toasts = () => document.querySelectorAll("[data-sonner-toast]");
const step = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

function mount() {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<Toaster />);
  });
  return () => {
    root.unmount();
    host.remove();
  };
}

/** A busy runner's order: the frame runs before Sonner's zero timer draws. */
async function strand(id: string) {
  const frame = vi
    .spyOn(globalThis, "requestAnimationFrame")
    .mockImplementation((run) => {
      queueMicrotask(() => {
        run(0);
      });
      return 0;
    });
  await act(async () => {
    toast.error("Stranded", { ...forever, id });
    toast.dismiss();
    await Promise.resolve();
  });
  frame.mockRestore();
  await step();
}

it("removes a toast dismissed before it was drawn", async () => {
  const unmount = mount();
  await strand("stranded");
  expect(toasts()).toHaveLength(1);
  await unmountWithToasts(unmount);
  expect(toasts()).toHaveLength(0);
});

it("lets a person close a toast dismissed before it was drawn", async () => {
  const unmount = mount();
  await strand("closable");
  act(() => {
    document.querySelector<HTMLButtonElement>("[data-close-button]")?.click();
  });
  await vi.waitFor(() => {
    expect(toasts()).toHaveLength(0);
  });
  await unmountWithToasts(unmount);
});

/** Run `deliver` once, as the teardown first reaches `moment`. */
async function teardownWith(moment: () => boolean, deliver: () => void) {
  const unmount = mount();
  act(() => {
    toast("First", { ...forever, id: "first" });
  });
  await step();
  let delivered = false;
  const soon = globalThis.setTimeout;
  const timers = vi
    .spyOn(globalThis, "setTimeout")
    .mockImplementation((run, ms) => {
      // The teardown's own 50 ms step marks where it is.
      if (ms === 50 && !delivered && moment()) {
        delivered = true;
        deliver();
      }
      return soon(run, ms);
    });
  try {
    await unmountWithToasts(unmount);
  } finally {
    timers.mockRestore();
  }
  expect(delivered).toBe(true);
  expect(toasts()).toHaveLength(0);
}

const removing = () =>
  document.querySelector('[data-sonner-toast][data-removed="true"]') !== null;

it.each([
  ["as the first dismissal is sent", () => true],
  ["while the first toast is leaving", removing],
])("removes a refusal that arrives %s", async (_, moment) => {
  await teardownWith(moment, () => {
    toast.error("Refused", { ...forever, id: "second" });
  });
});

it.each([
  ["between dismissal and removal", () => true],
  ["during removal", removing],
])("removes the same id published again %s", async (_, moment) => {
  await teardownWith(moment, () => {
    toast.error("Again", { ...forever, id: "first" });
  });
});

it("unmounts and restores as soon as the hook gives up", async () => {
  const unmount = vi.fn(mount());
  const restore = vi.fn();
  act(() => {
    toast("Kept", { ...forever, id: "kept" });
  });
  await step();
  // No removal ever arrives.
  const dismissal = vi.spyOn(toast, "dismiss").mockReturnValue("kept");
  const hook = new AbortController();
  const teardown = unmountWithToasts(unmount, {
    signal: hook.signal,
    restore,
  });
  hook.abort();
  expect(unmount).toHaveBeenCalledOnce();
  expect(restore).toHaveBeenCalledOnce();
  await teardown;
  expect(unmount).toHaveBeenCalledOnce();
  expect(restore).toHaveBeenCalledOnce();
  dismissal.mockRestore();
});

// A removal queued twice runs its second timer after the toast has gone, and in
// the next file after jsdom itself has.
it.each([
  [
    "its close button",
    () => {
      document.querySelector<HTMLButtonElement>("[data-close-button]")?.click();
    },
  ],
  [
    "a dismissal by id still in flight",
    () => {
      toast.dismiss("leaving");
    },
  ],
])("leaves no timer behind a toast closed by %s", async (_, close) => {
  vi.useFakeTimers();
  try {
    const unmount = mount();
    act(() => {
      toast("Leaving", { ...forever, id: "leaving" });
    });
    await act(() => vi.advanceTimersByTimeAsync(20));
    act(close);
    await unmountWithToasts(unmount);
    expect(toasts()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

// Sonner queues the removal again when it redraws a toast that is leaving.
it("outlasts a removal queued late, on the real clock", async () => {
  const unmount = mount();
  act(() => {
    toast("Leaving", { ...forever, id: "leaving" });
  });
  await step();
  const soon = globalThis.setTimeout;
  const pending = new Set<unknown>();
  const timers = vi
    .spyOn(globalThis, "setTimeout")
    .mockImplementation((run, ms) => {
      const timer = soon(() => {
        pending.delete(timer);
        run();
      }, ms);
      if (ms === 200) pending.add(timer);
      return timer;
    });
  try {
    act(() => {
      toast.dismiss("leaving");
    });
    await step();
    await step();
    act(() => {
      toast("Leaving, redrawn", { ...forever, id: "leaving" });
    });
    await unmountWithToasts(unmount);
    expect(pending.size).toBe(0);
  } finally {
    timers.mockRestore();
  }
});

it("waits for a real frame when only the timers are fake", async () => {
  const soon = globalThis.setTimeout;
  // A dismissal by id lands on the next frame. The frame clock is real here,
  // so spending fake time never brings it: a quick machine got through the
  // whole fake budget before the first frame came.
  const late = vi
    .spyOn(globalThis, "requestAnimationFrame")
    .mockImplementation((run) =>
      Number(
        soon(() => {
          run(0);
        }, 100),
      ),
    );
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const unmount = mount();
  try {
    await act(async () => {
      toast.error("Held", forever);
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(toasts()).toHaveLength(1);
    await unmountWithToasts(unmount);
    expect(toasts()).toHaveLength(0);
  } finally {
    late.mockRestore();
    vi.useRealTimers();
  }
});
