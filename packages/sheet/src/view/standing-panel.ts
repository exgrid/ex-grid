// A panel of the Sheet's own while it stands in its grid's popover frame (ADR-0050 item 16): Format Cells, a Toolbar
// Item's list, a dialog. The grid closing the popover itself, by Escape or a press elsewhere, tells the Sheet nothing:
// the record stands, its frame gone, until the next opening or move drops it, and nothing reads it as open meanwhile,
// as only the panel's own controls do anything.

import type { GridSelection } from '@ex-grid/core';

/** What is kept of a panel that stands: the panel, and the Selection it was opened over where a move from it ends the
 * panel. */
export interface Standing {
    readonly panel: { readonly element: HTMLElement };
    readonly selection?: GridSelection;
}

/** One kind of panel, of which one stands at a time or none. */
export class StandingPanel<Kept extends Standing> {
    readonly #closeFrame: (element: HTMLElement) => void;
    #kept: Kept | undefined;

    /** `closeFrame` closes the grid's popover where the element it is handed stands in it, and gives the keyboard
     * back. */
    constructor(closeFrame: (element: HTMLElement) => void) {
        this.#closeFrame = closeFrame;
    }

    /** What was kept of the panel that stands, or stood until its frame closed. */
    get kept(): Kept | undefined {
        return this.#kept;
    }

    /** Whether `panel` is the one kept: what is asked of one that is no longer comes to nothing. */
    is(panel: Kept['panel']): boolean {
        return this.#kept?.panel === panel;
    }

    /** A panel stands from now on, its frame open. */
    stand(kept: Kept): void {
        this.#kept = kept;
    }

    /** `panel`'s OK: `act` is done, and ends the panel unless it answers why it was refused, which the panel shows. On
     * a panel that no longer stands nothing is done. */
    settle(panel: Kept['panel'], act: () => string | undefined): string | undefined {
        if (!this.is(panel)) return undefined;
        const refused = act();
        if (refused === undefined) this.end();
        return refused;
    }

    /** `panel`'s Cancel. */
    cancel(panel: Kept['panel']): void {
        if (this.is(panel)) this.end();
    }

    /** Lets go of the panel, its frame closed or about to be another's. */
    forget(): void {
        this.#kept = undefined;
    }

    /** Ends the panel where it stands: the grid's popover closes and gives the keyboard back. One the grid already
     * closed has left its frame, and only the record goes. */
    end(): void {
        const kept = this.#kept;
        if (kept === undefined) return;
        this.#kept = undefined;
        this.#closeFrame(kept.panel.element);
    }

    /** Whether the Selection has moved from the one the panel was opened over. The notice of that one, which the grid
     * gives after its paint, is no move. */
    movedFrom(selection: GridSelection): boolean {
        return this.#kept?.selection?.equals(selection) === false;
    }
}
