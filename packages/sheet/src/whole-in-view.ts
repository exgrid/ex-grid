/**
 * Scrolls what `element` stands in until it is whole in view, at the nearest edge, and nothing where it is already. The
 * browser places it and nothing is measured. A `focus()` is not enough: Firefox's leaves an element that shows a line of
 * text where it stands, cut or not (ADR-0770, ADR-0776).
 */
export function wholeInView(element: HTMLElement): void {
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
