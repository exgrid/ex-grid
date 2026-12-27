/** Writes `text` into `element` only when it differs, so a part that did not change is not touched. */
export function setText(element: Element, text: string): void {
    if (element.textContent !== text) {
        element.textContent = text;
    }
}
