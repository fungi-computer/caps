// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";

import { cleanup, render } from "../test-utils/index.js";
import { OpenFromTeam } from "./open-from-team.js";

afterEach(cleanup);

const open = (address?: Readonly<{ hostname: string; pathname: string }>) => {
  const { container } = render(
    <OpenFromTeam
      icon={<svg />}
      title="Bonsai can't show repositories here"
      {...(address === undefined ? undefined : { address })}
    />,
  );
  const link = container.querySelector("a");
  return {
    title: container.querySelector("h1")?.textContent,
    sentence: container.querySelector("p")?.textContent,
    link: link && [link.textContent, link.getAttribute("href")],
  };
};

it("sends a visitor of a public App address to Fungi", () => {
  expect(open({ hostname: "fungi.dev", pathname: "/bonsai" })).toEqual({
    title: "Bonsai can't show repositories here",
    sentence: "Open this App from your Team.",
    link: ["Open Fungi", "https://fungi.computer"],
  });
});

it("sends a visitor of somebody's own Oyster to that Oyster's desktop", () => {
  const address = {
    hostname: "oyster.example.com",
    pathname: "/ui/bonsai/release-1/",
  };
  expect(open(address)).toEqual({
    title: "Bonsai can't show repositories here",
    sentence: "Open this App from your desktop.",
    link: ["Open desktop", "/"],
  });
});

it("offers no button where it can't know whose page it is", () => {
  expect(open()).toEqual({
    title: "Bonsai can't show repositories here",
    sentence: "Open this App from your Team.",
    link: null,
  });
});
