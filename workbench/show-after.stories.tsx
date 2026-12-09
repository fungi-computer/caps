import type { Story, StoryDefault } from "@ladle/react";
import { useRef, useState } from "react";

import { Button } from "../src/components/button.js";
import { Skeleton } from "../src/components/skeleton.js";
import { LoadingState } from "../src/blocks/loading-state.js";
import {
  FADE_MS,
  MIN_SHOWN_MS,
  SKELETON_DELAY_MS,
  STATUS_DELAY_MS,
  useShowAfter,
} from "../src/lib/show-after.js";

export default {
  title: "Feedback",
} satisfies StoryDefault;

/** A fake load: `active` for `ms`, then done. Press again to rerun. */
function useWait() {
  const [active, setActive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const run = (ms: number) => {
    clearTimeout(timer.current);
    setActive(true);
    timer.current = setTimeout(() => {
      setActive(false);
    }, ms);
  };
  return { active, run };
}

/** An opacity-only fade: the box keeps its size, only its paint changes. */
const fade = (visible: boolean) =>
  `transition-opacity duration-150 motion-reduce:transition-none ${visible ? "opacity-100" : "opacity-0"}`;

function Rows({ visible }: { visible: boolean }) {
  return (
    <div className={`grid gap-sm ${fade(visible)}`} aria-hidden={!visible}>
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-8 w-full" />
      ))}
    </div>
  );
}

/**
 * Skeleton after 150ms, shown at least 300ms. The box reserves its height from
 * the first frame, so nothing moves when the skeleton or the content arrives.
 * A 100ms load never shows a skeleton; a 400ms load shows it from 150ms and
 * holds it to 450ms; a 2000ms load shows it from 150ms until the content lands.
 */
export const ShowAfterSkeleton: Story = () => {
  const wait = useWait();
  const skeleton = useShowAfter(wait.active);
  return (
    <div className="grid max-w-md gap-md p-lg" data-story="show-after-skeleton">
      <div className="flex flex-wrap gap-sm">
        {[100, 400, 2000].map((ms) => (
          <Button
            key={ms}
            size="sm"
            variant="outline"
            onClick={() => {
              wait.run(ms);
            }}
          >
            Load in {ms}ms
          </Button>
        ))}
      </div>
      <p className="text-sm text-base-content/70">
        delay {SKELETON_DELAY_MS}ms, minimum {MIN_SHOWN_MS}ms, fade {FADE_MS}ms.
      </p>
      <div className="relative min-h-[6.5rem]">
        <Rows visible={skeleton} />
        <p
          className={`absolute inset-0 ${fade(!wait.active && !skeleton)}`}
          data-state={skeleton ? "skeleton" : wait.active ? "waiting" : "ready"}
        >
          Content is ready.
        </p>
      </div>
    </div>
  );
};

/**
 * Status text waits a full second: a short load shows nothing, only a long
 * one says what it is doing. The line sits in a reserved 32px row.
 */
export const ShowAfterStatus: Story = () => {
  const wait = useWait();
  const status = useShowAfter(wait.active, { delayMs: STATUS_DELAY_MS });
  return (
    <div className="grid max-w-md gap-md p-lg" data-story="show-after-status">
      <div className="flex flex-wrap gap-sm">
        {[500, 3000].map((ms) => (
          <Button
            key={ms}
            size="sm"
            variant="outline"
            onClick={() => {
              wait.run(ms);
            }}
          >
            Load in {ms}ms
          </Button>
        ))}
      </div>
      <div className={`flex h-8 items-center text-sm ${fade(status)}`}>
        Opening your desktop…
      </div>
    </div>
  );
};

/** LoadingState with `delayMs`: it appears only for a wait longer than 150ms. */
export const LoadingStateDelayed: Story = () => {
  const wait = useWait();
  return (
    <div className="grid max-w-md gap-md p-lg" data-story="loading-delayed">
      <div className="flex flex-wrap gap-sm">
        {[100, 2000].map((ms) => (
          <Button
            key={ms}
            size="sm"
            variant="outline"
            onClick={() => {
              wait.run(ms);
            }}
          >
            Load in {ms}ms
          </Button>
        ))}
      </div>
      <div className="min-h-16">
        {wait.active ? (
          <LoadingState delayMs={SKELETON_DELAY_MS} message="Opening Grove…" />
        ) : null}
      </div>
    </div>
  );
};
