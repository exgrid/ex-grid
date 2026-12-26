// What confirming an output hands on (ADR-0340, Q6): C#'s BoardOutput.

import { BoardInput, BoardRefusedError, decimalText, ticksText, type Snapshot, type SnapshotKind } from '@ex-grid/data';
import { LinkCondition, narrowedPositions, narrowedSnapshot, tupleKey, valueAt, type BoardValue } from './link-condition';
import { defined, elementAt } from './must';

/**
 * What confirming an output hands on (ADR-0340, Q6): the values its grid's selection held in its columns, on its
 * input, with the version of the input's data they were taken against. A workflow takes the rows they name from
 * the data it holds ({@link BoardOutput.take}), or writes them as JSON ({@link BoardOutput.toJson}).
 */
export class BoardOutput {
    readonly #takenFrom: Snapshot;
    readonly #kinds: readonly SnapshotKind[];

    /** The output's name, as the Board declares it. */
    readonly name: string;
    /** The input its values were taken from. */
    readonly input: string;
    /** The version of the input's data the values were taken against. */
    readonly sourceVersion: bigint;
    /** The values chosen, as a link's condition on the output's columns. */
    readonly condition: LinkCondition;

    /** The columns of the condition the user filled in (ADR-0806), after those of the input's key; empty for an output of the rows
     * selected. */
    readonly entered: readonly string[];

    /** For each of the condition's tuples, those of its columns whose value an AI wrote and no person has written over (ADR-0893);
     * empty where the input has no AI Column. */
    readonly fromAi: readonly (readonly string[])[];

    /** @internal The kinds of `entered`, in its order, which the data of the input does not say. */
    get enteredKinds(): readonly SnapshotKind[] {
        return this.#kinds.slice(this.#kinds.length - this.entered.length);
    }

    /** @internal Made by a bound Board when the user confirms. */
    constructor(name: string, input: string, takenFrom: Snapshot, condition: LinkCondition, kinds: readonly SnapshotKind[], entered: readonly string[] = [],
        fromAi: readonly (readonly string[])[] = []) {
        this.name = name;
        this.input = input;
        this.#takenFrom = takenFrom;
        this.#kinds = Object.freeze([...kinds]);
        this.sourceVersion = takenFrom.version;
        this.condition = condition;
        this.entered = Object.freeze([...entered]);
        this.fromAi = Object.freeze(fromAi.map(columns => Object.freeze([...columns])));
        Object.freeze(this);
    }

    /**
     * The rows of `data` the values chosen name, in its order; for an output of what the user filled in, the rows its keys
     * name, with the columns filled in after them (ADR-0806). Refused, with a {@link @ex-grid/data#BoardRefusedError} at
     * `outputs.<name>`: data of another version than the one the values were taken against, or, at version 0,
     * which names none, any data but that same Snapshot; and data missing a column handed on, or holding it as
     * another kind, or already holding a column the user filled in.
     */
    take(data: Snapshot): Snapshot {
        const path = `outputs.${this.name}`;
        if (data !== this.#takenFrom) {
            if (data.version !== this.sourceVersion) {
                throw new BoardRefusedError(path, `Output '${this.name}' was taken against version ${this.sourceVersion} of input '${this.input}', and the data is `
                    + `version ${data.version}; the values the user chose may no longer be these.`);
            }
            if (this.sourceVersion === 0n) {
                throw new BoardRefusedError(path, `Output '${this.name}' was taken against input '${this.input}' at version 0, which names no version, so only that `
                    + 'same data can be taken; a source that moves on gives its data a version.');
            }
        }
        const keyed = this.condition.on.length - this.entered.length;
        this.condition.on.slice(0, keyed).forEach((name, i) => {
            const held = data.columns.find(column => column.name === name);
            if (held === undefined) {
                throw new BoardRefusedError(path, `Output '${this.name}' hands on column '${name}', which the data of input '${this.input}' does not have.`);
            }
            const kind = this.#kinds[i];
            if (held.kind !== kind) {
                throw new BoardRefusedError(path, `Output '${this.name}', column '${name}': chosen as a ${String(kind)}, and the data holds a ${held.kind}.`);
            }
        });
        if (this.entered.length === 0) return narrowedSnapshot(data, narrowedPositions(data, [this.condition]));
        const taken = this.entered.find(name => data.columns.some(column => column.name === name));
        if (taken !== undefined) throw new BoardRefusedError(path, `Output '${this.name}' hands on column '${taken}' as the user filled it in, which the data of input '${this.input}' already has.`);
        const key = this.condition.on.slice(0, keyed);
        const written = new Map(this.condition.values.map(tuple => [tupleKey(tuple.slice(0, keyed)), tuple]));
        const rows = narrowedSnapshot(data, narrowedPositions(data, [new LinkCondition(key, this.condition.values.map(tuple => tuple.slice(0, keyed)))]));
        const keys = key.map(name => rows.column(name));
        const tuples = Array.from({ length: rows.rowCount }, (_, row) => defined(written.get(tupleKey(keys.map(column => valueAt(column, row)))), `the row at ${row}`));
        const filled = new BoardInput(this.input, rows.columns, [], key, this.entered.map((name, i) => ({ name, kind: elementAt(this.#kinds, keyed + i) })));
        return filled.withEntered(rows, new Map(this.entered.map((name, i) => [name, tuples.map(tuple => elementAt(tuple, keyed + i))])));
    }

    /**
     * The output as JSON: `{"output": "chosen", "input": "trades", "version": 3, "on": ["desk"], "values": [["Rates"]]}`.
     * A Decimal is written as its number, a double that is no number as .NET writes it (`"NaN"`, `"Infinity"`), and
     * a Date as `yyyy-MM-dd`, or with its time where it has one. An output of what the user filled in names those of `on` that are
     * in `"entered"`, after it, and with an AI Column those of each of `values` an AI wrote in `"fromAi"`, last (ADR-0893).
     */
    toJson(): string {
        const values = this.condition.values.map(tuple => `[${tuple.map((value, i) => valueJson(value, this.#kinds[i], JSON.stringify, JSON.stringify)).join(',')}]`);
        return `{"output":${JSON.stringify(this.name)},"input":${JSON.stringify(this.input)},"version":${this.sourceVersion},`
            + `"on":${names(this.condition.on)},${this.entered.length === 0 ? '' : `"entered":${names(this.entered)},`}"values":[${values.join(',')}]${this.fromAi.length === 0 ? '' : `,"fromAi":[${this.fromAi.map(names).join(',')}]`}}`;
    }
}

function names(columns: readonly string[]): string {
    return `[${columns.map(name => JSON.stringify(name)).join(',')}]`;
}

/** @internal A value of a column of `kind` as an output's JSON writes it ({@link BoardOutput.toJson}): a text and a finite
 * double as `text` and `double` write them, a date as its text, and every other as JSON has it. */
export function valueJson(value: BoardValue, kind: SnapshotKind | undefined, text: (value: string) => string, double: (value: number) => string): string {
    if (value === null) return 'null';
    switch (typeof value) {
        case 'string': return text(value);
        case 'boolean': return value ? 'true' : 'false';
        case 'number': {
            if (Number.isFinite(value)) return double(value);
            // JSON has no NaN or infinity: written as .NET writes them, never as a number.
            return Number.isNaN(value) ? '"NaN"' : value > 0 ? '"Infinity"' : '"-Infinity"';
        }
        case 'bigint': {
            if (kind !== 'date') return value.toString();
            const date = ticksText(value);
            return text(date.endsWith('T00:00:00') ? date.slice(0, -'T00:00:00'.length) : date);
        }
        case 'object': return decimalText(value);
        case 'function':
        case 'symbol':
        case 'undefined': throw new TypeError(`A ${typeof value} is no value a Snapshot holds.`);
        default: throw new Error(`Internal: typeof gave a type the Board does not know (${typeof value}).`);
    }
}
