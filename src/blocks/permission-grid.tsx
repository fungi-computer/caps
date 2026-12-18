import { ChevronRight } from "lucide-react";
import type { JSX, ReactNode } from "react";

/**
 * LAW — a permission grid is a spec sheet, not a form: one row per
 * capability, read left to right as mark, name, scope, state and control, all
 * on one column grid shared by every section. A row is one line. The mark is
 * decorative; the row's name is its accessible fact. State is always spelled
 * out in words, never carried by color alone. Any control a row carries is
 * caller-owned and names itself. Sections are small labels, never frames.
 */

/** Whether the capability is available in this scope. */
export type PermissionState = "allowed" | "denied";

/** One capability row. */
export type PermissionGridRow = Readonly<{
  id: string;
  /** Decorative mark, for example a sigil; hidden from assistive technology. */
  mark: ReactNode;
  /** The capability's name; the row's accessible fact. */
  label: string;
  state: PermissionState;
  /** Visible state word, for example `On` or `Off`; always one line. */
  stateLabel: string;
  /** What the row applies to, for example `This App` or `All Computers`. */
  scope: string;
  /** Optional caller-owned control, for example a switch naming this row. */
  control?: ReactNode;
}>;

/** A run of rows under one small label. */
export type PermissionGridSection = Readonly<{
  id: string;
  /** Plain label above the rows; omit for a single unlabelled group. */
  label?: ReactNode;
  rows: readonly PermissionGridRow[];
  /** Makes the label a button that shows or hides this section's rows. */
  collapse?: Readonly<{
    /** Whether the section's rows are shown; the caller owns this state. */
    open: boolean;
    /** Called with the requested open state when the label is pressed. */
    onOpenChange: (open: boolean) => void;
  }>;
}>;

/** Props accepted by PermissionGrid. */
export type PermissionGridProps = Readonly<{
  /** Names whose permissions these are, for assistive technology. */
  caption: string;
  sections: readonly PermissionGridSection[];
  /** Column headings, read by assistive technology; product copy stays with the caller. */
  headings?: Readonly<{
    capability: string;
    state: string;
    scope: string;
    control?: string;
  }>;
  className?: string;
}>;

const DEFAULT_HEADINGS = {
  capability: "Capability",
  state: "State",
  scope: "Scope",
} as const;

function SectionLabel({
  section,
  columns,
}: {
  section: PermissionGridSection;
  columns: number;
}): JSX.Element | null {
  if (section.label === undefined) return null;
  const { collapse } = section;
  return (
    <tr className="caps-permission-grid-section">
      <th scope="colgroup" colSpan={columns}>
        {collapse === undefined ? (
          section.label
        ) : (
          <button
            type="button"
            className="caps-permission-grid-toggle"
            aria-expanded={collapse.open}
            onClick={() => {
              collapse.onOpenChange(!collapse.open);
            }}
          >
            {section.label}
            <ChevronRight aria-hidden="true" size={12} />
          </button>
        )}
      </th>
    </tr>
  );
}

/** Product-neutral, dense capability sheet: one line per capability. */
export function PermissionGrid({
  caption,
  sections,
  headings = DEFAULT_HEADINGS,
  className,
}: PermissionGridProps): JSX.Element {
  const hasControls = sections.some((section) =>
    section.rows.some((row) => row.control !== undefined),
  );
  const columns = hasControls ? 5 : 4;
  return (
    <div className={`caps-permission-grid ${className ?? ""}`}>
      <table>
        <caption className="sr-only">{caption}</caption>
        <colgroup>
          <col className="caps-permission-grid-col-mark" />
          <col />
          <col className="caps-permission-grid-col-scope" />
          <col className="caps-permission-grid-col-state" />
          {hasControls ? (
            <col className="caps-permission-grid-col-control" />
          ) : null}
        </colgroup>
        <thead className="sr-only">
          <tr>
            <td />
            <th scope="col">{headings.capability}</th>
            <th scope="col">{headings.scope}</th>
            <th scope="col">{headings.state}</th>
            {hasControls ? (
              <th scope="col">{headings.control ?? "Change"}</th>
            ) : null}
          </tr>
        </thead>
        {sections.map((section) => (
          <tbody key={section.id}>
            <SectionLabel section={section} columns={columns} />
            {section.collapse?.open === false
              ? null
              : section.rows.map((row) => (
                  <tr key={row.id} data-state={row.state}>
                    <td
                      className="caps-permission-grid-mark"
                      aria-hidden="true"
                    >
                      {row.mark}
                    </td>
                    <th scope="row" className="caps-permission-grid-name">
                      {row.label}
                    </th>
                    <td
                      className="caps-permission-grid-scope"
                      title={row.scope}
                    >
                      {row.scope}
                    </td>
                    <td className="caps-permission-grid-state-cell">
                      <span
                        className="caps-permission-grid-state"
                        data-state={row.state}
                      >
                        {row.stateLabel}
                      </span>
                    </td>
                    {hasControls ? (
                      <td className="caps-permission-grid-control">
                        {row.control ?? null}
                      </td>
                    ) : null}
                  </tr>
                ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
