// A value typed as text, read as the grid's own filter panel reads an operand (ADR-0023, ADR-0370 section 10), for a Consumer
// that takes an Edit Intent's text (ADR-0007): one reading of a number or a date in one locale, whoever asks.

import type { ColumnType, DateType } from '../query/columns';
import { gridCulture } from './grid-culture';
import { operandText, readOperand, refusalText, type TemporalLike } from './operand-reading';

/** What a typed text reads as: a value, `undefined` where nothing was typed; or one sentence saying why it was not read. */
export type TypedValue = { readonly refusal: undefined; readonly value: unknown } | { readonly refusal: string; readonly value: undefined };

/** What reading a date takes beside the text. */
export interface ReadTypedValueOptions {
    /** The form of the column's dates; `dateTime` unless given. */
    readonly dateType?: DateType | undefined;
    /** The Temporal namespace a date is made with: the browser's, or a polyfill's. */
    readonly temporal?: TemporalLike | undefined;
}

/**
 * What `text` says as a value of a column of `type`, typed by a user of `locale`, a BCP 47 tag or `invariant`: read as the
 * filter panel reads an operand, so a number is grouped as the locale groups it, a date is written in ISO's form or in the
 * locale's order, and a text that reads two ways is refused, never guessed.
 */
export function readTypedValue(type: ColumnType, text: string, locale: string, options: ReadTypedValueOptions = {}): TypedValue {
    const culture = gridCulture(locale);
    const reading = readOperand(type, text, culture, options.dateType, options.temporal);
    const refusal = refusalText(reading, text, culture);
    return refusal === undefined ? { refusal, value: reading.value } : { refusal, value: undefined };
}

/** The text {@link readTypedValue} reads back as `value` in `locale`, for an editor to open on: a number ungrouped in the
 * locale's own signs, a date in ISO's form, and nothing for a Blank. */
export function typedValueText(value: unknown, locale: string): string {
    return operandText(value, gridCulture(locale));
}
