import { Children, type ReactNode } from "react";

/**
 * Gives bare words an element of their own, for children that share a parent
 * with something that comes and goes.
 *
 * A browser's page translation moves each text node into a `<font>` it adds.
 * React still takes the text to be where it left it, so inserting a sibling
 * before that text, or removing the text itself, throws and takes the page
 * down. An element is never moved, and `display: contents` keeps the words laid
 * out as if it were not there.
 *
 * Words next to each other, such as `Add ${price}`, share one element and one
 * text node: an element apiece would put a space between them in the
 * accessible name.
 */
export function stableText(children: ReactNode): ReactNode {
  const parts: ReactNode[] = [];
  let words = "";
  let runs = 0;
  const endRun = () => {
    if (words === "") return;
    parts.push(
      <span key={`words-${String(runs)}`} className="contents">
        {words}
      </span>,
    );
    runs += 1;
    words = "";
  };
  // `toArray` drops the empty children and keys each element by its place.
  for (const child of Children.toArray(children)) {
    // An element, or a portal; what is left is words.
    if (child instanceof Object) {
      endRun();
      parts.push(child);
    } else words += String(child);
  }
  endRun();
  return parts;
}
