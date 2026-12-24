// What a user types, or pastes, into an Entered Column of a Board's grid (ADR-0806), read by the column's kind under the
// Board's locale, and the text its editor opens on.

import { readTypedValue, typedValueText, type GridColumn, type TemporalLike } from '@ex-grid/core';
import {
    decimalCanonical, ticksOfTemporal, type BoardInput, type Snapshot, type SnapshotDecimal, type SnapshotKind,
} from '@ex-grid/data';
import { choiceOf } from './board-diff';
import type { GridViewSpecReading } from './grid-view-spec';
import type { BoardValue } from './link-condition';
import { hasTime, type ShapedRow } from './shaped-grid';
import { decimalOfNumber } from './tagged-filter';
import { and } from './words';

/** What a typed text says: the value to write, `undefined` for an empty one, or why it says none. */
export type TypedReading = { readonly refusal: undefined; readonly value: Exclude<BoardValue, null> | undefined } | { readonly refusal: string; readonly value?: undefined };

/** What an Entered Column a grid shows takes. */
export interface EnteredCell {
    /** The column. */
    readonly column: string;
    /** Its kind. */
    readonly kind: SnapshotKind;
    /** The only texts it takes, where it is held to some. */
    readonly choices: readonly string[] | undefined;
    /** Whether its dates have a time: where those it starts as have. A time the grid does not show is refused, never kept unseen. */
    readonly withTime: boolean;
    /** Whether an AI answers it row by row (ADR-0893). */
    readonly asked: boolean;
}

/** The Entered Columns `spec` shows of `input`, by name. */
export function enteredCells(input: BoardInput, spec: GridViewSpecReading, snapshot: Snapshot): ReadonlyMap<string, EnteredCell> {
    return new Map(input.entered.filter(({ name }) => spec.columns.some(({ column }) => column === name)).map(({ name, kind, choices, startsAs, ask }) => {
        const from = startsAs === undefined ? undefined : snapshot.column(startsAs);
        return [name, Object.freeze({ column: name, kind, choices, withTime: from?.kind === 'date' && hasTime(from, snapshot.rowCount), asked: ask !== undefined })];
    }));
}

const pencil = ' \u270E';

/** A header without the pencil {@link fillable} gives it, as an answer to the AI names the column. */
export function plainHeader(header: string): string {
    return header.endsWith(pencil) ? header.slice(0, -pencil.length) : header;
}

/** `column` as one the user fills in: Editable in the rows of the data, and with a pencil in its header, for a Blank cell shows
 * nothing that says it can be written in. */
export function fillable(column: GridColumn<ShapedRow>): GridColumn<ShapedRow> {
    const { name, header = name } = column;
    return Object.freeze({ ...column, header: `${header}${pencil}`, editable: isDetail });
}

function isDetail(row: ShapedRow): boolean {
    return row.kind === 'detail';
}

/** What the editor opens on for `value`, a cell's: what {@link readEntered} reads back in `locale`. */
export function entryText(value: unknown, locale: string): string {
    return typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : typedValueText(value, locale);
}

/** Why `text` is refused: it is none of the choices. */
export function notAChoice(column: string, text: string, choices: readonly string[]): string {
    return `'${text}' is not a choice of '${column}': write ${choices.length === 1 ? '' : 'one of '}${and(choices)}.`;
}

/** What `text` says as a value of `cell`, typed in `locale`; a date is made with `temporal`. */
export function readEntered({ column, kind, choices, withTime }: EnteredCell, text: string, locale: string, temporal: TemporalLike | undefined): TypedReading {
    if (text.trim() === '') return { refusal: undefined, value: undefined };
    switch (kind) {
        case 'text': {
            const chosen = choices === undefined ? text : choiceOf(choices, text.trim());
            return chosen === undefined ? { refusal: notAChoice(column, text.trim(), choices === undefined ? [] : choices) } : { refusal: undefined, value: chosen };
        }
        case 'boolean': {
            const flag = ['true', 'yes', '1'].includes(text.trim().toLowerCase()) ? true : ['false', 'no', '0'].includes(text.trim().toLowerCase()) ? false : undefined;
            return flag === undefined ? { refusal: `'${text}' is neither TRUE nor FALSE.` } : { refusal: undefined, value: flag };
        }
        case 'date': {
            const read = readTypedValue('date', text.trim(), locale, { dateType: withTime ? 'dateTime' : 'dateOnly', temporal });
            if (read.refusal !== undefined) return read;
            const ticks = typeof read.value === 'object' && read.value !== null ? ticksOfTemporal(read.value) : undefined;
            if (ticks === undefined) throw new Error('Internal: a date was read as no date.');
            return { refusal: undefined, value: ticks };
        }
        case 'decimal':
        case 'double':
        case 'integer': return numberOf(kind, text.trim(), locale);
        default: throw new Error(`Internal: ${String(kind satisfies never)} is not a kind.`);
    }
}

// A number as the locale writes it, a percent a hundredth of it; never the nearest a column could hold of one it cannot.
function numberOf(kind: 'decimal' | 'double' | 'integer', text: string, locale: string): TypedReading {
    const percent = /\s*%$/u.exec(text);
    const read = readTypedValue('number', percent === null ? text : text.slice(0, percent.index), locale);
    if (read.refusal !== undefined) return percent === null ? read : { refusal: `'${text}' is not a percentage as this locale writes one.` };
    const { value } = read;
    if (typeof value === 'bigint') return { refusal: `'${text}' has more digits than a grid shows, 15.` };
    if (typeof value !== 'number') throw new Error('Internal: a number was read as none.');
    const held = decimalOfNumber(value);
    if (held === undefined || (held.mantissa < 0n ? -held.mantissa : held.mantissa) >= 10n ** 15n) return { refusal: `'${text}' has more digits than a grid shows, 15.` };
    const exact: SnapshotDecimal = percent === null ? held : decimalCanonical({ mantissa: held.mantissa, scale: held.scale + 2 });
    if (kind === 'decimal') return exact.scale > 28 ? { refusal: `'${text}' has more places than a decimal holds.` } : { refusal: undefined, value: exact };
    if (kind === 'double') return { refusal: undefined, value: percent === null ? value : value / 100 };
    return exact.scale === 0 ? { refusal: undefined, value: exact.mantissa } : { refusal: `'${text}' is not a whole number.` };
}
