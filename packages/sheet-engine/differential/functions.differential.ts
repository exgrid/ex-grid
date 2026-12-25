// The functions of ADR-0840, held to the C# engine: random calls of each over a small Sheet of numbers, texts,
// booleans, blanks and Error Values, each argument drawn from the kind it takes and now and then from another.

import { afterAll, expect, test } from 'vitest';
import { cultures, draw, exactish, literal, type Draw } from './draw';
import { startOracle } from './oracle';
import { differences, type SheetRequest } from './sheet';

const oracle = startOracle();
afterAll(() => { oracle.close(); });

const d = draw();
const rows = 12;

/** What an argument is drawn as. */
const kinds = {
    /** Numbers of column A, others now and then among them. */
    xs: (r: Draw) => `A1:A${String(2 + r.int(rows - 1))}`,
    /** The whole of column A, or of column B: two that pair. */
    x: () => `A1:A${String(rows)}`,
    y: () => `B1:B${String(rows)}`,
    /** Positive whole numbers, ascending: bins. */
    bins: (r: Draw) => `C1:C${String(1 + r.int(rows))}`,
    /** Numbers above 0. */
    positive: (r: Draw) => `D1:D${String(1 + r.int(rows))}`,
    /** Small whole numbers, many of them equal. */
    ties: (r: Draw) => `E1:E${String(1 + r.int(rows))}`,
    number: (r: Draw) => r.chance(0.5) ? literal(r) : r.chance(0.5) ? `A${String(1 + r.int(rows))}` : exactish(r),
    small: (r: Draw) => String(r.int(12) - 2),
    unit: (r: Draw) => r.pick(['0', '1', '0.1', '0.25', '1/3', '0.5', '0.9', '1.5', '-0.1', `${String(r.int(1000))}/1000`]),
} as const;
type Kind = keyof typeof kinds;

const calls: readonly (readonly [string, ...Kind[]])[] = [
    ...['AVERAGEA', 'MAXA', 'MINA', 'STDEVA', 'STDEVPA', 'VARA', 'VARPA', 'STDEV', 'STDEVP', 'VAR', 'VARP', 'SUMSQ', 'AVEDEV', 'DEVSQ',
        'SKEW', 'SKEW.P', 'KURT'].flatMap(name => [[name, 'xs'], [name, 'positive', 'number'], [name, 'ties']] as const),
    ['MODE', 'ties'], ['MODE.SNGL', 'xs'], ['MODE.MULT', 'ties'], ['GEOMEAN', 'positive'], ['HARMEAN', 'positive'], ['GEOMEAN', 'xs'],
    ['RANK', 'small', 'ties', 'small'], ['RANK.AVG', 'small', 'ties', 'small'], ['TRIMMEAN', 'positive', 'unit'],
    ...['PERCENTILE', 'PERCENTILE.EXC', 'PERCENTRANK', 'PERCENTRANK.EXC'].flatMap(name => [[name, 'positive', 'unit'], [name, 'ties', 'small']] as const),
    ['PERCENTRANK.INC', 'positive', 'number', 'small'], ['QUARTILE', 'positive', 'small'], ['QUARTILE.EXC', 'positive', 'small'],
    ...['SUMX2MY2', 'SUMX2PY2', 'SUMXMY2', 'CORREL', 'PEARSON', 'RSQ', 'COVAR', 'COVARIANCE.S', 'SLOPE', 'INTERCEPT', 'STEYX']
        .map(name => [name, 'x', 'y'] as const),
    ['FORECAST', 'number', 'x', 'y'], ['FREQUENCY', 'positive', 'bins'], ['STANDARDIZE', 'number', 'number', 'number'], ['PROB', 'ties', 'ties', 'small', 'small'],
];

function argument(r: Draw, kind: Kind): string {
    return r.chance(0.04) ? r.pick(['"x"', '"3"', 'TRUE', '', '1/0', 'Z9', 'A1:B3']) : kinds[kind](r);
}

function request(r: Draw): SheetRequest {
    const entries: [string, string][] = [];
    const stray = r.chance(0.4) ? 0.15 : 0;
    const cell = (address: string, text: () => string): void => {
        if (r.chance(stray)) {
            const other = r.pick(['', 'word', 'TRUE', 'FALSE', "'5", r.chance(0.1) ? '#N/A' : '']);
            if (other !== '') entries.push([address, other]);
        } else entries.push([address, `=${text()}`]);
    };
    for (let row = 1; row <= rows; row++) {
        const at = String(row);
        cell(`A${at}`, () => r.chance(0.3) ? exactish(r) : literal(r));
        cell(`B${at}`, () => r.chance(0.3) ? exactish(r) : literal(r));
        entries.push([`C${at}`, String(row * 3)]);
        cell(`D${at}`, () => `${String(1 + r.int(4000))}/${r.pick(['1', '7', '100', '64'])}`);
        cell(`E${at}`, () => String(r.int(6)));
    }
    const read: string[] = [];
    for (let i = 0; i < 40; i++) {
        const [name, ...takes] = r.pick(calls);
        const address = `H${String(1 + (i * 15))}`;
        entries.push([address, `=${name}(${takes.map(kind => argument(r, kind)).join(',')})`]);
        read.push(address, `H${String(2 + (i * 15))}`);
    }
    return { culture: r.pick(cultures), entries, read };
}

test(`the functions of ADR-0840 against the C# engine, seed ${String(d.seed)}`, async () => {
    expect.hasAssertions();
    const requests = Array.from({ length: 600 }, () => request(d));
    const found = differences(requests, await oracle.askAll(requests));
    expect({ differences: found.length, first: found.slice(0, 20) }).toEqual({ differences: 0, first: [] });
});
