// Choosing the columns shown (ADR-0856): the Column Panel in a popover's frame. It answers for the columns it was opened over, so it
// closes once the grid is given others.

import { ColumnPanel } from './column-panel';
import { columnPanelEntries } from '../chrome/column-panel-model';
import { columnPanelLabelIds } from '../chrome/column-panel-words';
import type { TakenOptions } from './taken-options';
import type { GridHost } from './grid-host';

/** What the Column Panel asks of the grid. */
export type ChosenColumnsHost<Row> = Pick<GridHost<Row>,
    'columnWidths' | 'commits' | 'ids' | 'inputOrder' | 'labelOf' | 'live' | 'options' | 'pointed' | 'popovers' | 'root'>;

/** Opens the Column Panel over the columns as they stand, and closes it once they are others. */
export class ChosenColumns<Row> {
    readonly #grid: ChosenColumnsHost<Row>;
    // What the Column Panel that stands was opened on (ADR-0856): the choices, the columns and the pinned count.
    #standing: { readonly frame: HTMLElement; readonly on: string } | undefined;

    constructor(grid: ChosenColumnsHost<Row>) {
        this.#grid = grid;
    }

    // The declarations a Column Panel is opened on, as text to compare: the choices, the columns in their order and the pinned count.
    #subject(): string {
        return JSON.stringify([this.#grid.options.columnPanel?.choices, this.#grid.options.columns.map(({ column: { name } }) => name), this.#grid.columnWidths.styles.geometry.requestedPinnedCount,
            this.#grid.columnWidths.styles.geometry.requestedPinnedTrailingCount]);
    }

    /** A Column Panel answers for the columns it was opened on: over others it closes, as a Cancel (ADR-0856). One whose
     * frame is no longer the popover stands no more. */
    review(): void {
        const standing = this.#standing;
        if (standing === undefined || this.#grid.popovers.standing?.element !== standing.frame) return;
        if (standing.on !== this.#subject()) this.#grid.popovers.close(true);
    }

    /** Stands the panel over the columns as they are now. False where an open edit could not be committed first. */
    open(declared: NonNullable<TakenOptions<Row>['columnPanel']>): boolean {
        this.#grid.inputOrder.answer();
        if (this.#grid.pointed.now() || !this.#grid.commits.commit()) return false;
        const panel = new ColumnPanel(this.#grid.root.ownerDocument, {
            id: `${this.#grid.ids}columns`,
            entries: columnPanelEntries(declared.choices, this.#grid.options.columns.map(({ column: { name } }) => name), this.#grid.columnWidths.styles.geometry.requestedPinnedCount,
                this.#grid.columnWidths.styles.geometry.requestedPinnedTrailingCount),
            words: id => this.#grid.labelOf(id),
            apply: chosen => {
                this.#grid.popovers.close(true);
                this.#grid.options.columnPanel?.heard(chosen);
            },
            cancel: () => { this.#grid.popovers.close(true); },
            say: words => { this.#grid.live.sayRefusal(words); },
        });
        this.#grid.popovers.standFrame(() => panel.element, this.#grid.labelOf(columnPanelLabelIds.title));
        const frame = this.#grid.popovers.standing?.element;
        if (frame === undefined) throw new Error('Internal: the Column Panel stands in no frame.');
        this.#standing = { frame, on: this.#subject() };
        panel.focusFirst();
        return true;
    }
}
