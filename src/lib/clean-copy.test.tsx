import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanCopyWithin } from "./clean-copy.js";

const ends: (() => void)[] = [];

afterEach(() => {
  for (const end of ends.splice(0)) end();
  vi.restoreAllMocks();
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

/** A dark-themed message, mounted so computed styles resolve. */
function mount(markup: string): HTMLElement {
  const container = document.createElement("div");
  container.style.background = "rgb(10, 10, 10)";
  container.innerHTML = markup;
  document.body.append(container);
  ends.push(cleanCopyWithin(container));
  return container;
}

function textIn(container: Element, selector: string): Text {
  const node = container.querySelector(selector)?.firstChild;
  if (!(node instanceof Text)) throw new Error(`No text in ${selector}`);
  return node;
}

function select(start: Node, from: number, end: Node, to: number): void {
  const range = document.createRange();
  range.setStart(start, from);
  range.setEnd(end, to);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
}

function selectAll(container: Element): void {
  select(container, 0, container, container.childNodes.length);
}

/** Copy as though from `from` and report what the clipboard was given. */
function copy(from: Element) {
  const written = new Map<string, string>();
  const event = new Event("copy", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      setData: (type: string, value: string) => written.set(type, value),
    },
  });
  from.dispatchEvent(event);
  return {
    html: written.get("text/html"),
    text: written.get("text/plain"),
    native: !event.defaultPrevented,
  };
}

const reply = `
  <div class="px-3" style="background: rgb(20, 20, 20); color: white">
    <p class="text-dim" style="color: red">Read the <a href="/notes" class="link">notes</a>
      and run <code class="bg-base-200">pnpm test</code>, <strong>then</strong> <em>rest</em>.</p>
    <ul data-x="1"><li>Fern</li><li>Moss</li></ul>
    <pre style="background: black"><code class="language-ts"><span style="color: pink">const a = 1;</span>
<span class="token">a;</span></code></pre>
    <table><thead style="background: gray"><tr><th>Bed</th></tr></thead><tbody><tr><td colspan="2">North</td></tr></tbody></table>
    <blockquote class="border-l-2"><p>Shade after 2pm.</p></blockquote>
    <button type="button"><svg><title>icon</title></svg></button>
    <span style="display: none">hidden</span>
    <span style="user-select: none">chrome</span>
  </div>`;

describe("cleanCopy", () => {
  it("keeps structure and drops every colour, background and class", () => {
    const container = mount(reply);
    selectAll(container);
    const { html, text, native } = copy(container);
    expect(native).toBe(false);
    expect(text).toBe(document.getSelection()?.toString());
    expect(html).not.toMatch(/background|color:|class=|data-|<span|<svg/);
    expect(html).not.toMatch(/hidden|chrome|<button/);
    const pasted = new DOMParser().parseFromString(html ?? "", "text/html");
    expect(pasted.querySelector("p > a")?.getAttribute("href")).toBe(
      new URL("/notes", location.href).href,
    );
    expect(pasted.querySelector("p > code")?.textContent).toBe("pnpm test");
    expect(pasted.querySelector("p > strong")).not.toBeNull();
    expect(pasted.querySelector("p > em")).not.toBeNull();
    expect(pasted.querySelectorAll("ul > li")).toHaveLength(2);
    expect(pasted.querySelector("pre > code")?.textContent).toBe(
      "const a = 1;\na;",
    );
    expect(pasted.querySelector("pre")?.style.fontFamily).toBe("monospace");
    expect(pasted.querySelector("thead th")?.textContent).toBe("Bed");
    expect(pasted.querySelector("tbody td")?.getAttribute("colspan")).toBe("2");
    expect(pasted.querySelector("blockquote > p")).not.toBeNull();
  });

  it("copies part of a word or a link without inventing blocks", () => {
    const container = mount(reply);
    const item = textIn(container, "li");
    select(item, 0, item, 3);
    expect(copy(container).html).toBe("Fer");
    const link = textIn(container, "a");
    select(link, 0, link, 4);
    expect(copy(container).html).toMatch(/^<a href="[^"]+\/notes">note<\/a>$/);
  });

  it("keeps the list and the code block around a selection inside them", () => {
    const container = mount(reply);
    const items = container.querySelectorAll("li");
    const first = items[0]?.firstChild;
    const second = items[1]?.firstChild;
    if (!first || !second) throw new Error("Missing list text");
    select(first, 1, second, 2);
    expect(copy(container).html).toBe("<ul><li>ern</li><li>Mo</li></ul>");
    const code = textIn(container, "pre span");
    select(code, 0, code, 5);
    expect(copy(container).html).toBe(
      '<pre style="font-family: monospace;"><code style="font-family: monospace;">const</code></pre>',
    );
  });

  it("spans several messages, keeping typed line breaks", () => {
    const container = mount(
      `<div style="white-space: pre-wrap">one\ntwo</div><div>three</div>`,
    );
    selectAll(container);
    expect(copy(container).html).toBe(
      '<div style="white-space: pre-wrap;">one\ntwo</div><div>three</div>',
    );
  });

  it("keeps the lines of block spans inside code", () => {
    const container = mount(
      `<pre><span style="display: block">one</span><span style="display: block">two</span></pre>`,
    );
    selectAll(container);
    const pasted = new DOMParser().parseFromString(
      copy(container).html ?? "",
      "text/html",
    );
    expect(pasted.querySelector("pre")?.textContent.trimEnd()).toBe("one\ntwo");
  });

  it("gives pictures their description and non-breaking spaces as spaces", () => {
    const container = mount(
      `<p>a\u00a0b <img alt="a garden" src="/garden.png"> c</p>`,
    );
    selectAll(container);
    expect(copy(container).text).toBe("a b a garden c");
    expect(container.textContent).toBe("a\u00a0b  c");
  });

  it("cleans a selection of the whole page, and only one with chat in it", () => {
    const chat = mount(`<p>said</p>`);
    const other = document.createElement("p");
    other.textContent = "elsewhere";
    document.body.prepend(other);
    select(document.body, 0, document.body, document.body.childNodes.length);
    const all = copy(document.body);
    expect(all.native).toBe(false);
    expect(all.html).toContain("elsewhere");
    expect(all.html).toContain("said");
    expect(all.html).not.toMatch(/background/);
    selectAll(other);
    expect(copy(other)).toEqual({ native: true });
    expect(chat.isConnected).toBe(true);
  });

  it("leaves a failed copy to the browser and reports a code only", () => {
    const container = mount(`<p>secret words</p>`);
    selectAll(container);
    const report = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => {
      throw new Error("secret words");
    });
    expect(copy(container)).toEqual({ native: true });
    expect(report.mock.calls).toEqual([
      ['{"event":"clean_copy_failed","causeKind":"error"}'],
    ]);
  });

  it("leaves fields and an empty selection to the browser", () => {
    const container = mount(
      `<p>words</p><textarea>typed</textarea><div contenteditable="true">draft</div>`,
    );
    selectAll(container);
    for (const selector of ["textarea", "[contenteditable]"]) {
      const field = container.querySelector(selector);
      if (!field) throw new Error(`Missing ${selector}`);
      expect(copy(field)).toEqual({ native: true });
    }
    document.getSelection()?.removeAllRanges();
    expect(copy(container)).toEqual({ native: true });
  });
});
