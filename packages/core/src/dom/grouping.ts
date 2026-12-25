// Grouping by columns (ADR-0862): the Group Panel above the header, a chip for each column grouped by, and the user's asks, which the
// Consumer answers with rows grouped anew. The grid groups nothing itself (ADR-0001).

import { gridLabelIds } from '../chrome/command-ids';
import { filledWords } from '../chrome/filled-words';
import { itemAt } from '../must';
import { sameItems } from '../same-items';
import { GroupPanel, type GroupPanelPlace } from './group-panel';
import type { GridHost } from './grid-host';

/** What the Group Panel asks of the grid. */
export type GroupingHost<Row> = Pick<GridHost<Row>,
    'columnDrag' | 'columnNamed' | 'commits' | 'formulaBarPx' | 'labelOf' | 'options' | 'reconcileSelection' | 'root'
    | 'scroller'>;

/** Shows the columns the rows are grouped by as chips, and tells the Consumer what the user asks to group by. */
export class Grouping<Row> {
    readonly #grid: GroupingHost<Row>;
    // The band that holds the columns the rows are grouped by (ADR-0862).
    readonly #panel: GroupPanel;

    constructor(grid: GroupingHost<Row>) {
        this.#grid = grid;
        this.#panel = new GroupPanel(grid.root.ownerDocument, {
            pressed: (name, event) => { if (grid.commits.commit()) grid.columnDrag.beginChip(name, event); },
            removed: name => { if (grid.commits.commit()) this.ask(grid.options.grouping?.by.filter(each => each !== name)); },
        });
    }

    // Where the panel's top is in the grid's box: under the Formula Bar and the band of the Search Box and the conditions.
    get topPx(): number {
        return this.#grid.formulaBarPx + (this.#grid.options.showSearchBox || this.#grid.options.showFilterBuilder ? this.#grid.options.metrics.headerHeightPx : 0);
    }

    // Where a column let go over the Group Panel would go in it: nowhere outside it (ADR-0862).
    placeAt(target: EventTarget | null): GroupPanelPlace | undefined {
        return this.#panel.placeAt(target);
    }

    // The Group Panel (ADR-0862): a chip per column grouped by, in its header's words, or the name where the grid has no
    // such column.
    paint(): void {
        const grouping = this.#grid.options.grouping;
        const panel = this.#panel;
        if (grouping?.shown !== true) {
            panel.band.remove();
            return;
        }
        if (panel.band.parentNode !== this.#grid.root) this.#grid.scroller.after(panel.band);
        const { name, place } = this.#grid.columnDrag.held;
        panel.paint({
            topPx: this.topPx, heightPx: this.#grid.options.metrics.headerHeightPx, widthPx: this.#grid.options.width === 'stretch' ? undefined : this.#grid.options.width,
            chips: grouping.by.map(each => {
                const column = this.#grid.columnNamed(each);
                const label = column === undefined ? each : itemAt(this.#grid.options.columns, column).header;
                return { name: each, label, remove: filledWords(this.#grid.labelOf(gridLabelIds.groupPanelRemove), { label }) };
            }),
            label: this.#grid.labelOf(gridLabelIds.groupPanel), empty: this.#grid.labelOf(gridLabelIds.groupPanelEmpty),
            drop: name === undefined || place === undefined ? undefined : { name, place },
        });
    }

    // Whether the user may group by a column (ADR-0862): one with values to group by, unless it is declared otherwise.
    groupable(column: number): boolean {
        const { column: { queryable, groupable } } = itemAt(this.#grid.options.columns, column);
        return queryable !== false && groupable !== false;
    }

    // What the user asked to group by, said to the Consumer; nothing where it is nothing new.
    ask(by: readonly string[] | undefined): void {
        const grouping = this.#grid.options.grouping;
        if (grouping === undefined || by === undefined || sameItems(by, grouping.by)) return;
        this.#grid.reconcileSelection();
        grouping.heard(Object.freeze([...by]));
    }
}
