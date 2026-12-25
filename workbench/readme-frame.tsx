import type { ReactNode } from "react";
import { AnimationTimeProvider } from "@fungi.computer/sprite/react";

/** README scenes share the Sprite owner's external clock, including nested App mounts. */
export function ReadmeFrame({ children }: { children: ReactNode }) {
  return <AnimationTimeProvider timeMs={0}>{children}</AnimationTimeProvider>;
}
