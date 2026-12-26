// What the user filled in on a bound Board (ADR-0806): the rows of an input known by its key, the values written beside
// them, and the Snapshot the views read, which holds both. C#'s EnteredInput, but for the entering, which is the browser's.

import { BoardRefusedError, type BoardInput, type EnteredColumn, type Snapshot } from '@ex-grid/data';
import { BoardEnteredChange, type BoardAnswer, type BoardEnteredRow } from './board-diff';
import { tupleKey, valueAt, type BoardValue } from './link-condition';
import { defined, elementAt } from './must';
import { rowDigests } from './row-digest';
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

/** What an AI answered of a column, by the row's position: a Blank where the row does not tell (ADR-0893). */
type Answers = ReadonlyMap<number, BoardValue>;

/** An input the user fills in, bound to its data, with what was filled in: a new one for each change. */
export class EnteredInput {
    readonly #input: BoardInput;
    readonly #host: Snapshot;
    // What is written in each row, by its position there; a row with nothing written is not held.
    readonly #rows: ReadonlyMap<number, Values>;
    // What an AI answered, by its column; what the user wrote stands over it.
    readonly #answered: ReadonlyMap<string, Answers>;
    // The digest of each AI Column's question over a row of the data, which neither changes under this.
    readonly #digests: ReadonlyMap<string, (row: number) => string>;

    /** The host's Snapshot with the Entered Columns after its own. */
    readonly snapshot: Snapshot;

    private constructor(input: BoardInput, host: Snapshot, rows: ReadonlyMap<number, Values>, answered: ReadonlyMap<string, Answers>, digests: ReadonlyMap<string, (row: number) => string>) {
        this.#input = input;
        this.#host = host;
        this.#rows = rows;
        this.#answered = answered;
        this.#digests = digests;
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
        const digests = new Map(input.entered.filter(({ ask }) => ask !== undefined).map(column => [column.name, digestsOnce(rowDigests(column, host))]));
        const answered = new Map([...digests].map(([column, digest]) => {
            const answers = new Map<number, BoardValue>();
            let moved = 0;
            for (const { key, value, of } of answersOf(change, column)) {
                const row = at.get(tupleKey(key));
                if (row !== undefined && digest(row) === of) answers.set(row, value);
                else moved++;
            }
            if (moved > 0) {
                dropped.push(`inputs.${input.name}: ${count(moved, 'answer')} of an AI in column '${column}' ${moved === 1 ? 'was' : 'were'} to another question, or of a row that has changed or gone.`);
            }
            return [column, answers];
        }));
        return new EnteredInput(input, host, rows, answered, digests);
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
        return new EnteredInput(this.#input, this.#host, rows, this.#answered, this.#digests);
    }

    /** This with what an AI answered of `column` written, by the row's position. */
    withAnswers(column: string, answers: Iterable<readonly [row: number, value: BoardValue]>): EnteredInput {
        const held = defined(this.#answered.get(column), `AI Column '${column}'`);
        return new EnteredInput(this.#input, this.#host, this.#rows, new Map([...this.#answered, [column, new Map([...held, ...answers])]]), this.#digests);
    }

    /** What an AI answered of `column` in the row at `row`, whether the user has written over it or not; undefined where it has not. */
    answer(row: number, column: string): BoardValue | undefined {
        return this.#answered.get(column)?.get(row);
    }

    /** How many rows an AI has answered of `column`, one that does not tell included. */
    answeredCount(column: string): number {
        return defined(this.#answered.get(column), `AI Column '${column}'`).size;
    }

    /** The rows of `column` an AI has still to answer: those with no answer that the user has not filled in either, and that have something to
     * be read by. */
    unanswered({ name, reads }: EnteredColumn): readonly number[] {
        const answers = defined(this.#answered.get(name), `AI Column '${name}'`);
        const read = reads.map(column => this.#host.column(column));
        return Array.from({ length: this.#host.rowCount }, (_, row) => row).filter(row => !answers.has(row) && !this.has(row, name) && read.some(column => valueAt(column, row) !== null));
    }

    /** The rows that hold anything the user or an AI wrote, by their positions, in the data's order. */
    get filled(): readonly number[] {
        const rows = new Set(this.#rows.keys());
        for (const answers of this.#answered.values()) for (const [row, value] of answers) if (value !== null) rows.add(row);
        return [...rows].toSorted((a, b) => a - b);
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
        if (this.#rows.size === 0 && [...this.#answered.values()].every(answers => answers.size === 0)) return undefined;
        const { key, entered, shape } = this.#input;
        const keys = key.map(name => this.#host.column(name));
        const rows = this.positions.map((at): BoardEnteredRow => {
            const values = defined(this.#rows.get(at), `row ${at}`);
            return {
                key: keys.map(column => valueAt(column, at)),
                values: new Map(entered.flatMap(({ name }) => { const value = values.get(name); return value === undefined ? [] : [[name, value] as const]; })),
            };
        });
        const answered = new Map([...this.#answered].filter(([, answers]) => answers.size > 0).map(([column, answers]) => {
            const digest = defined(this.#digests.get(column), `AI Column '${column}'`);
            return [column, [...answers].toSorted(([a], [b]) => a - b).map(([at, value]): BoardAnswer => ({ key: keys.map(held => valueAt(held, at)), value, of: digest(at) }))];
        }));
        const named = new Set([...key, ...rows.flatMap(row => [...row.values.keys()]), ...answered.keys()]);
        return new BoardEnteredChange(key, new Map(shape.columns.flatMap(({ name, kind }) => (named.has(name) ? [[name, kind] as const] : []))), rows, answered);
    }

    #valuesOf({ name, startsAs }: EnteredColumn): BoardValue[] {
        const from = startsAs === undefined ? undefined : this.#host.column(startsAs);
        const values = Array.from({ length: this.#host.rowCount }, (_, row) => (from === undefined ? null : valueAt(from, row)));
        const answers = this.#answered.get(name);
        if (answers !== undefined) for (const [row, value] of answers) values[row] = value;
        for (const [row, written] of this.#rows) {
            const value = written.get(name);
            if (value !== undefined) values[row] = value;
        }
        return values;
    }
}

function answersOf(change: BoardEnteredChange | undefined, column: string): readonly BoardAnswer[] {
    const answers = change?.answered.get(column);
    return answers === undefined ? [] : answers;
}

// Each digest worked out once: the Diff names them all again after every batch of answers.
function digestsOnce(digest: (row: number) => string): (row: number) => string {
    const held = new Map<number, string>();
    return row => {
        const known = held.get(row);
        if (known !== undefined) return known;
        const text = digest(row);
        held.set(row, text);
        return text;
    };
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
