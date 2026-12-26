// No built-in Number Format paints a text whose width was never measured (ADR-0016's note of 2026-10-01, principle 1;
// tickets 82 and 83). tests/GlyphWidths/corpus.json holds every text they paint under 24 cultures, with the painted width
// of each in the records beside it, and the layer-1 tests its README names hold every text's estimate at or over that
// width. GlyphCorpusTests makes the corpus from the C# engine, which holds all 24 cultures; here the codes Format Cells
// writes (number-format-codes.ts) are held to it, under the cultures the Script Core's engine holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { Culture, NumberFormat, Value } from '@ex-grid/sheet-engine';
import {
    currencyCode, currencyNegativeStyles, dateTypes, numberCode, numberNegativeStyles, percentageCode, scientificCode, timeTypes,
} from '../src/number-format-codes';

const cultures = ['en-US', 'en-GB', 'de-DE', 'ja-JP', 'fr-FR'];

const amounts = [0, 0.5, 1, 9, 100, 999.99, 1234.5, -1234.5, 99999.99, 1234567.5, -1234567.5, 123456789012.5, -123456789012.5];
const fractions = [0.1234, -0.1234, 1, 12.3456, 0.5];
const powers = [123456, 0.000123, -987654321, 1e100];

/** A date's serial in the 1900 date system. */
function serial(month: number, day: number, hours = 0, minutes = 0, seconds = 0): number {
    return (Date.UTC(2026, month - 1, day, hours, minutes, seconds) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

// Every month, so every month name each culture has; and times either side of noon.
const dates = [
    ...Array.from({ length: 12 }, (_, at) => serial(at + 1, at === 1 ? 28 : 30)),
    serial(9, 30, 23, 59, 59), serial(12, 31), serial(1, 1, 12, 34, 56), serial(11, 11, 11, 11, 11), serial(5, 8, 8, 8, 8),
];

/**
 * Every text the built-in formats paint for the values above: Number and Currency in each negative style, at 0 and 2
 * places, Percentage, Scientific, General (whole, and fitted to every width from 1 to 12 characters, since ExSheet
 * paints the widest fitted text the grid's estimate holds, ticket 91), the culture's built-in currency, and the Date and
 * Time types.
 */
function painted(): Set<string> {
    const all = new Set<string>();
    for (const name of cultures) {
        const culture = Culture.of(name);
        const add = (code: string, numbers: readonly number[]): void => {
            const format = NumberFormat.parse(code);
            for (const value of numbers.map(number => Value.fromNumber(number))) {
                const shown = [format.format(value, culture)];
                if (code === 'General') for (let characters = 1; characters <= 12; characters++) shown.push(format.formatIn(value, culture, characters));
                for (const { text, cannotShow } of shown) if (!cannotShow && text !== '') all.add(text);
            }
        };
        for (const places of [0, 2]) {
            for (let negative = 0; negative < numberNegativeStyles; negative++) {
                add(numberCode(places, true, negative), amounts);
                add(numberCode(places, false, negative), amounts);
            }
            for (let negative = 0; negative < currencyNegativeStyles; negative++) add(currencyCode(places, negative, culture), amounts);
            add(percentageCode(places), fractions);
            add(scientificCode(places), powers);
        }
        add(NumberFormat.builtInCurrency(culture).code, amounts);
        add('General', [...amounts, ...fractions, ...powers]);
        // The two times ADR-0830 added paint digits, colons and the decimal separator, which the corpus holds: every
        // platform's record was measured without them, and stays the record of this corpus.
        for (const code of [...dateTypes, ...timeTypes]) if (code !== 'mm:ss.0' && code !== '[h]:mm:ss') add(code, dates);
    }
    return all;
}

it('ADR-0016: every text Format Cells\' formats paint is in the measured corpus', () => {
    const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/GlyphWidths/corpus.json');
    // The JSON as its file holds it: the texts, in ordinal order.
    const measured = new Set(JSON.parse(fs.readFileSync(file, 'utf8')) as readonly string[]);
    const now = painted();

    expect(now.size).toBeGreaterThan(900);
    expect([...now].filter(text => !measured.has(text)), 'painted, and never measured').toEqual([]);
});
