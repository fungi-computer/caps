import { act } from "react";

/**
 * What a browser's page translation does to the page: every text node moves
 * into a `<font>` element of the browser's own making.
 */
export function translate(root: Node): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Node[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode;
    if (text.parentElement?.tagName !== "FONT" && text.textContent?.trim())
      texts.push(text);
  }
  act(() => {
    for (const text of texts) {
      const font = document.createElementNS(
        "http://www.w3.org/1999/xhtml",
        "font",
      );
      text.parentNode?.replaceChild(font, text);
      font.append(text);
    }
  });
}
