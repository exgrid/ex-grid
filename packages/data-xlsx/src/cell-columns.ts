// What a cell of a worksheet is in a column of a declared kind (ADR-1002), as ExGrid.Data.Xlsx's CellColumn reads it: each
// column turns a cell into a value of its kind, or says why it is not one. Nothing is turned from one kind into another.

import { decimalFromText, decimalText, ticksFromText, type SnapshotColumnInput, type SnapshotDecimal } from '@ex-grid/data';
import { days1904, showsDate } from '../../shared/src/date-formats';
import { decimalPartsOf } from '../../shared/src/decimal-parts';
import { parseDouble } from '../../shared/src/invariant';
import type { XlsxCell } from './model';
import { elementAt, unreachable } from './must';
import type { XlsxReader } from './reader';
import type { PlannedColumn } from './xlsx-schema';

/** The largest magnitude a Decimal holds. */
const decimalMax = 2n ** 96n - 1n;

/**
 * The Decimal a number is (ADR-0560): its fifteen significant digits, which are what Excel holds and shows, so
 * `0.28999999999999998`, as Excel writes the double nearest 0.29, is 0.29. One written as whole digits alone is that whole
 * number whatever their count: Excel itself writes no more than fifteen before it turns to an exponent, so more of them are
 * another writer's, and meant. `undefined` where it is beyond a Decimal, or so near zero that it would read as 0.
 */
function decimalOf(written: string, number: number): SnapshotDecimal | undefined {
    if (/^-?[0-9]+$/.test(written)) {
        const whole = BigInt(written);
        return whole > decimalMax || whole < -decimalMax ? undefined : { mantissa: whole, scale: 0 };
    }
    const parts = decimalPartsOf(number);
    if (parts === undefined) return undefined;
    const digits = BigInt(parts.negative ? -parts.digits : parts.digits);
    if (parts.power <= 0) return { mantissa: digits * 10n ** BigInt(-parts.power), scale: 0 };
    return decimalFromText(decimalText({ mantissa: digits, scale: parts.power }));
}

/** A number's text, invariant, as `decimalOf` reads it; `undefined` where no Decimal holds it. */
export function numberText(written: string, number: number): string | undefined {
    const value = decimalOf(written, number);
    return value === undefined ? undefined : decimalText(value);
}

/** A number as a refusal names it. */
function named(written: string, number: number): string {
    const text = numberText(written, number);
    return text === undefined ? written : text;
}

const shownLength = 60;

/** A text in single quotes, as a refusal shows it, a long one cut short. */
function quoted(text: string): string {
    return text.length <= shownLength ? `'${text}'` : `'${text.slice(0, shownLength - 1)}…'`;
}

function spelled(value: boolean): string {
    return value ? 'TRUE' : 'FALSE';
}

/** A text cell's text, empty for one that holds none; `undefined` for a cell that is not text. */
export function textOf(cell: XlsxCell): string | undefined {
    switch (cell.type) {
        case 'sharedString':
        case 'inlineString': return cell.text === null ? '' : cell.text;
        case 'formulaString': return cell.value === null ? '' : cell.value;
        case 'number':
        case 'boolean':
        case 'error':
        case 'date': return undefined;
        default: return unreachable(cell.type);
    }
}

/** What the cells of a worksheet are read by: the workbook's date system and which of its cell formats show a date. */
export class CellReading {
    /** Whether the workbook counts its dates from 1904. */
    readonly date1904: boolean;
    readonly #styles: XlsxReader['styles'];
    readonly #formats = new Map<number, { readonly date: boolean; readonly plain: boolean; readonly whole: boolean }>();

    constructor(workbook: XlsxReader) {
        this.date1904 = workbook.date1904;
        this.#styles = workbook.styles;
    }

    /** Whether the cell's number format shows its number as a date. */
    showsDate(cell: XlsxCell): boolean {
        return this.#format(cell.styleIndex).date;
    }

    /** Whether the cell's number format shows `number` as the number itself: `General` and `@`, and `0` of a whole one. */
    showsItself(cell: XlsxCell, number: number): boolean {
        const { plain, whole } = this.#format(cell.styleIndex);
        return plain && (!whole || Math.trunc(number) === number);
    }

    #format(style: number): { readonly date: boolean; readonly plain: boolean; readonly whole: boolean } {
        const known = this.#formats.get(style);
        if (known !== undefined) return known;
        const id = elementAt(this.#styles.cellFormats, style).numberFormatId;
        const code = this.#styles.numberFormats.get(id);
        // The built-in General (0), 0 (1) and @ (49), which a file may also write as a format of its own.
        const plain = code === undefined ? id === 0 || id === 1 || id === 49 : /^general$/i.test(code) || code === '@';
        const read = { date: showsDate(id, code), plain, whole: id === 1 };
        this.#formats.set(style, read);
        return read;
    }
}

/** One declared column being read. */
export interface CellColumn {
    /** Appends the cell's value; the reason it is not one of the column's kind, or `undefined`. */
    append(cell: XlsxCell): string | undefined;
    /** Appends a Blank, for a cell the row does not have. */
    appendBlank(): void;
    /** The column as the Snapshot is made from it. */
    input(): SnapshotColumnInput;
}

/** The column of a declared kind. */
export function cellColumn(column: PlannedColumn, reading: CellReading): CellColumn {
    switch (column.kind) {
        case 'text': return new TextCells(column, reading);
        case 'decimal': return new DecimalCells(column, reading);
        case 'double': return new DoubleCells(column, reading);
        case 'integer': return new IntegerCells(column, reading);
        case 'date': return new DateCells(column, reading);
        case 'boolean': return new BooleanCells(column, reading);
        default: return unreachable(column.kind);
    }
}

abstract class Cells<V> implements CellColumn {
    protected readonly values: (V | null)[] = [];
    protected readonly column: PlannedColumn;
    protected readonly reading: CellReading;

    constructor(column: PlannedColumn, reading: CellReading) {
        this.column = column;
        this.reading = reading;
    }

    append(cell: XlsxCell): string | undefined {
        const { blankText } = this.column;
        const text = textOf(cell);
        if (text !== undefined) {
            if (text !== '' && !blankText.has(text)) return this.appendText(text);
            this.appendBlank();
            return undefined;
        }
        const { value } = cell;
        if (value === null) {
            if (cell.formula !== null) return 'its Formula has no saved Value; open the workbook in Excel and save it';
            this.appendBlank();
            return undefined;
        }
        if (cell.type === 'number') {
            const number = parseDouble(value);
            if (number === undefined || !Number.isFinite(number)) return `${quoted(value)} is not a number`;
            return this.appendNumber(cell, value, number);
        }
        if (cell.type === 'boolean') {
            if (value === '1' || value === 'true') return this.appendBoolean(true);
            if (value === '0' || value === 'false') return this.appendBoolean(false);
            return `${quoted(value)} is not a boolean`;
        }
        if (cell.type === 'error') {
            if (!blankText.has(value)) return `${value} is an Error Value, which none of its blank texts names`;
            this.appendBlank();
            return undefined;
        }
        return this.appendIsoDate(value);
    }

    appendBlank(): void {
        this.values.push(null);
    }

    /** What every column a Snapshot is made from gives, whatever its kind. */
    protected get named(): { readonly name: string; readonly caption: string } {
        return { name: this.column.name, caption: this.column.caption };
    }

    abstract input(): SnapshotColumnInput;
    protected abstract appendText(text: string): string | undefined;
    protected abstract appendNumber(cell: XlsxCell, written: string, number: number): string | undefined;
    protected abstract appendBoolean(value: boolean): string | undefined;
    protected abstract appendIsoDate(written: string): string | undefined;
}

class TextCells extends Cells<string> {
    input(): SnapshotColumnInput {
        return { ...this.named, kind: 'text', values: this.values };
    }

    protected appendText(text: string): undefined {
        this.values.push(text);
    }

    protected appendNumber(cell: XlsxCell, written: string, number: number): string | undefined {
        if (this.reading.showsDate(cell)) return `${named(written, number)} is a date by its number format, not text`;
        const text = numberText(written, number);
        if (text === undefined) return `${written} is a number no text of fifteen digits holds`;
        if (!this.reading.showsItself(cell, number)) return `${text} is a number, and its number format does not show it as '${text}'`;
        this.values.push(text);
        return undefined;
    }

    protected appendBoolean(value: boolean): undefined {
        this.values.push(spelled(value));
    }

    protected appendIsoDate(written: string): string {
        return `${quoted(written)} is a date, not text`;
    }
}

/** What the three kinds of number share: a cell that is not a number is refused, a date among them. */
abstract class NumberCells<V> extends Cells<V> {
    protected appendText(text: string): string {
        return `${quoted(text)} is text, not a number`;
    }

    protected appendNumber(cell: XlsxCell, written: string, number: number): string | undefined {
        if (this.reading.showsDate(cell)) return `${named(written, number)} is a date by its number format, not a number`;
        return this.take(written, number);
    }

    protected appendBoolean(value: boolean): string {
        return `${spelled(value)} is not a number`;
    }

    protected appendIsoDate(written: string): string {
        return `${quoted(written)} is a date, not a number`;
    }

    protected abstract take(written: string, number: number): string | undefined;
}

class DecimalCells extends NumberCells<SnapshotDecimal> {
    input(): SnapshotColumnInput {
        return { ...this.named, kind: 'decimal', values: this.values };
    }

    protected take(written: string, number: number): string | undefined {
        const value = decimalOf(written, number);
        if (value === undefined) return `${written} is a number no Decimal holds`;
        this.values.push(value);
        return undefined;
    }
}

class DoubleCells extends NumberCells<number> {
    input(): SnapshotColumnInput {
        return { ...this.named, kind: 'double', values: this.values };
    }

    protected take(_: string, number: number): undefined {
        this.values.push(number);
    }
}

const int64Max = 2n ** 63n - 1n;
const int64Min = -(2n ** 63n);

class IntegerCells extends NumberCells<bigint> {
    input(): SnapshotColumnInput {
        return { ...this.named, kind: 'integer', values: this.values };
    }

    protected take(written: string, number: number): string | undefined {
        const value = decimalOf(written, number);
        if (value === undefined) return `${written} is a number no Integer holds`;
        if (value.scale !== 0) return `${named(written, number)} is not an integer`;
        if (value.mantissa < int64Min || value.mantissa > int64Max) return `${written} is a number no Integer holds`;
        this.values.push(value.mantissa);
        return undefined;
    }
}

const dayMilliseconds = 86_400_000;

// The days a serial of 1900's system counts from 1 January 0001 to the day before its serial 1; from serial 61 on it is one day
// more than the days there were, for the 29 February 1900 the system counts and no calendar has.
const daysBefore1900 = 693_594;

/** The serial of 1 January 10000, the first day a Date does not hold. */
const pastTheLastDay = 2_958_466;

// [0-9], never \d: ISO 8601 writes no other script's digits.
const isoDate = /^(?<day>[0-9]{4}-[0-9]{2}-[0-9]{2})(?:(?<time>T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,7})?)(?:Z|[+-][0-9]{2}(?::?[0-9]{2})?)?)?$/;

/** The ticks of the clock an ISO 8601 text shows; `undefined` for text that is no date, or a day there never was. A cell has no
 * time zone: an offset is the writer's own, and the clock beside it the one its reader saw. */
function isoTicks(written: string): bigint | undefined {
    const match = isoDate.exec(written);
    if (match?.groups === undefined) return undefined;
    const { day = '', time = '' } = match.groups;
    try {
        return ticksFromText(day + time);
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a day or a time there never was is refused by the column, which names the cell; anything else is rethrown
        if (error instanceof RangeError) return undefined;
        throw error;
    }
}

class DateCells extends Cells<bigint> {
    input(): SnapshotColumnInput {
        return { ...this.named, kind: 'date', values: this.values };
    }

    protected appendText(text: string): string {
        return `${quoted(text)} is text, not a date`;
    }

    protected appendNumber(cell: XlsxCell, written: string, number: number): string | undefined {
        const name = (): string => named(written, number);
        if (!this.reading.showsDate(cell)) return `${name()} is a number, and its number format does not show it as a date`;
        if (number < 0 || number >= pastTheLastDay) return `${name()} counts no day of Excel's calendar`;
        const day = Math.floor(number);
        // To the millisecond, as Excel shows a time at its finest: a serial's fifteen digits hold no more of it.
        let time = Math.round((number - day) * dayMilliseconds);
        let serial = day + (this.reading.date1904 ? days1904 : 0);
        if (time === dayMilliseconds) {
            serial++;
            time = 0;
        }
        if (serial === 0) return `${name()} is a time of day with no date`;
        if (serial === 60) return "60 is 29 February 1900 in Excel's calendar, a day there never was";
        if (serial >= pastTheLastDay) return `${name()} counts no day of Excel's calendar`;
        const days = daysBefore1900 + serial - (serial > 60 ? 1 : 0);
        // The milliseconds since 1 January 0001 are 3.2e14 at most, which a double holds exactly.
        this.values.push(BigInt(days * dayMilliseconds + time) * 10_000n);
        return undefined;
    }

    protected appendBoolean(value: boolean): string {
        return `${spelled(value)} is not a date`;
    }

    protected appendIsoDate(written: string): string | undefined {
        const ticks = isoTicks(written);
        if (ticks === undefined) return `${quoted(written)} is not a date written as ISO 8601 writes one`;
        this.values.push(ticks);
        return undefined;
    }
}

class BooleanCells extends Cells<boolean> {
    input(): SnapshotColumnInput {
        return { ...this.named, kind: 'boolean', values: this.values };
    }

    protected appendText(text: string): string {
        return `${quoted(text)} is text, not a boolean`;
    }

    protected appendNumber(cell: XlsxCell, written: string, number: number): string {
        return `${named(written, number)} is ${this.reading.showsDate(cell) ? 'a date by its number format' : 'a number'}, not a boolean`;
    }

    protected appendBoolean(value: boolean): undefined {
        this.values.push(value);
    }

    protected appendIsoDate(written: string): string {
        return `${quoted(written)} is a date, not a boolean`;
    }
}
