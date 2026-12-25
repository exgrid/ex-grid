// The portals of one ExGrid (ADR-0350 section 9): the core mounts content into slots it keeps, a Template cell's
// (ADR-0020) or a Chrome slot's (ADR-0390), and this hands React each slot to render into, as a portal of the
// ExGrid the slot stands in. A portal is keyed by its slot, so content mounted again on the same slot, for a
// focus request or for a new version of its row, is the same component given new props, and keeps its state.

import { createElement, useReducer, type ReactElement, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';

/** What a slot shows: its render, rendered as a component of its own, so a render that throws reaches the
 * Consumer's error boundary. */
function SlotContent({ show }: { readonly show: () => ReactNode }): ReactNode {
    return show();
}

/** Places `handling` in the Input Order of the product the portals render for (ADR-0240), as the product's `inOrder`
 * does: every input made in the product after it waits until the promise `handling` answers settles. */
export type PortalsOrder = (handling: () => PromiseLike<void>) => void;

/**
 * The portals of one ExGrid. The core mounts and takes away content in its own pass, outside React; each change
 * asks for one render of the ExGrid, made at once in the next microtask, so a slot's content stands, and its
 * control has taken a keyboard it was asked to, before the browser hands over the next input (the spine's sixth
 * rule). An input the product hands over itself comes sooner than that: the inputs held behind a Pending Commit or
 * placed work are taken one after another in one task (ADR-0380 section 3). So content that takes the keyboard holds
 * the inputs made after its mount in the product's Input Order until its render is made, as a Framework Adapter whose
 * contents arrive later than their slot does (ADR-0410 section 5): a held key that opens an editor, a menu or a panel
 * is followed by the next one only once the part it opened stands.
 *
 * Exported for the family's Framework Adapters (`@ex-grid/sheet-react`, `@ex-grid/pivot-react`,
 * `@ex-grid/chart-react`), whose components render a product's Chrome slots the same way, not for a Consumer: the
 * component holds one for its lifetime, renders its {@link GridPortals.elements} beside its root, and calls
 * {@link GridPortals.begin} and {@link GridPortals.end} as its product is made and goes.
 */
export class GridPortals {
    readonly #portals = new Map<string, ReactElement>();
    readonly #render: () => void;
    #owed = false;
    #live = true;
    #order: PortalsOrder | undefined;
    // The render owed, as the inputs held behind it wait for it, and what settles it once the render is made.
    #rendered: Promise<void> | undefined;
    #letGo: (() => void) | undefined;

    /** `render` asks the component holding the portals to render again, once per change. */
    constructor(render: () => void) {
        this.#render = render;
    }

    /** A slot's content, made once per mount: the ExGrid rendering again hands React the same element, and every
     * slot whose content was not mounted again skips its render (ADR-0003). */
    set(id: string, slot: HTMLElement, show: () => ReactNode): void {
        this.#portals.set(id, createPortal(createElement(SlotContent, { show }), slot, id));
        this.#owe();
    }

    /** Takes away the content set for `id`. */
    delete(id: string): void {
        this.#portals.delete(id);
        this.#owe();
    }

    /** Mounts `show` into `slot`, keyed by the slot, and answers the cleanup the core calls: the core's mount
     * function's shape, `(slot, context) => cleanup` (ADR-0350 section 9). `takesKeyboard` says the content takes the
     * keyboard as it is mounted, as an editor, a menu or a panel does: every input made in the product after the
     * mount then waits in its Input Order until the content is rendered (ADR-0410 section 5), where
     * {@link GridPortals.begin} was handed the order. */
    mount(slot: HTMLElement, show: () => ReactNode, takesKeyboard = false): () => void {
        const id = slotIdOf(slot);
        this.set(id, slot, show);
        if (takesKeyboard && this.#order !== undefined) {
            // Asked here and not in the work's turn: a turn that comes after the render would wait for one that is not
            // coming.
            const rendered = this.rendered();
            if (rendered !== undefined) this.#order(() => rendered);
        }
        return () => { this.delete(id); };
    }

    /** Settles once the contents set so far are rendered; `undefined` where no render is owed. */
    rendered(): Promise<void> | undefined {
        if (!this.#owed) return undefined;
        this.#rendered ??= new Promise<void>(resolve => { this.#letGo = resolve; });
        return this.#rendered;
    }

    /** A grid is made, after one this component held went, as StrictMode makes it again: it renders again. `order`
     * places work in the Input Order of the product the portals render for, the product's `inOrder`: with it, content that
     * takes the keyboard holds the inputs made after its mount until it is rendered ({@link GridPortals.mount}). A
     * product that keeps no Input Order hands none. */
    begin(order?: PortalsOrder): void {
        this.#live = true;
        this.#order = order;
    }

    /** The grid is going, and its content with it: nothing renders for it again. */
    end(): void {
        this.#live = false;
        this.#order = undefined;
        this.#portals.clear();
        this.#letInputsGo();
    }

    /** The portals, as the ExGrid renders them beside its root. */
    elements(): ReactElement[] {
        return [...this.#portals.values()];
    }

    #owe(): void {
        if (this.#owed || !this.#live) return;
        this.#owed = true;
        queueMicrotask(() => {
            this.#owed = false;
            try {
                if (this.#live) flushSync(this.#render);
            } finally {
                // Rendered, or failed in a way the Consumer's error boundary or the page hears: either way no input waits
                // on a render that is not coming.
                this.#letInputsGo();
            }
        });
    }

    #letInputsGo(): void {
        const letGo = this.#letGo;
        this.#rendered = undefined;
        this.#letGo = undefined;
        letGo?.();
    }
}

/** The portals of each ExGrid, by the element it renders: the grid's instance root. */
const portalsOf = new WeakMap<Element, GridPortals>();
const slotIds = new WeakMap<HTMLElement, string>();
let slots = 0;

/** A slot's key, the same for as long as the slot stands. */
function slotIdOf(slot: HTMLElement): string {
    let id = slotIds.get(slot);
    if (id === undefined) {
        slots += 1;
        id = `ex-slot-${slots}`;
        slotIds.set(slot, id);
    }
    return id;
}

/** Holds an ExGrid's portals, and a render of the component that asks for one; a family adapter's component holds
 * its product's the same way. */
export function useGridPortals(): GridPortals {
    const [, rendered] = useReducer((count: number) => count + 1, 0);
    const [portals] = useReducer((held: GridPortals) => held, undefined, () => new GridPortals(rendered));
    return portals;
}

/** Ties an ExGrid's portals to the element it renders, for its slots to find. */
export function holdPortals(root: Element, portals: GridPortals): void {
    portalsOf.set(root, portals);
}

/** The portals of the ExGrid `slot` stands in, or undefined outside one. */
export function portalsAround(slot: HTMLElement): GridPortals | undefined {
    for (let at: Element | null = slot.parentElement; at !== null; at = at.parentElement) {
        const portals = portalsOf.get(at);
        if (portals !== undefined) return portals;
    }
    return undefined;
}
