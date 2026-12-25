import { toast } from "sonner";
import { expect, vi } from "vitest";
import { act } from "react";

const timerStepMs = 50;
/** How long after its dismissal Sonner removes a toast (TIME_BEFORE_UNMOUNT). */
const removalMs = 200;

/**
 * Dismiss every toast and wait for Sonner to finish removing it. Sonner
 * removes a closed toast on a delayed callback that survives unmount and
 * throws "window is not defined" once jsdom is torn down. Call this while
 * the Toaster is still mounted.
 */
async function clearToasts(hook: { readonly abandoned: boolean }) {
  // Dismiss each version of a toast once, by its id. A bare toast.dismiss()
  // publishes at once, so it can reach the Toaster before a just-published
  // toast is drawn: Sonner then shows it, counts it as dismissed and skips it
  // for ever. A dismissal by id waits a frame, after the draw, and also takes
  // down one already stranded that way.
  const dismissed = new WeakSet();
  const dismiss = async () => {
    // A read can report its failure while an earlier toast is disappearing.
    // Flush each dismissal into React and include notices delivered meanwhile.
    await act(async () => {
      // A dismissal by id lands on the next animation frame. A test that fakes
      // only its timers has a real frame clock, which spending fake time never
      // waits for.
      let frame: Promise<unknown> | undefined;
      // Sonner's close button already queued removal. Dismissing it again
      // queues another removal after the first has removed its DOM node.
      if (!document.querySelector('[data-sonner-toast][data-removed="true"]'))
        for (const entry of toast.getHistory())
          if (!dismissed.has(entry)) {
            dismissed.add(entry);
            toast.dismiss(entry.id);
            // Sonner's store publishes on one frame and its Toaster marks the
            // toast on the next. Asked for after it, ours run after each.
            frame = new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
          }
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(timerStepMs);
      else await new Promise((resolve) => setTimeout(resolve, timerStepMs));
      // A faked frame clock has fired it by now.
      await frame;
    });
  };
  if (vi.isFakeTimers()) {
    // Spend the usual one-second cleanup budget in virtual time. vi.waitFor's
    // own deadline uses real timers, so it would still race a loaded runner.
    for (let elapsed = 0; elapsed < 1000; elapsed += timerStepMs) {
      await dismiss();
      if (!document.querySelector("[data-sonner-toast]")) return;
    }
    expect(document.querySelectorAll("[data-sonner-toast]")).toHaveLength(0);
    return;
  }
  // Wait for the removal itself. Real timers run late on a busy runner, so a
  // deadline here fails a healthy test; each pass yields to Sonner's own timers
  // and the test's timeout still catches a toast that never leaves.
  do await dismiss();
  while (!hook.abandoned && document.querySelector("[data-sonner-toast]"));
}

/**
 * Drain the real renderer before unmount, then finish dismissals queued by
 * effect cleanup, then `restore` the test's timers and mocks. Pass the hook's
 * `signal` too: when its timeout ends the hook, the tree is unmounted and
 * restored at once, before the next test starts.
 */
export async function unmountWithToasts(
  unmount: () => void,
  { signal, restore }: { signal?: AbortSignal; restore?: () => void } = {},
) {
  const hook = { abandoned: false, mounted: true };
  const release = () => {
    if (!hook.mounted) return;
    hook.mounted = false;
    act(unmount);
  };
  const abandon = () => {
    hook.abandoned = true;
    release();
    restore?.();
  };
  signal?.addEventListener("abort", abandon, { once: true });
  try {
    await clearToasts(hook);
  } finally {
    // An abandoned teardown must not touch the next test's tree or timers.
    if (!hook.abandoned) {
      release();
      await act(async () => {
        // Partial mocks can leave native RAF attached to an earlier fake clock.
        // Drive the owned timer queue directly; real clocks await a real frame.
        // Sonner queues a removal again each time it redraws a leaving toast,
        // so one can outlast the toast. Unmounted, it queues no more, and
        // timers of one length fire in turn: ours is the last.
        if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(removalMs);
        else {
          await new Promise(requestAnimationFrame);
          await new Promise((resolve) => setTimeout(resolve, removalMs));
        }
      });
      signal?.removeEventListener("abort", abandon);
      restore?.();
    }
  }
}
