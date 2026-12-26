// Format Cells drawn by a Chrome (ADR-0390): the slot's content in the place of the built-in panel, asked the same of.

import { mountedSlot, type SheetFormatCellsSlot, type SheetFormatCellsSlotContext } from '../sheet-chrome-slots';

/** The slot a Chrome draws Format Cells in, in the grid's popover frame, and its contents, taken away however the frame
 * closes. Its calls reach nothing once they are. */
export class SlottedFormatCells {
    /** The slot, which stands in the grid's popover frame. */
    readonly element: HTMLElement;
    readonly #mount: SheetFormatCellsSlot;
    #cleanup: (() => void) | undefined;
    #live = false;

    constructor(doc: Document, mount: SheetFormatCellsSlot) {
        this.#mount = mount;
        this.element = doc.createElement('div');
        // A class of its own, by which Ctrl+1 inside it opens nothing more: not the built-in Format Cells', whose layout
        // is the built-in contents'.
        this.element.className = 'ex-format-cells-slot';
    }

    /** Whether the slot's contents stand in it. */
    get live(): boolean {
        return this.#live;
    }

    /** Puts the Chrome's contents in the slot. */
    mount(context: SheetFormatCellsSlotContext): void {
        this.#live = true;
        this.#cleanup = mountedSlot('formatCells', () => this.#mount(this.element, context));
    }

    /** The frame closed: the contents are taken away. */
    dispose(): void {
        if (!this.#live) return;
        this.#live = false;
        const cleanup = this.#cleanup;
        this.#cleanup = undefined;
        cleanup?.();
    }
}
