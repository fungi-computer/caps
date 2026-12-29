/**
 * A browser copy carries the page's computed colours and backgrounds, so text
 * from a dark theme pastes onto a black box. This writes the same selection with
 * its structure and no styling of ours.
 */

/** Elements that mean something where they are pasted. */
const kept = new Set(
  (
    "a b blockquote br code del em h1 h2 h3 h4 h5 h6 hr i img li ol p pre s " +
    "strong sub sup table tbody td th thead tr ul"
  ).split(" "),
);

/** Elements whose content is never text to paste. */
const omitted = new Set(
  "canvas input script select style svg textarea video".split(" "),
);

/** Ancestors that still describe a selection made wholly inside them. */
const inlineContext = new Set(
  "a b blockquote code del em i pre s strong".split(" "),
);

/** Ancestors that describe a selection only when it spans their items or cells. */
const structureContext = new Set("ol table tbody thead tr ul".split(" "));

const keptAttributes = new Map([
  ["img", ["alt"]],
  ["ol", ["start"]],
  ["td", ["colspan", "rowspan"]],
  ["th", ["colspan", "rowspan"]],
]);

/** The empty pasted-side element standing for one selected element. */
function pastedElement(source: Element, output: Document): HTMLElement | null {
  const tag = source.localName;
  if (!kept.has(tag)) return null;
  const element = output.createElement(tag);
  for (const name of keptAttributes.get(tag) ?? []) {
    const value = source.getAttribute(name);
    if (value !== null) element.setAttribute(name, value);
  }
  // Resolved here: a relative address means nothing where it is pasted.
  if (source instanceof HTMLAnchorElement && source.hasAttribute("href"))
    element.setAttribute("href", source.href);
  if (source instanceof HTMLImageElement)
    element.setAttribute("src", source.src);
  if (tag === "code" || tag === "pre") element.style.fontFamily = "monospace";
  if (tag === "table") {
    element.setAttribute("border", "1");
    element.style.borderCollapse = "collapse";
  }
  return element;
}

/** The selected part of one node, or nothing when none of it is shown. */
function pastedNode(
  node: Node,
  range: Range,
  output: Document,
  preformatted: boolean,
): Node | null {
  if (!range.intersectsNode(node)) return null;
  if (node instanceof Text) {
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    return end > start
      ? output.createTextNode(node.data.slice(start, end))
      : null;
  }
  if (!(node instanceof Element) || omitted.has(node.localName)) return null;
  const style = getComputedStyle(node);
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.userSelect === "none"
  )
    return null;
  const inPre = preformatted || node.localName === "pre";
  let element = pastedElement(node, output);
  // Line breaks come from the source's own block boxes.
  const block =
    element === null &&
    !style.display.startsWith("inline") &&
    style.display !== "contents";
  if (block && !inPre) {
    element = output.createElement("div");
    if (style.whiteSpace.startsWith("pre"))
      element.style.whiteSpace = "pre-wrap";
  }
  const target = element ?? output.createDocumentFragment();
  for (const child of node.childNodes) {
    const pasted = pastedNode(child, range, output, inPre);
    if (pasted !== null) target.appendChild(pasted);
  }
  const empty = !target.hasChildNodes();
  if (empty && !["br", "hr", "img", "td", "th"].includes(node.localName))
    return null;
  // Inside code a line is a newline, not a box: editors keep that one.
  if (
    block &&
    inPre &&
    !node.contains(range.endContainer) &&
    !target.textContent.endsWith("\n")
  )
    target.appendChild(output.createTextNode("\n"));
  return target;
}

/** One selected range as markup, inside whatever still gives it its meaning. */
function pastedRange(range: Range, output: Document): Node | null {
  const common = range.commonAncestorContainer;
  const top = common instanceof Element ? common : common.parentElement;
  if (top === null) {
    // The whole document or shadow tree.
    const all = output.createDocumentFragment();
    for (const child of common.childNodes) {
      const pasted = pastedNode(child, range, output, false);
      if (pasted !== null) all.appendChild(pasted);
    }
    return all;
  }
  const spans = structureContext.has(top.localName);
  let preformatted = false;
  const wrappers: Element[] = [];
  for (
    let ancestor = top.parentElement;
    ancestor !== null;
    ancestor = ancestor.parentElement
  ) {
    const tag = ancestor.localName;
    preformatted ||= tag === "pre";
    if (inlineContext.has(tag) || (spans && structureContext.has(tag)))
      wrappers.push(ancestor);
  }
  let pasted = pastedNode(top, range, output, preformatted);
  // A partial paragraph, item or cell is just its words.
  if (
    pasted instanceof Element &&
    !inlineContext.has(pasted.localName) &&
    !structureContext.has(pasted.localName)
  ) {
    const words = output.createDocumentFragment();
    words.append(...pasted.childNodes);
    pasted = words;
  }
  for (const wrapper of wrappers) {
    const element = pastedElement(wrapper, output);
    if (element === null || pasted === null) continue;
    element.appendChild(pasted);
    pasted = element;
  }
  return pasted;
}

/** Elements whose shown words `Selection.toString()` leaves out. */
const withheldText = "img[alt], input[placeholder], textarea";

function shownText(element: Element): string {
  if (element instanceof HTMLImageElement) return element.alt;
  if (element instanceof HTMLTextAreaElement)
    return element.value || element.placeholder;
  return element instanceof HTMLInputElement && element.value === ""
    ? element.placeholder
    : "";
}

/**
 * The plain text the browser itself would have put on the clipboard. It differs
 * from `Selection.toString()`, undone here: letters keep the case they were
 * written in, pictures and fields give the words they show, and non-breaking
 * spaces become spaces. The page is put back before anything is painted.
 */
function plainText(
  selection: Selection,
  ranges: readonly Range[],
  root: Document | ShadowRoot,
): string {
  // Where neither exists, letters stay as the page shows them.
  const restyles =
    "adoptedStyleSheets" in root && "replaceSync" in CSSStyleSheet.prototype;
  const styles = restyles ? [...root.adoptedStyleSheets] : [];
  const added: Element[] = [];
  try {
    if (restyles) {
      const asWritten = new CSSStyleSheet();
      asWritten.replaceSync("* { text-transform: none !important }");
      root.adoptedStyleSheets = [...styles, asWritten];
    }
    for (const element of root.querySelectorAll(withheldText)) {
      if (!ranges.some((range) => range.intersectsNode(element))) continue;
      if (getComputedStyle(element).display === "none") continue;
      // A picture's words run on with the text around it; a field's stand on
      // lines of their own.
      const stand = document.createElement(
        element instanceof HTMLImageElement ? "span" : "div",
      );
      stand.textContent = shownText(element);
      // A draft keeps its own lines and spaces.
      if (element instanceof HTMLTextAreaElement)
        stand.style.whiteSpace = "pre-wrap";
      // An empty textarea's placeholder is followed by its empty first line.
      if (element instanceof HTMLTextAreaElement && element.value === "")
        stand.append(
          document.createElement("br"),
          document.createElement("br"),
        );
      element.before(stand);
      added.push(stand);
    }
    return selection.toString().replaceAll("\u00a0", " ");
  } finally {
    for (const stand of added) stand.remove();
    if (restyles) root.adoptedStyleSheets = styles;
  }
}

/** Write a clean copy, when the selection holds text from one of `containers`. */
function writeCleanCopy(
  event: ClipboardEvent,
  root: Document | ShadowRoot,
  containers: ReadonlySet<Element>,
): void {
  const { clipboardData, target } = event;
  if (event.defaultPrevented || clipboardData === null) return;
  if (
    target instanceof Element &&
    target.closest(
      "input, textarea, [contenteditable]:not([contenteditable='false'])",
    ) !== null
  )
    return;
  // Chromium gives a shadow tree its own selection; the document's one stops
  // at the host, which holds none of that tree's containers.
  const shadow:
    (ShadowRoot & { getSelection?: () => Selection | null }) | null =
    root instanceof ShadowRoot ? root : null;
  const selection = shadow?.getSelection
    ? shadow.getSelection()
    : document.getSelection();
  if (selection === null || selection.isCollapsed) return;
  const ranges = Array.from({ length: selection.rangeCount }, (_, index) =>
    selection.getRangeAt(index),
  );
  const chat = [...containers].some((container) =>
    ranges.some((range) => range.intersectsNode(container)),
  );
  if (!chat) return;
  const output = document.implementation.createHTMLDocument("");
  for (const range of ranges) {
    const pasted = pastedRange(range, output);
    if (pasted !== null) output.body.appendChild(pasted);
  }
  const text = plainText(selection, ranges, root);
  if (text === "" || !output.body.hasChildNodes()) return;
  clipboardData.setData("text/plain", text);
  clipboardData.setData("text/html", output.body.innerHTML);
  event.preventDefault();
}

function isClipboardEvent(event: Event): event is ClipboardEvent {
  return "clipboardData" in event;
}

/** Codes only: a cause can quote what was being copied. */
function reportCatchFailure(cause: unknown): void {
  console.error(
    JSON.stringify({
      event: "clean_copy_failed",
      causeKind: cause instanceof Error ? "error" : "non_error",
    }),
  );
}

type Watched = Readonly<{
  containers: Set<Element>;
  listener: (event: Event) => void;
}>;

/** One `copy` listener for each document or shadow tree that has containers. */
const watched = new WeakMap<Node, Watched>();

function watch(root: Document | ShadowRoot): Watched {
  const containers = new Set<Element>();
  const listener = (event: Event): void => {
    if (!isClipboardEvent(event)) return;
    try {
      writeCleanCopy(event, root, containers);
    } catch (cause) {
      // The browser's own copy goes ahead.
      reportCatchFailure(cause);
    }
  };
  root.addEventListener("copy", listener);
  const entry = { containers, listener };
  watched.set(root, entry);
  return entry;
}

/**
 * Text from `container` copies without the page's colours: the clipboard gets
 * the browser's own plain text, and markup with structure but no colours or
 * backgrounds. This holds for any selection that reaches into the container,
 * the whole page included. Copies from fields, and copies that fail, stay the
 * browser's own. Returns the call that ends it.
 */
export function cleanCopyWithin(container: Element): () => void {
  const node = container.getRootNode();
  const root = node instanceof ShadowRoot ? node : document;
  const entry = watched.get(root) ?? watch(root);
  entry.containers.add(container);
  return () => {
    entry.containers.delete(container);
    if (entry.containers.size > 0 || watched.get(root) !== entry) return;
    root.removeEventListener("copy", entry.listener);
    watched.delete(root);
  };
}
