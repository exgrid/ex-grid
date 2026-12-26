// A CSV's numbers and dates are read from their bytes where those are enough (ADR-0064's note of 2026-12-26), and
// from their text otherwise. These hold the first reading to the second: over texts made at random from a seed, what
// the bytes answer is what the text says. The files are read whole in csv-read-cases.test.ts, against ExGrid.Data.
import { describe, expect, it } from 'vitest';
import { readCsvSnapshot, type CsvColumn } from '../src/index';
import { WholeWords } from '../src/whole-words';
import { csvPlan, type PlannedColumn } from '../src/csv/schema';
import { ShortNumbers, normalizeDouble, numberReading, parseNumber, shortDouble } from '../src/csv/number-text';
import { elementAt } from '../src/must';

/** Whole numbers from 0 to below `n`, the same on every run. */
function seeded(seed: number): (n: number) => number {
    let state = seed;
    return n => {
        state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
        return Math.floor((state / 0x1_0000_0000) * n);
    };
}

function planned(column: Omit<CsvColumn, 'name'>): PlannedColumn {
    return elementAt(csvPlan({ columns: [{ name: 'V', ...column }] }).columns, 0);
}

const encoder = new TextEncoder();

function pad(value: number, width: number): string {
    return String(value).padStart(width, '0');
}

describe('a number read from its bytes', () => {
    const readings = [
        {}, { thousandsSeparator: ',' }, { culture: 'de-DE' }, { culture: 'fr-FR' }, { culture: 'en-IN' }, { decimalPoint: ',', thousandsSeparator: ' ' },
        { decimalPoint: '"' },
    ];
    for (const reading of readings) {
        it(`ADR-0064: is the number its text writes: ${JSON.stringify(reading)}`, () => {
            const numbers = numberReading(planned({ kind: 'decimal', ...reading }));
            const short = new ShortNumbers(numbers);
            const random = seeded(7);
            const parts = ['0', '0', '00', '000', '1', '7', '12', '123', '456', '999', numbers.point, numbers.thousands, '-', '+', ' ', 'e', '"', '\u00e9'];
            let read = 0;
            for (let i = 0; i < 10_000; i++) {
                const digits = String(random(10 ** (1 + random(9))));
                const text = random(3) === 0
                    ? Array.from({ length: 1 + random(8) }, () => elementAt(parts, random(parts.length))).join('')
                    : `${elementAt(['', '', '-', '+'], random(4))}${digits.replace(/\B(?=(\d{3})+$)/g, numbers.thousands)}${random(2) === 0 ? '' : `${numbers.point}${random(1000)}`}`;
                const bytes = encoder.encode(`x${text}x`);
                const mantissa = short.read(bytes, 1, bytes.length - 1);
                if (Number.isNaN(mantissa)) continue;
                read++;
                const value = text.replace(/^ +| +$/g, '');
                const digitsRead = mantissa === 0 ? '' : String(Math.abs(mantissa));
                const negative = Object.is(mantissa, -0) || mantissa < 0;
                expect(parseNumber(value, numbers), text).toEqual({ status: 'ok', negative, digits: digitsRead, scale: short.scale, hasPoint: short.hasPoint });
                expect(shortDouble(mantissa, short.scale), text).toBe(Number(normalizeDouble(value, numbers)));
            }
            // A culture whose separator is not one ASCII character, or groups otherwise, is left to the text more often.
            expect(read).toBeGreaterThan(1000);
        });
    }

    it('ADR-0064: past fifteen digits, or a power of ten no double holds, is left to its text', () => {
        const short = new ShortNumbers(numberReading(planned({ kind: 'double' })));
        const read = (text: string): number => short.read(encoder.encode(text), 0, text.length);
        expect(read('999999999999999')).toBe(999_999_999_999_999);
        expect(read('1234567890123456')).toBeNaN();
        expect(read(`0.${'0'.repeat(28)}1`)).toBeNaN();
        expect(read(`0.${'0'.repeat(22)}1`)).toBe(1);
        expect(shortDouble(1, short.scale)).toBeUndefined();
        expect(read('')).toBeNaN();
        expect(read('-')).toBeNaN();
        expect(read('.')).toBeNaN();
        expect(read('1e5')).toBeNaN();
    });
});

describe('a date read from its bytes', () => {
    const formats: readonly (readonly [format: string, culture?: string])[] = [
        ['yyyy-MM-dd'], ['yyyy-MM-ddTHH:mm:ss.FFFFFFF'], ['yyyyMMddHHmmssfff'], ['M/d/yyyy H:m:s'], ['dd/MM/yy'], ['dd.MM.yyyy', 'de-DE'],
        ['dd/MM/yyyy', 'de-DE'], ['yyyy-MM-dd', 'th-TH'], ['HH:mm:ss'], ['yyyyy MM'], ["yyyy'T'MM"], ['s.F m'],
    ];
    for (const [format, culture] of formats) {
        it(`ADR-0064: is the date its text writes, or none where it writes none: ${format}${culture === undefined ? '' : ` in ${culture}`}`, () => {
            const date = elementAt(planned({ kind: 'date', dateFormats: [format], ...(culture === undefined ? {} : { culture }) }).dateFormats, 0);
            expect(date.readsBytes).toBe(true);
            const random = seeded(11);
            const whole = new WholeWords(1);
            let read = 0;
            for (let i = 0; i < 5000; i++) {
                let text = format.replace(/y+|M+|d+|H+|m+|s+|f+|\.?F+|'[^']*'|\//g, part => {
                    switch (part.charAt(0)) {
                        case 'y': return pad(random(part.length === 2 ? 100 : 10_000), part.length);
                        case 'M': return pad(random(14), part.length);
                        case 'd': return pad(random(32), part.length);
                        case 'H': return pad(random(25), part.length);
                        case 'm':
                        case 's': return pad(random(61), part.length);
                        case 'f': return pad(random(10 ** part.length), part.length);
                        case '.':
                        case 'F': return elementAt(['', '.', '.5', '.1234567', '.000001', '.12345678'], random(6));
                        case '/': return elementAt(['/', '.', '/', '-'], random(4));
                        default: return part.slice(1, -1);
                    }
                });
                if (random(10) === 0) text = `${text.slice(0, random(text.length))}${elementAt(['0', 'x', '-', '\u0661', ''], random(5))}`;
                const bytes = encoder.encode(`1${text}1`);
                const ticks = date.read(text);
                expect(date.readBytes(bytes, 1, bytes.length - 1, whole, 0), text).toBe(ticks !== undefined);
                if (ticks === undefined) continue;
                read++;
                expect(whole.values[0], text).toBe(ticks);
            }
            expect(read).toBeGreaterThan(250);
        });
    }

    it('ADR-0064: under a name, a twelve-hour clock, an offset, a field written twice or a character that is not ASCII, is left to its text', () => {
        for (const format of ['dd MMM yyyy', 'yyyy-MM-dd hh:mm tt', 'yyyy-MM-ddzzz', 'yyyy-MM-ddK', 'yyyy-MM-ddTHHZ', 'yyyy MM yyyy', "yyyy'\u5e74'MM", "yyyy'\"'MM"]) {
            expect(elementAt(planned({ kind: 'date', dateFormats: [format] }).dateFormats, 0).readsBytes, format).toBe(false);
        }
    });

    it('ADR-0064: the first and the last tick a Date holds are set as they are', () => {
        const whole = new WholeWords(2);
        whole.setTicks(0, 0, 0);
        whole.setTicks(1, 315_537_897_599, 9_999_999);
        expect([...whole.values]).toEqual([0n, 3_155_378_975_999_999_999n]);
    });
});

describe('a column that keeps what it has read', () => {
    // More values that differ than a column keeps before it asks whether keeping them is worth it.
    const rows = 70_000;

    it('ADR-0064: gives each text it stops keeping its own code, the one it had, in Shift-JIS as in UTF-8', async () => {
        const texts = Array.from({ length: rows }, (_, i) => `text ${i}`);
        const file = encoder.encode(`A\n${[...texts, 'text 3', 'text 69999'].join('\n')}\n`);
        for (const encoding of ['utf-8', 'shift-jis'] as const) {
            const column = (await readCsvSnapshot({ encoding, columns: [{ name: 'A', kind: 'text' }] }, file)).column('A');
            if (column.kind !== 'text') throw new Error('A is declared a Text.');
            expect(column.dictionary).toEqual(texts);
            expect([column.codeAt(rows - 1), column.codeAt(rows), column.codeAt(rows + 1)]).toEqual([rows - 1, 3, rows - 1]);
        }
    });

    it('ADR-0064: reads each date it stops keeping from its text', async () => {
        const dates = Array.from({ length: rows }, (_, i) => `05 Mar 2026 ${pad(Math.floor(i / 3600), 2)}:${pad(Math.floor(i / 60) % 60, 2)}:${pad(i % 60, 2)}`);
        const file = encoder.encode(`A\n${dates.join('\n')}\n`);
        const { columns } = await readCsvSnapshot({ columns: [{ name: 'A', kind: 'date', dateFormats: ['dd MMM yyyy HH:mm:ss'] }] }, file);
        const column = elementAt(columns, 0);
        const first = column.valueAt(0);
        if (typeof first !== 'bigint') throw new Error('A is declared a Date.');
        expect([1, 65_536, rows - 1].map(row => column.valueAt(row))).toEqual([1n, 65_536n, BigInt(rows - 1)].map(seconds => first + seconds * 10_000_000n));
    });
});
