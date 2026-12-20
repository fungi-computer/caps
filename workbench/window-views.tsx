import type { Story } from "@ladle/react";
import "./window-views.css";
import {
  FileText,
  GitBranch,
  History,
  Layers,
  List,
  Settings,
} from "lucide-react";
import { useState } from "react";
import { AppStatusBar } from "../src/blocks/app-status-bar.js";
import {
  WindowFrame,
  WindowHeader,
  WindowActions,
  WindowBody,
} from "../src/components/window.js";

/** Exercise the shared header at desktop, minimum float and phone widths. */
export const WindowViews: Story<{
  count: number;
  icons: boolean;
  path: boolean;
  floating?: boolean;
}> = ({ count, icons, path, floating = false }) => {
  const [view, setView] = useState("history");
  const [footer, setFooter] = useState<HTMLSpanElement | null>(null);
  const glyphs = [History, GitBranch, FileText, List, Layers, Settings];
  const labels = [
    "History",
    "Branches",
    "Files",
    "Changes",
    "Releases",
    "Settings",
  ];
  return (
    <div className="caps-window-views-study">
      <WindowFrame active floating={floating} className="h-full w-full">
        <WindowHeader
          title="Bonsai"
          density={floating ? "regular" : "compact"}
          crumbs={
            path
              ? [
                  { id: "app", label: "Bonsai" },
                  { id: "repo", label: "koi-pond" },
                ]
              : []
          }
          handleProps={{}}
          views={labels.slice(0, count).map((label, index) => {
            const Icon = glyphs[index] ?? History;
            return {
              id: label.toLowerCase(),
              label,
              icon: icons ? <Icon aria-hidden="true" /> : undefined,
            };
          })}
          view={view}
          onView={setView}
          overflowContainer={footer}
          primary={[{ id: "new", label: "New" }]}
          menu={[{ id: "export", label: "Export" }]}
          status={[{ id: "saved", label: "Saved", tone: "success" }]}
          actions={<WindowActions title="Bonsai" onClose={() => undefined} />}
        />
        <WindowBody>
          <div className="p-md" data-chrome-content>
            {labels.find((label) => label.toLowerCase() === view)}
          </div>
        </WindowBody>
        <AppStatusBar attachment="koi-pond / main">
          <span ref={setFooter} />
        </AppStatusBar>
      </WindowFrame>
    </div>
  );
};
WindowViews.args = { count: 4, icons: true, path: false };
WindowViews.argTypes = {
  count: { control: { type: "select" }, options: [2, 4, 6] },
  icons: { control: { type: "boolean" } },
  path: { control: { type: "boolean" } },
};

/** The same measurements with an interactive App path beside the views. */
export const WindowViewPath: Story = () => <WindowViews count={4} icons path />;

/** Two sibling views retain their labels longest. */
export const WindowViewsTwo: Story = () => (
  <WindowViews count={2} icons path={false} />
);
/** Six sibling views exercise the contract's maximum. */
export const WindowViewsSix: Story = () => (
  <WindowViews count={6} icons path={false} />
);
/** An actual 600 by 480 floating frame, independent of the viewport. */
export const WindowViewsFloat: Story = () => (
  <div className="caps-window-views-float-study">
    <WindowViews count={4} icons path={false} floating />
  </div>
);
