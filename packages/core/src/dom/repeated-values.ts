// Which rows are painted joined in the columns that show repeated values once, and which of them shows the value (ADR-0878).
// Of the look alone: every row still holds its value, and every other part of the grid reads it there.

import { itemAt } from '../must';
import type { RowKind } from '../paint/row-classes';
import { sameValue } from '../source/filters';
import type { ResolvedColumn } from './grid-column';

/** What a painted cell of a Value Run of two rows or more wears. */
export interface RepeatedCell {
    /** Whether the row below it is of the same run, so that no rule is drawn between them. */
    readonly runsOn: boolean;
    /** Whether the run's value stands in it: it is the run's first row in sight. */
    readonly shows: boolean;
}

/** What a painted row holds of its columns' Value Runs. */
export interface RepeatedRow {
    /** By the column's place, for the cells of a run of two rows or more. */
    readonly cells: ReadonlyMap<number, RepeatedCell>;
    /** Everything `cells` follows from beside the row itself, so that a row paints again when it changes, and not otherwise. */
    readonly key: string;
}

/** A row of the result with the rows beside it that may be of its runs. */
export interface RowAmongOthers<Row> {
    readonly index: number;
    readonly row: Row;
    readonly above: Row | undefined;
    readonly below: Row | undefined;
}

/** A row no column of which is in a run of two rows or more. */
export const noRepeats: RepeatedRow = Object.freeze({ cells: new Map<number, RepeatedCell>(), key: '' });

// Two rows one above the other, and how many of the columns, from the left, hold the same value in both before the first that does not.
interface Pair<Row> {
    readonly upper: Row;
    readonly lower: Row;
    readonly same: number;
}

/** The columns of one column list that show repeated values once. */
export class RepeatedValues<Row> {
    readonly #columns: readonly ResolvedColumn<Row>[];
    readonly #places: readonly number[];
    #kindOf: ((row: Row) => RowKind) | undefined;
    // The pairs compared in the pass before and in this one, by the upper row's position: a pass over the same rows compares nothing.
    #before = new Map<number, Pair<Row>>();
    #now = new Map<number, Pair<Row>>();

    private constructor(columns: readonly ResolvedColumn<Row>[], places: readonly number[]) {
        this.#columns = columns;
        this.#places = places;
    }

    /** Those of `columns`, or `undefined` where every one shows its value in every row. */
    static of<Row>(columns: readonly ResolvedColumn<Row>[]): RepeatedValues<Row> | undefined {
        const places = columns.flatMap(({ repeatsOnce }, place) => (repeatsOnce ? [place] : []));
        return places.length === 0 ? undefined : new RepeatedValues(columns, places);
    }

    /** Whether they are the ones of `columns`. */
    isOf(columns: readonly ResolvedColumn<Row>[]): boolean {
        return this.#columns === columns;
    }

    /** Begins a pass over the painted rows, whose roles `kindOf` tells. */
    begin(kindOf: ((row: Row) => RowKind) | undefined): void {
        this.#before = kindOf === this.#kindOf ? this.#now : new Map<number, Pair<Row>>();
        this.#now = new Map<number, Pair<Row>>();
        this.#kindOf = kindOf;
    }

    /** What the row wears, with `top` the first row in sight. */
    of({ index, row, above, below }: RowAmongOthers<Row>, top: number): RepeatedRow {
        const joinedAbove = above === undefined ? 0 : this.#same(index - 1, above, row);
        const joinedBelow = below === undefined ? 0 : this.#same(index, row, below);
        if (joinedAbove === 0 && joinedBelow === 0) return noRepeats;
        const cells = new Map<number, RepeatedCell>();
        for (const [nth, place] of this.#places.entries()) {
            if (nth >= joinedAbove && nth >= joinedBelow) break;
            // A blank joins nothing, and stands between no two rows of a run to its right.
            if (this.#isBlank(row, place)) continue;
            const runsOn = nth < joinedBelow;
            // Above the first row in sight only a run that ends there still says its value; from it on, the run's first row, or the
            // first in sight of a run begun above.
            cells.set(place, { runsOn, shows: index < top ? !runsOn : index === top || nth >= joinedAbove });
        }
        return cells.size === 0 ? noRepeats : { cells, key: `${joinedAbove}/${joinedBelow}/${Math.sign(index - top)}` };
    }

    #same(index: number, upper: Row, lower: Row): number {
        const was = this.#now.get(index) ?? this.#before.get(index);
        const pair = was?.upper === upper && was.lower === lower ? was : { upper, lower, same: this.#compared(upper, lower) };
        this.#now.set(index, pair);
        return pair.same;
    }

    #compared(upper: Row, lower: Row): number {
        const kindOf = this.#kindOf;
        if (kindOf !== undefined && (kindOf(upper) !== 'detail' || kindOf(lower) !== 'detail')) return 0;
        const differs = this.#places.findIndex(place => !sameValue(this.#valueOf(upper, place), this.#valueOf(lower, place)));
        return differs === -1 ? this.#places.length : differs;
    }

    #isBlank(row: Row, place: number): boolean {
        const value = this.#valueOf(row, place);
        return value === undefined || value === null || value === '';
    }

    #valueOf(row: Row, place: number): unknown {
        return itemAt(this.#columns, place).column.value(row);
    }
}
