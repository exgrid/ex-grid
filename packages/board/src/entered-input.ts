// What the user filled in on a bound Board (ADR-0806): the rows of an input known by its key, the values written beside
// them, and the Snapshot the views read, which holds both. C#'s EnteredInput, but for the entering, which is the browser's.

import { BoardRefusedError, type BoardInput, type EnteredColumn, type Snapshot } from '@ex-grid/data';
import { BoardEnteredChange, type BoardEnteredRow } from './board-diff';
import { tupleKey, valueAt, type BoardValue } from './link-condition';
import { defined, elementAt } from './must';
import { count, grouped, quoted } from './words';

/** A value the user writes into an Entered Column of a row (ADR-0806). */
export interface BoardEntry {
    /** The row's position in the Snapshot the input is bound to. */
    readonly row: number;
    /** The Entered Column. */
    readonly column: string;
    /** The value, of the column's kind; `undefined` takes away what the user wrote, so that the cell is Blank, or as the column
     * it starts as has it. */
    readonly value: Exclude<BoardValue, null> | undefined;
}

type Values = ReadonlyMap<string, Exclude<BoardValue, null>>;

/** An input the user fills in, bound to its data, with what was filled in: a new one for each change. */
export class EnteredInput {
    readonly #input: BoardInput;
    readonly #host: Snapshot;
    // What is written in each row, by its position there; a row with nothing written is not held.
    readonly #rows: ReadonlyMap<number, Values>;

    /** The host's Snapshot with the Entered Columns after its own. */
    readonly snapshot: Snapshot;

    private constructor(input: BoardInput, host: Snapshot, rows: ReadonlyMap<number, Values>) {
        this.#input = input;
        this.#host = host;
        this.#rows = rows;
        this.snapshot = input.withEntered(host, new Map(input.entered.map(column => [column.name, this.#valuesOf(column)])));
    }

    /** `input` over the Snapshot it is bound to, with what `change`, already fitted to the input, holds for the rows still there;
     * how many are not is told to `dropped`. Refused: two rows with one key, and a row with a Blank in its key. */
    static bind(input: BoardInput, host: Snapshot, change: BoardEnteredChange | undefined, dropped: string[]): EnteredInput {
        const at = positionsByKey(input, host);
        const rows = new Map<number, Values>();
        let gone = 0;
        for (const { key, values } of change === undefined ? [] : change.rows) {
            const row = at.get(tupleKey(key));
            if (row === undefined) gone++;
            else rows.set(row, values);
        }
        if (gone > 0) dropped.push(`inputs.${input.name}: ${count(gone, 'row')} the user filled in ${gone === 1 ? 'is' : 'are'} no longer in the data.`);
        return new EnteredInput(input, host, rows);
    }

    /** This with `entries` written. A column the user does not fill in, and a row the data does not have, throw. */
    with(entries: readonly BoardEntry[]): EnteredInput {
        const rows = new Map<number, Values>(this.#rows);
        for (const { row, column, value } of entries) {
            if (!this.#input.entered.some(({ name }) => name === column)) throw new RangeError(`Column '${column}' of input '${this.#input.name}' is not one the user fills in.`);
            if (!Number.isInteger(row) || row < 0 || row >= this.#host.rowCount) throw new RangeError(`Input '${this.#input.name}' has no row ${String(row)}.`);
            const written = new Map(rows.get(row));
            if (value === undefined) written.delete(column);
            else written.set(column, value);
            if (written.size === 0) rows.delete(row);
            else rows.set(row, written);
        }
        return new EnteredInput(this.#input, this.#host, rows);
    }

    /** Whether the user wrote `column` in the row at `row`. */
    has(row: number, column: string): boolean {
        return this.#rows.get(row)?.has(column) === true;
    }

    /** How many rows the user filled anything in. */
    get rowCount(): number {
        return this.#rows.size;
    }

    /** The rows the user filled anything in, by their positions, in the data's order. */
    get positions(): readonly number[] {
        return [...this.#rows.keys()].toSorted((a, b) => a - b);
    }

    /** What the user filled in, by the rows' keys and in the data's order; undefined where nothing is. */
    get change(): BoardEnteredChange | undefined {
        if (this.#rows.size === 0) return undefined;
        const { key, entered, shape } = this.#input;
        const keys = key.map(name => this.#host.column(name));
        const rows = this.positions.map((at): BoardEnteredRow => {
            const values = defined(this.#rows.get(at), `row ${at}`);
            return {
                key: keys.map(column => valueAt(column, at)),
                values: new Map(entered.flatMap(({ name }) => { const value = values.get(name); return value === undefined ? [] : [[name, value] as const]; })),
            };
        });
        const named = new Set([...key, ...rows.flatMap(row => [...row.values.keys()])]);
        return new BoardEnteredChange(key, new Map(shape.columns.flatMap(({ name, kind }) => (named.has(name) ? [[name, kind] as const] : []))), rows);
    }

    #valuesOf({ name, startsAs }: EnteredColumn): BoardValue[] {
        const from = startsAs === undefined ? undefined : this.#host.column(startsAs);
        const values = Array.from({ length: this.#host.rowCount }, (_, row) => (from === undefined ? null : valueAt(from, row)));
        for (const [row, written] of this.#rows) {
            const value = written.get(name);
            if (value !== undefined) values[row] = value;
        }
        return values;
    }
}

// Each row's position by its key. What the user fills in is kept by it, so one that names two rows, or none, is refused.
function positionsByKey(input: BoardInput, host: Snapshot): ReadonlyMap<string, number> {
    const keys = input.key.map(name => host.column(name));
    const at = new Map<string, number>();
    const named = input.key.length === 1 ? `column '${elementAt(input.key, 0)}'` : `columns ${quoted(input.key)}`;
    for (let row = 0; row < host.rowCount; row++) {
        const key = keys.map(column => valueAt(column, row));
        if (key.includes(null)) {
            throw new BoardRefusedError(`inputs.${input.name}`, `Row ${grouped(row + 1)} of input '${input.name}' has a Blank in its key, ${named}, so what the user fills in would belong to no row.`);
        }
        const text = tupleKey(key);
        const other = at.get(text);
        if (other !== undefined) {
            throw new BoardRefusedError(`inputs.${input.name}`, `Rows ${grouped(other + 1)} and ${grouped(row + 1)} of input '${input.name}' have the same key, ${named}, `
                + 'so what the user fills in would belong to either: name the columns whose values together are one row\'s.');
        }
        at.set(text, row);
    }
    return at;
}
