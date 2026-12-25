// What a slicer's buttons (ADR-0881) and a timeline's tiles (ADR-0883) share: one Tab stop, the arrow keys among them, and
// the two buttons in the heading.

import { element } from './panels';

/** A row of buttons of which Tab reaches one. */
export interface TileRow {
    /** The buttons, in their order, by what each is known by. */
    readonly buttons: Map<string, HTMLButtonElement>;
    /** The one Tab reaches: the one the arrow keys moved to or a press named, or the first. */
    reached: string | undefined;
}

const svgNamespace = 'http://www.w3.org/2000/svg';

function icon(document: Document, path: string): SVGSVGElement {
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'ex-pivot-slicer-icon');
    const line = document.createElementNS(svgNamespace, 'path');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
}

// Two ticks beside two lines; a funnel with a cross.
const multiSelectPath = 'M1.5 4.5 3 6l2.5-3M1.5 11.5 3 13l2.5-3M8 4.5h6.5M8 11.5h6.5';
const clearFilterPath = 'M1.5 2.5h11L8.5 7.5v5l-3-1.5V7.5L1.5 2.5M11 10l4 4M15 10l-4 4';

function iconButton(document: Document, className: string, path: string, pressed: () => void): HTMLButtonElement {
    const made = element(document, 'button', `ex-pivot-slicer-button ${className}`);
    made.type = 'button';
    made.setAttribute('data-ex-claims', 'click');
    made.append(icon(document, path));
    made.addEventListener('click', pressed);
    return made;
}

/** Multi-Select, which stays pressed for a hand with no modifier key; `switched` hears each change. */
export function multiSelectButton(document: Document, switched: (on: boolean) => void): HTMLButtonElement {
    let on = false;
    const button = iconButton(document, 'ex-pivot-slicer-multi', multiSelectPath, () => {
        on = !on;
        button.setAttribute('aria-pressed', String(on));
        switched(on);
    });
    button.setAttribute('aria-pressed', 'false');
    return button;
}

/** Clear Filter. Never disabled outright: pressed, it would hand the keyboard to the page. */
export function clearButton(document: Document, pressed: () => void): HTMLButtonElement {
    const button = iconButton(document, 'ex-pivot-slicer-clear', clearFilterPath, () => {
        if (button.getAttribute('aria-disabled') !== 'true') pressed();
    });
    return button;
}

/** Stands the buttons `kept` in `list`, inside `parts`, one of them Tab's. */
export function layOut(row: TileRow, list: HTMLElement, kept: ReadonlyMap<string, HTMLButtonElement>, parts: readonly HTMLElement[]): void {
    row.buttons.clear();
    for (const [id, button] of kept) row.buttons.set(id, button);
    if (row.reached === undefined || !kept.has(row.reached)) [row.reached] = kept.keys();
    for (const [id, button] of kept) button.tabIndex = id === row.reached ? 0 : -1;
    place(list, parts);
}

/** Writes a text where it is another. */
export function writeText(target: HTMLElement, text: string): void {
    if (target.textContent !== text) target.textContent = text;
}

/** Names a button that draws a picture, for the eye and the ear. */
export function nameButton(button: HTMLElement, label: string): void {
    button.setAttribute('aria-label', label);
    button.title = label;
}

/** Stands `parts` in `parent`, touching nothing where they stand already. */
export function place(parent: HTMLElement, parts: readonly HTMLElement[]): void {
    const { children } = parent;
    if (parts.length !== children.length || parts.some((part, i) => children[i] !== part)) parent.replaceChildren(...parts);
}

/** Makes a tile the one Tab reaches. */
export function reach(row: TileRow, id: string): HTMLButtonElement | undefined {
    const button = row.buttons.get(id);
    if (button === undefined) return undefined;
    if (row.reached !== undefined) row.buttons.get(row.reached)?.setAttribute('tabindex', '-1');
    row.reached = id;
    button.tabIndex = 0;
    return button;
}

/** The arrow keys, Home and End move among the tiles, of which Tab reaches one. */
export function moveAlong(row: TileRow, event: KeyboardEvent): void {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const ids = [...row.buttons.keys()];
    const at = row.reached === undefined ? -1 : ids.indexOf(row.reached);
    const to = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? at + 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? at - 1
        : event.key === 'Home' ? 0
        : event.key === 'End' ? ids.length - 1
        : undefined;
    if (to === undefined) return;
    event.preventDefault();
    const id = ids[to];
    if (id !== undefined) reach(row, id)?.focus();
}
