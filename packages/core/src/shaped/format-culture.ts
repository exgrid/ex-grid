// The culture a FormatCode writes its text in (ADR-0342, ADR-0370 section 10). C# hands FormatCode.Format a
// CultureInfo; the Script Core is told a locale, a BCP 47 tag or `invariant`. A Held Culture's conventions
// (its separators, group sizes, signs, the texts of a number that is not finite, and the names a date code
// shows) come from the family's Culture Table (ADR-0510, `@ex-grid/data`), the same in every browser and the
// ones C#'s `HeldCultures.Of` gives FormatCode.Format. The invariant culture's come from this module's own
// table, as .NET's InvariantCulture holds them, since `Intl` has no culture of that name. A locale the table
// does not hold takes its separators from `Intl.NumberFormat`'s parts, as the core reads a typed operand's
// (`chrome/grid-culture.ts`), formats numbers and numeric dates, and refuses a code that names a month or a
// day, or AM and PM: `Intl` writes a name in a sentence's form, not as a list of names (ja-JP's month comes
// apart from its 月), so it is not read for them.

import { heldCulture } from '@ex-grid/data';
import type { HeldCultureConventions } from '@ex-grid/data';
import { gridCulture, invariantLocale } from '../chrome/grid-culture';
import { defined } from '../must';
import type { NumberCulture } from '../../../shared/src/custom-number-format';

/** The names a .NET custom date format writes, as its DateTimeFormatInfo holds them (Gregorian calendar). */
export interface DateNames {
    readonly am: string;
    readonly pm: string;
    readonly days: readonly string[];
    readonly abbreviatedDays: readonly string[];
    readonly months: readonly string[];
    readonly abbreviatedMonths: readonly string[];
    readonly genitiveMonths: readonly string[];
    readonly abbreviatedGenitiveMonths: readonly string[];
}

/** What a FormatCode reads of a locale. */
export interface FormatCulture {
    /** The locale as given. */
    readonly name: string;
    /** Its number conventions. */
    readonly number: NumberCulture;
    /** The texts of a double that is not finite: NaN, ∞ and −∞. */
    readonly nan: string;
    readonly positiveInfinity: string;
    readonly negativeInfinity: string;
    /** Its names, or `undefined` for a locale the Culture Table does not hold. */
    readonly names: DateNames | undefined;
    /** The calendar a date is written in; only `gregory` writes the year a Date holds. */
    readonly calendar: string;
}

const invariantNames: DateNames = Object.freeze({
    am: 'AM',
    pm: 'PM',
    days: Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']),
    abbreviatedDays: Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
    months: Object.freeze(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November',
        'December']),
    abbreviatedMonths: Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']),
    genitiveMonths: Object.freeze(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
        'November', 'December']),
    abbreviatedGenitiveMonths: Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']),
});

const invariant: FormatCulture = Object.freeze({
    name: invariantLocale,
    number: Object.freeze({
        decimal: '.', group: ',', groupSizes: Object.freeze([3]), negativeSign: '-', positiveSign: '+', percentSymbol: '%', perMilleSymbol: '‰',
    }),
    nan: 'NaN',
    positiveInfinity: 'Infinity',
    negativeInfinity: '-Infinity',
    names: invariantNames,
    calendar: 'gregory',
});

const made = new Map<string, FormatCulture>();

/** The culture of `locale`, a BCP 47 tag or `invariant`; a tag `Intl` does not take is refused with a
 * `RangeError` naming it, as a grid's locale is. */
export function formatCulture(locale: string): FormatCulture {
    if (locale.toLowerCase() === invariantLocale) return invariant;
    const known = made.get(locale);
    if (known !== undefined) return known;
    const held = heldCulture(locale);
    const culture = held === undefined ? machineCulture(locale) : heldFormatCulture(locale, held);
    made.set(locale, culture);
    return culture;
}

/** A Held Culture, read from the Culture Table by its name (ADR-0510). */
function heldFormatCulture(locale: string, held: HeldCultureConventions): FormatCulture {
    const { number, date } = held;
    return Object.freeze({
        name: locale,
        number: Object.freeze({
            decimal: number.decimal,
            group: number.group,
            groupSizes: number.groupSizes,
            negativeSign: number.negativeSign,
            positiveSign: number.positiveSign,
            percentSymbol: number.percentSymbol,
            perMilleSymbol: number.perMilleSymbol,
        }),
        nan: number.nan,
        positiveInfinity: number.positiveInfinity,
        negativeInfinity: number.negativeInfinity,
        names: Object.freeze({
            am: date.am,
            pm: date.pm,
            days: date.days,
            abbreviatedDays: date.abbreviatedDays,
            months: date.months,
            abbreviatedMonths: date.abbreviatedMonths,
            genitiveMonths: date.genitiveMonths,
            abbreviatedGenitiveMonths: date.abbreviatedGenitiveMonths,
        }),
        // The table describes the Gregorian calendar, and holds no culture whose own is another.
        calendar: 'gregory',
    });
}

/** A culture the Culture Table does not hold, read from the browser's `Intl`. */
function machineCulture(locale: string): FormatCulture {
    const separators = gridCulture(locale);
    const tag = defined(Intl.getCanonicalLocales(locale)[0], `${locale}'s canonical tag`);
    const numbers = new Intl.NumberFormat(tag, { useGrouping: 'always', maximumFractionDigits: 0, numberingSystem: 'latn' });
    // The sizes of the groups, read from the right of a long integer: the first, then the one that repeats.
    const integers = numbers.formatToParts(123456789012345678n).filter(part => part.type === 'integer').map(part => part.value.length);
    const fromRight = integers.toReversed();
    const [first, second] = fromRight;
    const groupSizes = first === undefined || fromRight.length === 1 ? [0]
        : second === undefined || second === first ? [first] : [first, second];
    const part = (format: Intl.NumberFormat, value: number, type: Intl.NumberFormatPartTypes): string =>
        defined(format.formatToParts(value).find(found => found.type === type), `${tag}'s ${type} in Intl's parts`).value;
    const percent = new Intl.NumberFormat(tag, { style: 'percent', numberingSystem: 'latn' });
    const infinity = part(numbers, Infinity, 'infinity');
    return Object.freeze({
        name: locale,
        number: Object.freeze({
            decimal: separators.decimal,
            group: separators.group,
            groupSizes: Object.freeze(groupSizes),
            negativeSign: separators.negativeSign,
            positiveSign: separators.positiveSign,
            percentSymbol: part(percent, 0.5, 'percentSign'),
            perMilleSymbol: '‰',
        }),
        nan: part(numbers, NaN, 'nan'),
        positiveInfinity: infinity,
        negativeInfinity: separators.negativeSign + infinity,
        names: undefined,
        calendar: new Intl.DateTimeFormat(tag).resolvedOptions().calendar,
    });
}
