// Searching and filtering from the grid itself: the Search Box above the header (ADR-0852), the Filter Row under it (ADR-0853) and the
// band of conditions across columns (ADR-0855). Each shows the Filter in force, whoever set it, and hands the source the next one;
// which rows that leaves is the source's (ADR-0001).

import { gridLabelIds } from '../chrome/command-ids';
import { filledWords } from '../chrome/filled-words';
import { searchWords } from '../query/filter';
import { textFor } from '../cells/display-text';
import { itemAt } from '../must';
import { filterSearching, filterWhere, filtersEqual, searchesEqual, filterOf, filterWith } from '../source/filters';
import { searchedColumnsOf } from './grid-column';
import { FilterRow, type FilterRowField } from './filter-row';
import { FilterBuilderPanel, FilterBuilderBand } from './filter-builder';
import { groupSummary, type FilterBuilderColumn } from '../chrome/filter-builder-model';
import { filterBuilderLabelIds } from '../chrome/filter-builder-words';
import type { FilterGroup } from '../query/filter-group';
import { SearchBox } from './search-box';
import { hasColumnMenu, headerRowsOf } from './taken-options';
import type { GridHost } from './grid-host';

/** What the fields that search and filter asks of the grid. */
export type FilterBandsHost<Row> = Pick<GridHost<Row>,
    'columnMenu' | 'columnNamed' | 'columnWidths' | 'commits' | 'formulaBarPx' | 'header' | 'headerPx' | 'ids'
    | 'inputOrder' | 'invalidate' | 'keyboard' | 'labelOf' | 'live' | 'options' | 'pointed' | 'popovers' | 'reports'
    | 'reveals' | 'root' | 'rowHeadings' | 'scroll' | 'scroller' | 'settled' | 'source' | 'state'>;

/** The fields that search and filter the rows from the grid itself: the Search Box, the Filter Row and the Filter Builder's band. */
export class FilterBands<Row> {
    readonly #grid: FilterBandsHost<Row>;
    // The Search Box and the conditions across columns, each band on the root only while it is declared (ADR-0852, ADR-0855).
    readonly #searchBox: SearchBox;
    readonly #builderBand: FilterBuilderBand;
    // The Filter Row, in the scroll content only while it is declared, and the column whose field Tab owes the keyboard
    // once the pass that reveals it has painted it (ADR-0853).
    readonly #filterRow: FilterRow;
    #fieldOwed: string | undefined;

    constructor(grid: FilterBandsHost<Row>) {
        this.#grid = grid;
        const doc = grid.root.ownerDocument;
        const { clock } = grid.reports;
        const toGrid = (): void => {
            grid.keyboard.take();
            grid.inputOrder.answer();
        };
        const waited = (): void => { grid.settled.look(); };
        const focused = (): void => { grid.commits.fieldFocused(); };
        this.#filterRow = new FilterRow(doc, `${grid.ids}filters`, clock, {
            ask: (name, spec) => {
                grid.source.setFilter(filterWith(grid.state.filter, name, spec));
                grid.invalidate();
            },
            refused: sentence => { grid.live.sayRefusal(sentence); },
            move: (name, step) => this.#moveField(name, step),
            menu: name => {
                if (grid.options.columns.some(shown => shown.column.name === name && hasColumnMenu(grid.options, shown))) grid.columnMenu.toggle(name);
            },
            toGrid, waited, focused,
        });
        this.#searchBox = new SearchBox(doc, clock, { ask: text => { this.search(text); }, toGrid, waited, focused });
        this.#builderBand = new FilterBuilderBand(doc, `${grid.ids}conditions`, {
            open: () => { this.#toggleBuilder(); },
            clear: () => {
                this.#setWhere(undefined);
                grid.keyboard.take();
            },
            toGrid, focused,
        });
    }

    /** Hands the source its Filter with a Search of the words over the columns shown. */
    search(text: string): void {
        if (typeof text !== 'string') throw new TypeError('search is handed the text to search the rows for.');
        const searched = searchWords(text).length > 0;
        const columns = this.searched;
        if (searched && columns.length === 0) throw new Error('No column of the grid can be searched: every one is `queryable: false` (ADR-0852).');
        const filter = this.#grid.state.filter;
        const search = searched ? { text: text.trim(), columns } : undefined;
        if (searchesEqual(search, filter?.search)) return;
        this.#grid.source.setFilter(filterSearching(filter, search));
        this.#grid.invalidate();
    }

    /** Whether something of these is still to come: words typed and not asked for yet, or a field owed the keyboard. */
    get waits(): boolean {
        return this.#searchBox.waiting || this.#filterRow.waiting || this.#fieldOwed !== undefined;
    }

    /** Whether an element is the Search Box's field, the conditions' button or one of the Filter Row's fields. */
    owns(target: EventTarget | null): boolean {
        return target !== null && (target === this.#searchBox.field || target === this.#builderBand.button || this.#filterRow.owns(target));
    }

    /** The Filter Row's element, a row the grid element owns while it stands. */
    get rowElement(): HTMLElement {
        return this.#filterRow.element;
    }

    /** The bands above the header: the Search Box, and the conditions across columns. */
    paint(): void {
        this.#paintSearchBox();
        this.#paintBuilder();
    }

    dispose(): void {
        this.#searchBox.dispose();
        this.#builderBand.element.remove();
        this.#filterRow.dispose();
    }

    /** The columns a Search of the grid's own names: those shown that the source may be asked about. */
    get searched(): readonly string[] {
        return searchedColumnsOf(this.#grid.options.columns);
    }

    /** The Filter Row's fields stand over the columns the header paints, and show each column's condition in force (ADR-0853). */
    paintRow(): void {
        const row = this.#filterRow;
        if (!this.#grid.options.showFilterRow) {
            if (row.element.contains(this.#grid.root.ownerDocument.activeElement)) this.#grid.keyboard.take();
            if (row.element.isConnected) row.dispose();
            this.#fieldOwed = undefined;
            return;
        }
        if (this.#grid.header.element.nextSibling !== row.element) this.#grid.header.element.after(row.element);
        const { geometry } = this.#grid.columnWidths.styles;
        const stands = geometry.count === this.#grid.options.columns.length;
        const field = (c: number): FilterRowField => {
            const { column, header } = itemAt(this.#grid.options.columns, c);
            const pinned = geometry.isHeld(c);
            return {
                name: column.name, index: c, pinned, style: pinned ? this.#grid.columnWidths.styles.pinnedCell(c) : this.#grid.columnWidths.styles.cell(c),
                awayStyle: `position: absolute; left: ${geometry.offsetPxOf(c)}px; width: ${geometry.widthPxOf(c)}px`,
                column: column.queryable === false ? undefined : { type: column.type, dateType: column.dateType, culture: this.#grid.options.culture, temporal: this.#grid.options.temporal, words: id => this.#grid.labelOf(id) },
                spec: filterOf(this.#grid.state.filter, column.name),
                label: filledWords(this.#grid.labelOf(gridLabelIds.filterRowField), { label: header }),
                textOf: value => textFor(column, value),
            };
        };
        const scrollable = this.#grid.scroll.scrollable;
        const slice = scrollable === undefined ? [] : Array.from({ length: scrollable.count }, (_, i) => scrollable.start + i);
        const painted = [...geometry.heldColumns, ...slice].toSorted((a, b) => a - b);
        row.paint({
            topPx: this.#grid.headerPx, heightPx: this.#grid.options.metrics.headerHeightPx, rowIndex: headerRowsOf(this.#grid.options.headerLayout) + 1,
            lead: this.#grid.rowHeadings.style, gap: scrollable !== undefined && this.#grid.columnWidths.styles.hasGap(scrollable.start) ? this.#grid.columnWidths.styles.gap(scrollable.start) : undefined,
            trailing: { first: geometry.firstTrailing, gap: this.#grid.columnWidths.styles.gapBeforeTrailing(scrollable) },
            fields: stands ? painted.map(field) : [],
            fieldOf: name => {
                const c = stands ? this.#grid.columnNamed(name) : undefined;
                return c === undefined ? undefined : field(c);
            },
            words: id => this.#grid.labelOf(id),
        });
        if (this.#fieldOwed !== undefined && row.focus(this.#fieldOwed)) {
            this.#fieldOwed = undefined;
            // The field left may stand for a column scrolled away, kept only while it held the keyboard.
            this.#grid.invalidate();
        }
    }

    // Tab from one column's field to the next that has one, revealed first; past the last the keyboard is the grid's, and
    // before the first the browser's own Shift+Tab goes on.
    #moveField(name: string, step: 1 | -1): boolean {
        const from = this.#grid.columnNamed(name);
        if (from === undefined) return false;
        let to = from + step;
        while (to >= 0 && to < this.#grid.options.columns.length && itemAt(this.#grid.options.columns, to).column.queryable === false) to += step;
        if (to < 0) return false;
        this.#grid.inputOrder.answer();
        if (to >= this.#grid.options.columns.length) {
            this.#grid.keyboard.take();
        } else {
            this.#grid.reveals.showColumns(to, to);
            this.#fieldOwed = itemAt(this.#grid.options.columns, to).column.name;
        }
        return true;
    }

    // The columns the Filter Builder offers: those shown that carry a value.
    get #builderColumns(): readonly FilterBuilderColumn[] {
        return this.#grid.options.columns.filter(({ column }) => column.queryable !== false).map(({ column, header }) => ({
            name: column.name, header, type: column.type, dateType: column.dateType, culture: this.#grid.options.culture, temporal: this.#grid.options.temporal,
            words: id => this.#grid.labelOf(id), textOf: value => textFor(column, value),
        }));
    }

    // The conditions across columns, every other part of the Filter kept (ADR-0855).
    #setWhere(where: FilterGroup | undefined): void {
        const { filter } = this.#grid.state;
        this.#grid.inputOrder.answer();
        const next = filterWhere(filter, where);
        if (!filtersEqual(filter, next)) this.#grid.source.setFilter(next);
    }

    // The band's button opens the panel, and closes it where it stands. An open edit is committed first, as a column's menu
    // commits it (ADR-0010, ADR-0034).
    #toggleBuilder(): void {
        this.#grid.inputOrder.answer();
        if (this.#grid.pointed.now() || !this.#grid.commits.commit()) return;
        const standing = this.#grid.popovers.standing;
        if (standing?.kind === 'consumer' && standing.element.querySelector('.ex-builder') !== null) {
            this.#grid.popovers.close(true);
            return;
        }
        const panel = new FilterBuilderPanel(this.#grid.root.ownerDocument, {
            id: `${this.#grid.ids}builder`, columns: this.#builderColumns, group: this.#grid.state.filter?.where, words: id => this.#grid.labelOf(id),
            apply: group => {
                this.#grid.popovers.close(true);
                this.#setWhere(group);
            },
            cancel: () => { this.#grid.popovers.close(true); },
            refused: words => { this.#grid.live.sayRefusal(words); },
        });
        this.#grid.popovers.standFrame(() => panel.element, this.#grid.labelOf(filterBuilderLabelIds.title));
        panel.focusFirst();
    }

    // The band says the conditions in force, whoever set them: the panel, code, or a view brought back.
    #paintBuilder(): void {
        const { element: band } = this.#builderBand;
        if (!this.#grid.options.showFilterBuilder) {
            if (band.contains(this.#grid.root.ownerDocument.activeElement)) this.#grid.keyboard.take();
            if (band.isConnected) band.remove();
            return;
        }
        if (band.parentNode !== this.#grid.root) this.#grid.scroller.before(band);
        const width = this.#grid.options.width === 'stretch' ? undefined : this.#grid.options.width;
        const across = this.#grid.options.showSearchBox
            ? width === undefined ? 'left: 50%; right: 0' : `left: ${width / 2}px; width: ${width / 2}px`
            : width === undefined ? 'left: 0; right: 0' : `left: 0; width: ${width}px`;
        const where = this.#grid.state.filter?.where;
        const columns = this.#builderColumns;
        this.#builderBand.paint({
            style: `top: ${this.#grid.formulaBarPx}px; height: ${this.#grid.options.metrics.headerHeightPx}px; ${across}`,
            summary: where === undefined ? '' : groupSummary(where, name => columns.find(column => column.name === name), id => this.#grid.labelOf(id)),
            enabled: columns.length > 0,
            openLabel: this.#grid.labelOf(filterBuilderLabelIds.open), clearLabel: this.#grid.labelOf(filterBuilderLabelIds.clear),
        });
    }

    // The Search Box shows the words in force, whoever set them: the box, the handle, or a view brought back.
    #paintSearchBox(): void {
        const box = this.#searchBox;
        if (!this.#grid.options.showSearchBox) {
            if (box.band.contains(this.#grid.root.ownerDocument.activeElement)) this.#grid.keyboard.take();
            if (box.band.isConnected) box.dispose();
            return;
        }
        // Before the scroller, so Tab comes to the box ahead of the grid.
        if (box.band.parentNode !== this.#grid.root) this.#grid.scroller.before(box.band);
        const search = this.#grid.state.filter?.search;
        box.paint({
            topPx: this.#grid.formulaBarPx,
            heightPx: this.#grid.options.metrics.headerHeightPx,
            widthPx: this.#grid.options.width === 'stretch' ? undefined : this.#grid.options.width,
            shared: this.#grid.options.showFilterBuilder,
            text: search === undefined ? '' : search.text,
            enabled: this.searched.length > 0,
            label: this.#grid.labelOf(gridLabelIds.searchBox),
            clearLabel: this.#grid.labelOf(gridLabelIds.searchBoxClear),
        });
    }
}
