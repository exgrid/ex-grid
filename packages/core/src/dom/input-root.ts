// The Input Root (ADR-0240): the element a grid hears its input on ahead of everything in it, which may stand around the grid and
// the product's surfaces beside it, and the surfaces that joined it from elsewhere on the page (ADR-0784).

import { isA } from './any-window';

/** The element a grid at `root` hears its input on (ADR-0240): the nearest Input Root around it, never one beyond a grid
 * it is nested in, as the C# script found it, or `root` itself. A Framework Adapter that hears a grid's input before the
 * grid does listens there. */
export function gridInputRoot(root: HTMLElement): HTMLElement {
    const around = root.parentElement?.closest<HTMLElement>('[data-ex-input-root], .ex-grid');
    return around?.hasAttribute('data-ex-input-root') === true ? around : root;
}

/** The surfaces that joined an Input Root from elsewhere on the page, and the grids that hear them there. */
interface JoinedSurfaces {
    readonly surfaces: Set<HTMLElement>;
    readonly heardBy: Set<(surface: HTMLElement, joined: boolean) => void>;
}

const joinedSurfaces = new WeakMap<HTMLElement, JoinedSurfaces>();

/** What joined an Input Root, and who hears it there. */
export function joinedTo(inputRoot: HTMLElement): JoinedSurfaces {
    let joined = joinedSurfaces.get(inputRoot);
    if (joined === undefined) joinedSurfaces.set(inputRoot, joined = { surfaces: new Set(), heardBy: new Set() });
    return joined;
}

/** Whether a node stands in an Input Root, or on a surface that joined it from elsewhere on the page. */
export function inInputRoot(inputRoot: HTMLElement, node: Node): boolean {
    return inputRoot.contains(node) || [...joinedTo(inputRoot).surfaces].some(surface => surface.contains(node));
}

/** Whether a node stands on a surface of the product's own around the grid at `root`: in its Input Root or on one that joined
 * it, and in no other grid, Input Root or other product's surface inside it. */
export function inProductSurface(root: HTMLElement, inputRoot: HTMLElement, node: Node): boolean {
    if (inputRoot === root || !inInputRoot(inputRoot, node)) return false;
    const element = isA(node, 'Element') ? node : node.parentElement;
    const nearest = element?.closest<HTMLElement>('[data-ex-input-root], [data-ex-input-surface], .ex-grid');
    return nearest === inputRoot || (nearest !== null && nearest !== undefined && joinedTo(inputRoot).surfaces.has(nearest));
}

/**
 * Joins `surface`, a part of the product drawn elsewhere on the page, to `inputRoot`, the product's Input Root (ADR-0240
 * section 6, ADR-0784): an input made on it takes its place in the Input Order of the grid that hears that root, as one
 * made on a surface inside it does, and one of a grid drawn there later too. Answers the function that takes it away.
 */
export function joinInputRoot(inputRoot: HTMLElement, surface: HTMLElement): () => void {
    if (inputRoot.contains(surface) || surface.contains(inputRoot)) throw new Error('A surface joins an Input Root from outside it: this one stands inside it, or around it.');
    const joined = joinedTo(inputRoot);
    if (joined.surfaces.has(surface)) throw new Error('This surface joined this Input Root already.');
    joined.surfaces.add(surface);
    surface.setAttribute('data-ex-input-surface', '');
    for (const hear of joined.heardBy) hear(surface, true);
    return () => {
        if (!joined.surfaces.delete(surface)) return;
        surface.removeAttribute('data-ex-input-surface');
        for (const hear of joined.heardBy) hear(surface, false);
    };
}
