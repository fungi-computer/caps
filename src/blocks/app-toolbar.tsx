import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../lib/cn.js";

/** Search and collection filters, inside a single 32px content row. */
export type AppToolbarProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "children"
> & { start?: ReactNode; end?: ReactNode };
/** One unframed toolbar for the collection immediately below it. */
export function AppToolbar({
  start,
  end,
  className,
  ...props
}: AppToolbarProps) {
  return (
    <div {...props} data-caps-bar className={cn("caps-app-toolbar", className)}>
      <div>{start}</div>
      <div>{end}</div>
    </div>
  );
}
