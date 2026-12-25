import type { RowKey, RowKeyOf } from './row-key';
import { RowHeights, type RowHeightRun } from '../viewport/row-heights';

/** The Row Panels an in-memory source opens under its rows (ADR-0876). */
export interface GridRowPanels<Row> {
    /** How tall the panel under a row is once it is open, in CSS pixels, or `undefined` for a row with none to open. Said
     * and never measured: contents taller than it scroll in it. Asked of this source's rows alone, never of a group, a
     * subtotal or a trailing row. */
    readonly heightOf: (row: Row) => number | undefined;
    /** The Row Keys whose panels are open to begin with, as `openKeys` answered them; none unless given. */
    readonly openKeys?: Iterable<RowKey>;
}

/** Which Row Panels of an in-memory source are open (ADR-0876). It is kept by Row Key, so it outlives a Sort, a Filter and a
 * row's next version. */
export interface RowPanels<Row> {
    /** Whether the panel under a row is open, or `undefined` for a row that has none, a group, a subtotal or a trailing row
     * among them: what the grid's `rowOpen` answers. */
    isOpen(row: Row): boolean | undefined;
    /** Opens or closes the panel under a row. The row at the grid's top edge stays where it is, and so does the Selection. A
     * row that has no panel is refused. */
    setOpen(row: Row, open: boolean): void;
    /** Opens the panel under every row of the source that has one, those the Filter leaves out among them. */
    openAll(): void;
    /** Closes them all. */
    closeAll(): void;
    /** The Row Keys whose panels are open, for a page that keeps them: those of rows filtered out or gone among them. */
    readonly openKeys: readonly RowKey[];
    /** Opens the panels under these Row Keys and closes every other. A key the source holds no row under yet is kept. */
    setOpenKeys(keys: Iterable<RowKey>): void;
    /** Asks `heightOf` again for every panel open: call it when a height kept beside the rows changed. */
    heightsChanged(): void;
}

/** What the panels of a source are read against. */
export interface RowPanelsHost<Row> {
    readonly rowKey: RowKeyOf<Row>;
    /** Whether the source holds a row of its own under a key: a row its Consumer's grouping or `trailingRows` made is none. */
    readonly holds: (key: RowKey) => boolean;
    /** Every row of the source, whatever the Filter. */
    readonly rows: () => Iterable<Row>;
    /** Takes what is open now into the source's state, and answers whether that changed it. */
    readonly show: () => boolean;
    /** Tells the source's listeners. */
    readonly notify: () => void;
}

/** The Row Panels of one in-memory source: which are open, and the heights they come to over a Window. */
export class RowPanelKeeper<Row> {
    readonly #host: RowPanelsHost<Row>;
    readonly #heightOf: (row: Row) => number | undefined;
    #open: ReadonlySet<RowKey>;
    /** What the Consumer is handed. */
    readonly panels: RowPanels<Row>;

    constructor({ heightOf, openKeys = [] }: GridRowPanels<Row>, host: RowPanelsHost<Row>) {
        if (typeof heightOf !== 'function') throw new TypeError('rowPanels has a heightOf, a function of the row answering how tall its panel is, or undefined for none (ADR-0876).');
        this.#host = host;
        this.#heightOf = heightOf;
        this.#open = new Set(openKeys);
        const openKeysNow = (): readonly RowKey[] => Object.freeze([...this.#open]);
        this.panels = Object.freeze({
            isOpen: (row: Row) => this.#isOpen(row),
            setOpen: (row: Row, open: boolean) => { this.#setOpen(row, open); },
            openAll: () => { this.#show([...this.#open, ...this.#keysWithPanel()]); },
            closeAll: () => { this.#show([]); },
            get openKeys() { return openKeysNow(); },
            setOpenKeys: (keys: Iterable<RowKey>) => { this.#show(keys); },
            heightsChanged: () => { this.#show(this.#open); },
        });
    }

    /** The heights of the panels open under a Window's rows, or `undefined` while there are none. */
    heightsOver(window: readonly Row[]): RowHeights | undefined {
        const { rowKey, holds } = this.#host;
        const runs: RowHeightRun[] = [];
        // Few are open as a rule, so the walk ends at the last of them.
        let left = this.#open.size;
        for (const [position, row] of window.entries()) {
            if (left === 0) break;
            const key = rowKey(row);
            if (!this.#open.has(key) || !holds(key)) continue;
            left -= 1;
            const heightPx = this.#heightOf(row);
            if (heightPx !== undefined) runs.push({ row: position, heightPx });
        }
        return runs.length === 0 ? undefined : RowHeights.of(runs);
    }

    #isOpen(row: Row): boolean | undefined {
        const key = this.#host.rowKey(row);
        return this.#host.holds(key) && this.#heightOf(row) !== undefined ? this.#open.has(key) : undefined;
    }

    #setOpen(row: Row, open: boolean): void {
        const was = this.#isOpen(row);
        if (was === undefined) {
            throw new Error(`The row under the Row Key ${String(this.#host.rowKey(row))} has no panel to open: it is none of this source's rows, or heightOf answers undefined for it (ADR-0876).`);
        }
        if (was === open) return;
        const key = this.#host.rowKey(row);
        this.#show(open ? [...this.#open, key] : [...this.#open].filter(each => each !== key));
    }

    * #keysWithPanel(): Iterable<RowKey> {
        for (const row of this.#host.rows()) if (this.#heightOf(row) !== undefined) yield this.#host.rowKey(row);
    }

    // What was open stands where the Consumer's function throws, or a height it answers is refused.
    #show(keys: Iterable<RowKey>): void {
        const before = this.#open;
        this.#open = new Set(keys);
        let changed: boolean;
        try {
            changed = this.#host.show();
        } catch (error) {
            this.#open = before;
            throw error;
        }
        if (changed) this.#host.notify();
    }
}
