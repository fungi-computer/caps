import type { Story } from "@ladle/react";
import { useState } from "react";

import { LoadingState } from "../src/blocks/loading-state.js";
import { Button, type ButtonVariant } from "../src/components/button.js";

const variants: readonly ButtonVariant[] = [
  "primary",
  "secondary",
  "outline",
  "ghost",
  "destructive",
];

/**
 * Starting to load moves nothing. Each row ends in a neighbour that would slide
 * if the button beside it grew: one row only shows the loader, the other says
 * what it is doing. The two waits below hold the space for "Still working…"
 * and Retry before either appears.
 */
export const SteadyLoading: Story = () => {
  const [loading, setLoading] = useState(false);
  return (
    <div className="grid max-w-3xl gap-md p-lg" data-story="steady-loading">
      <div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setLoading((now) => !now);
          }}
        >
          Toggle loading
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-sm" data-row="loader">
        {variants.map((variant) => (
          <Button key={variant} size="sm" variant={variant} loading={loading}>
            Save changes
          </Button>
        ))}
        <span>Next to it</span>
      </div>
      <div className="flex flex-wrap items-center gap-sm" data-row="words">
        {variants.map((variant) => (
          <Button
            key={variant}
            size="sm"
            variant={variant}
            loading={loading}
            loadingLabel="Saving…"
          >
            Save
          </Button>
        ))}
        <span>Next to it</span>
      </div>
      <div className="grid gap-sm" data-row="waits">
        <LoadingState
          message="Opening the project…"
          onRetry={() => undefined}
          slowAfterMs={1500}
        />
        <LoadingState
          framed={false}
          icon={<span className="size-full rounded-box bg-base-300" />}
          message="Opening Prints…"
          onRetry={() => undefined}
          slowAfterMs={1500}
        />
        <span>Below the waits</span>
      </div>
    </div>
  );
};
