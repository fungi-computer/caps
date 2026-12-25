import type { ReactNode } from "react";

import { Button } from "../components/button.js";

/** Props accepted by OpenFromTeam. */
export type OpenFromTeamProps = Readonly<{
  /** The App's own mark. */
  icon: ReactNode;
  /** What the App can't do outside a Team, such as "Bonsai can't show repositories here". */
  title: string;
  /** Where this page is served; the browser's own address unless a caller names one. */
  address?: Readonly<{ hostname: string; pathname: string }>;
}>;

/** An Oyster serves an App's own page at `/ui/<installation>/<release>/`. */
const oysterAppPath = /^\/ui\/[^/]+\/[^/]+\//u;

/**
 * Whom the page belongs to, as far as its address tells: Fungi's public App
 * host, or somebody's own Oyster. Anywhere else it names no place to go.
 */
function home({
  hostname,
  pathname,
}: NonNullable<OpenFromTeamProps["address"]>) {
  if (hostname === "fungi.dev")
    return {
      from: "your Team",
      open: { href: "https://fungi.computer", label: "Open Fungi" },
    };
  if (oysterAppPath.test(pathname))
    return {
      from: "your desktop",
      open: { href: "/", label: "Open desktop" },
    };
  return { from: "your Team", open: null };
}

/** The whole page of an App that needs a Team, opened without one. */
export function OpenFromTeam({
  icon,
  title,
  address = window.location,
}: OpenFromTeamProps) {
  const { from, open } = home(address);
  return (
    <main className="caps-open-from-team">
      <div aria-hidden="true" className="caps-open-from-team-icon">
        {icon}
      </div>
      <h1>{title}</h1>
      <p>Open this App from {from}.</p>
      {open === null ? null : (
        <Button asChild>
          <a href={open.href}>{open.label}</a>
        </Button>
      )}
    </main>
  );
}
