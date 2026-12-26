// Layer 1: the drawing made of a row's numbers (ADR-0956) and the paint of a number on a scale of colours (ADR-0957), from
// tests/cases/cells, kinds "cellSparkline" and "cellColourScale".
import { describe, expect, it } from 'vitest';
import { cellColourScale } from '../src/cells/cell-colour-scale';
import { cellSparkline, type CellSparklineOptions } from '../src/cells/cell-sparkline';
import { defined } from '../src/must';
import { caseFiles } from './cases';

type Written = number | string;
const number = (value: Written): number => Number(value);
const rgb = (colour: string): number => Number.parseInt(colour.slice(1), 16);

interface SparklineCase {
    readonly values?: readonly (Written | null)[];
    readonly zeros?: number;
    readonly but?: Readonly<Record<string, number>>;
    readonly options: Readonly<Record<string, unknown>>;
    readonly is?: readonly { readonly d: string; readonly fill?: string; readonly stroke?: string; readonly strokeWidth?: number }[];
    readonly none?: true;
    readonly points?: number;
    readonly holds?: string;
    readonly refused?: 'outOfRange';
}

const valuesOf = ({ values, zeros, but }: SparklineCase): (number | null)[] => (values === undefined
    ? Array.from({ length: defined(zeros, 'how many zeros') }, (_, i) => defined(but, 'the numbers that are none')[i] ?? 0) // oxlint-disable-line ex-grid/no-stand-in-default -- tests/cases: every number a case does not name is a zero
    : values.map(value => (value === null ? null : number(value))));

// A colour is written "#RRGGBB" and a number that JSON cannot hold as its name; the rest are as the options hold them.
const optionsOf = (written: Readonly<Record<string, unknown>>): CellSparklineOptions => Object.fromEntries(Object.entries(written).map(([name, value]) => {
    if (typeof value === 'string' && value.startsWith('#')) return [name, rgb(value)];
    if (name === 'low' || name === 'high') return [name, Number(value)];
    return [name, name === 'marks' ? Object.fromEntries(Object.entries(value as Record<string, string>).map(([mark, colour]) => [mark, rgb(colour)])) : value];
})) as unknown as CellSparklineOptions;

for (const file of caseFiles<SparklineCase>('cells', 'cellSparkline')) {
    describe(`cells/${file.file}`, () => {
        for (const c of file.cases) {
            it(c.name, () => {
                const [values, options] = [valuesOf(c), optionsOf(c.options)];
                if (c.refused !== undefined) {
                    expect(() => cellSparkline(values, options)).toThrow(RangeError);
                    return;
                }
                const drawn = cellSparkline(values, options);
                if (c.none === true) {
                    expect(drawn).toBeUndefined();
                    return;
                }
                const { label, paths, widthPx } = defined(drawn, 'a drawing');
                expect([label, widthPx]).toEqual([options.label, options.widthPx]);
                if (c.is === undefined) {
                    expect(paths).toHaveLength(1);
                    expect(paths[0]?.d.match(/[ML]/gu)).toHaveLength(defined(c.points, 'how many points'));
                    expect(paths[0]?.d).toContain(defined(c.holds, 'a part of its path'));
                    return;
                }
                expect(paths).toEqual(c.is.map(({ d, fill, stroke, strokeWidth }) => (fill === undefined ? { d, stroke: rgb(defined(stroke, 'a line\'s colour')), strokeWidth } : { d, fill: rgb(fill) })));
            });
        }
    });
}

interface ColourCase {
    readonly points: readonly { readonly at: Written; readonly colour: string }[];
    readonly of?: readonly (readonly [number | null, string | null, string | null])[];
    readonly asked?: Written;
    readonly refused?: 'outOfRange';
}

for (const file of caseFiles<ColourCase>('cells', 'cellColourScale')) {
    describe(`cells/${file.file}`, () => {
        for (const c of file.cases) {
            it(c.name, () => {
                const make = (): ReturnType<typeof cellColourScale> => cellColourScale(c.points.map(({ at, colour }) => ({ at: number(at), colour: rgb(colour) })));
                const { asked } = c;
                if (c.refused !== undefined) {
                    expect(() => (asked === undefined ? make() : make()(number(asked)))).toThrow(RangeError);
                    return;
                }
                const scale = make();
                expect(defined(c.of, 'what it answers').map(([value]) => scale(value))).toEqual(defined(c.of, 'what it answers')
                    .map(([, fill, text]) => (fill === null || text === null ? {} : { fill: rgb(fill), fontColour: rgb(text) })));
            });
        }
    });
}
