// What a text file's field is in a cell (ADR-1003), as ExSheet.Engine's ConstantReading says it. A user who types `00123`
// sees 123 appear and can type it again as text; a file of ten thousand of them has nobody watching. So a field is read as
// typing reads it only where nothing written is lost, and stays text otherwise, with the reason.
import { isWrittenNumber, parseConstantWithFormat } from './constant-parser';
import type { Culture } from './culture';
import { serialFromDate } from './date-serial';
import { NumberFormat } from './number-format';
import { Value } from './value';

/**
 * Why a field that typing would have read as a value, or that looks like one, stays text:
 *
 * - `leadingZeros`: a number written with a zero before its other digits (`00123`), as a code or an account is.
 * - `tooManyDigits`: more than the fifteen digits a number holds before its decimal separator (a card's), or a time of
 *   day finer than a microsecond.
 * - `exponent`: digits around an `E` with no sign and no decimal separator (`12E5`), as a part's number is written.
 * - `plusSign`: a number after a `+`, as a telephone's is.
 * - `date`: a date that does not say its year in four digits, or its day, and a time whose minutes are one digit
 *   (`3-4`, `9/30/26`, `Sep 2026`, `3:1`).
 * - `offset`: a date and time with an offset from UTC (`2026-09-30T12:00:00Z`), which no cell holds.
 * - `anotherCulture`: a number with separators the culture does not read one with (`1.234,56` under en-US).
 * - `formula`: a text that begins with `=`. A file's field is never a Formula.
 */
export type KeptAsText = 'leadingZeros' | 'tooManyDigits' | 'exponent' | 'plusSign' | 'date' | 'offset' | 'anotherCulture' | 'formula';

/** A text file's field as a cell holds it (ADR-1003). */
export interface ConstantReading {
    /** The Value: a number, a boolean, an Error Value, or the field's own text. */
    readonly value: Value;
    /** The Number Format that shows the Value as it was written, a date's or a percentage's; `undefined` for General. */
    readonly numberFormat: NumberFormat | undefined;
    /** Why a field that typing would have read as a value stays text; `undefined` for a value, and for any other text. */
    readonly keptAsText: KeptAsText | undefined;
}

// A year, a month and a day, and a time to the second or finer after a `T` or a space, with an offset or none.
const isoPattern = /^([0-9]{4})-([0-9]{2})-([0-9]{2})(?:[T ]([0-9]{2}):([0-9]{2})(?::([0-9]{2})(?:[.,]([0-9]+))?)?(Z|z|[+-][0-9]{2}(?::?[0-9]{2})?)?)?$/;
// Digits in groups of three, a separator between them, and perhaps a decimal separator; or digits around one separator.
const otherNumberPattern = /^[+-]?(?:[0-9]{1,3}([.,'\u2019\u00A0\u202F])[0-9]{3}(?:\1[0-9]{3})*(?:[.,][0-9]+)?|[0-9]{1,3}(?: [0-9]{3})+[.,][0-9]+|[0-9]+[.,][0-9]+)$/;
const timePattern = /^[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?: *[AaPp][Mm]?)?$/;

const isoDateTime = NumberFormat.parse('yyyy-mm-dd hh:mm:ss');
const isoDateTimeFraction = NumberFormat.parse('yyyy-mm-dd hh:mm:ss.000');

/**
 * Reads the field `text` of a file under `culture`, the culture its numbers and dates are written in (ADR-1003): as typing
 * reads it (ADR-0048), where the Value holds all that is written, and as its own text where it does not. A date in ISO 8601's
 * form is read under every culture, to the microsecond. A leading apostrophe is the text's own, and nothing is a Formula.
 */
export function readConstant(text: string, culture: Culture): ConstantReading {
    const own = (keptAsText?: KeptAsText): ConstantReading => ({ value: Value.fromText(text), numberFormat: undefined, keptAsText });
    if (text.startsWith('=')) return own('formula');
    if (text.startsWith("'")) return own();
    const trimmed = text.replace(/^ +| +$/g, '');
    const iso = isoPattern.exec(trimmed);
    if (iso !== null) return readIso(iso, own);

    const typed = parseConstantWithFormat(text, culture);
    if (typed.value.kind === 'text') return own(otherNumberPattern.test(trimmed) ? 'anotherCulture' : undefined);
    if (typed.value.kind !== 'number') return { value: typed.value, numberFormat: undefined, keptAsText: undefined };
    if (!isWrittenNumber(trimmed, culture)) {
        if (saysAllOfItsDate(trimmed)) return { value: typed.value, numberFormat: typed.implied, keptAsText: undefined };
        return own(otherNumberPattern.test(trimmed) ? 'anotherCulture' : 'date');
    }

    const { mantissa, exponent } = partsOf(trimmed);
    const point = mantissa.indexOf(culture.data.numberDecimalSeparator);
    const integer = digitsOf(point < 0 ? mantissa : mantissa.slice(0, point));
    const fraction = point < 0 ? '' : digitsOf(mantissa.slice(point));
    if (trimmed.startsWith('+')) return own('plusSign');
    if (integer.length > 1 && integer.startsWith('0')) return own('leadingZeros');
    if (point < 0 && exponent !== undefined && !/^[+-]/.test(exponent)) return own('exponent');
    if (integer.length > 15) return own('tooManyDigits');
    let { value } = typed;
    if (integer.length + fraction.length > 15 && fraction !== '') {
        // Typing keeps fifteen digits; a program that wrote seventeen wrote this number and no other.
        const number = Number(`${integer === '' ? '0' : integer}.${fraction}E${exponent === undefined ? '0' : digitsAndSign(exponent)}`) / (trimmed.includes('%') ? 100 : 1);
        value = Value.fromNumber(value.number < 0 || Object.is(value.number, -0) ? -number : number);
    }
    return { value, numberFormat: typed.implied, keptAsText: undefined };
}

function readIso(iso: RegExpExecArray, own: (keptAsText?: KeptAsText) => ConstantReading): ConstantReading {
    const [, year, month, day, hour, minute, second, fraction, offset] = iso;
    const date = serialFromDate(Number(year), Number(month), Number(day));
    if (date === undefined) return own();
    if (hour === undefined) return { value: Value.fromNumber(date), numberFormat: NumberFormat.shortDate, keptAsText: undefined };
    const [h, m, s] = [Number(hour), Number(minute), second === undefined ? 0 : Number(second)];
    if (h > 23 || m > 59 || s > 59) return own();
    if (offset !== undefined) return own('offset');
    const parts = fraction === undefined ? '' : fraction.replace(/0+$/, '');
    if (parts.length > 6) return own('tooManyDigits');
    const micros = Number(parts.padEnd(6, '0'));
    const serial = date + ((h * 3600 + m * 60 + s) * 1_000_000 + micros) / 86_400_000_000;
    const numberFormat = micros > 0 ? isoDateTimeFraction : second === undefined ? NumberFormat.shortDateTime : isoDateTime;
    return { value: Value.fromNumber(serial), numberFormat, keptAsText: undefined };
}

/** Whether a typed date or time says its day, its month and its year in four digits, and its minutes in two. */
function saysAllOfItsDate(text: string): boolean {
    if (timePattern.test(text)) return true;
    const space = text.indexOf(' ');
    const timed = space > 0 && text.includes(':');
    if (timed && !timePattern.test(text.slice(space + 1).replace(/^ +/, ''))) return false;
    const parts = (timed ? text.slice(0, space) : text).split(/[-/. ]+/).filter(each => each !== '');
    return parts.length === 3 && parts.some(each => /^[0-9]{4}$/.test(each));
}

/** A number's text before its `E`, and after it; the percent sign and the parenthesis after stay with neither's digits. */
function partsOf(text: string): { readonly mantissa: string; readonly exponent: string | undefined } {
    const at = text.search(/[Ee]/);
    return at < 0 ? { mantissa: text, exponent: undefined } : { mantissa: text.slice(0, at), exponent: text.slice(at + 1) };
}

function digitsOf(text: string): string {
    return text.replace(/[^0-9]/g, '');
}

function digitsAndSign(text: string): string {
    return text.replace(/[^0-9+-]/g, '');
}
