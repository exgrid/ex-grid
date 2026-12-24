// The Row Panels of a React ExGrid (ADR-0876): the core opens a slot under a row, and React renders the panel's content into
// it as a portal of the ExGrid, so the component in it keeps its state for as long as the panel stands.

import type { ReactNode } from 'react';
import type { GridRowPanel } from '@ex-grid/core';
import type { GridPortals } from './portals';

/** The mount function the core is handed for a Consumer's `rowPanel`: one for the ExGrid's lifetime, so a render function
 * written inline, new at every render of the page, renders the open panels again and mounts none of them afresh. */
export class RowPanelPortals<Row> {
    readonly #portals: GridPortals;
    readonly #open = new Map<HTMLElement, Row>();
    #render: ((row: Row) => ReactNode) | undefined;

    constructor(portals: GridPortals) {
        this.#portals = portals;
    }

    /** The mount function for `render`, the page's own as this render handed it; none where it gave none. */
    taking(render: ((row: Row) => ReactNode) | undefined): GridRowPanel<Row> | undefined {
        if (render !== undefined && typeof render !== 'function') throw new TypeError('rowPanel is a function of the row, answering what its panel shows (ADR-0876).');
        const was = this.#render;
        this.#render = render;
        if (render === undefined) return undefined;
        if (render !== was) for (const [slot, row] of this.#open) this.#portals.mount(slot, () => render(row));
        return this.#mount;
    }

    readonly #mount: GridRowPanel<Row> = (slot, { row }) => {
        const unmount = this.#show(slot, row);
        return {
            update: next => { this.#show(slot, next.row); },
            rendered: () => this.#portals.rendered(),
            unmount: () => {
                this.#open.delete(slot);
                unmount();
            },
        };
    };

    #show(slot: HTMLElement, row: Row): () => void {
        const render = this.#render;
        if (render === undefined) throw new Error('Internal: a Row Panel was mounted in an ExGrid given no rowPanel.');
        this.#open.set(slot, row);
        return this.#portals.mount(slot, () => render(row));
    }
}
