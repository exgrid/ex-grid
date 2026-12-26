// What the Chart Spec reader does in TypeScript alone, where JavaScript's values differ from .NET's: a decimal,
// which a chart value has no type for, and a table that answers `undefined`. Everything the two readers share
// is in tests/cases/chart/spec*.json (ADR-0370, sections 2 and 3), run by cases.test.ts.
import { decimalFromText } from '@ex-grid/data';
import { describe, expect, it } from 'vitest';
import { chartDataOf, type ChartData } from '../src/chart-data';
import { ChartSpecRefusedError, checkChartSpec, readChartSpec } from '../src/spec';

const spec = JSON.stringify({
    version: 1, axis: { values: 'numbers' },
    series: [{ id: 'd', name: 'D', kind: 'level', data: 'd', x: 'x', y: 'y' }],
});

function read(y: unknown): ReturnType<typeof readChartSpec> {
    const table = chartDataOf([['x', [1]], ['y', [y]]]);
    return readChartSpec(spec, handle => (handle === 'd' ? table : undefined));
}

describe('a decimal read from a column', () => {
    it('ADR-0251: a whole decimal is held exactly, as a bigint', () => {
        expect(read(decimalFromText('79228162514264337593543950335')).definition.series[0]?.points[0]?.y).toBe(79228162514264337593543950335n);
    });

    it('ADR-0251: a decimal with places is the number that writes its digits', () => {
        expect(read(decimalFromText('-1234.5678')).definition.series[0]?.points[0]?.y).toBe(-1234.5678);
        expect(read({ mantissa: 150n, scale: 2 }).definition.series[0]?.points[0]?.y).toBe(1.5);
    });

    it('ADR-0251: a decimal no number writes digit for digit is refused, never rounded', () => {
        expect(() => read(decimalFromText('0.1234567890123456789'))).toThrow(ChartSpecRefusedError);
        expect(() => read(decimalFromText('0.1234567890123456789'))).toThrow('series[0].y: row 1 of "d" holds 0.1234567890123456789, which a chart value cannot hold digit for digit; a decimal is drawn with every digit it holds, or not at all.');
    });
});

describe('a split by decimals', () => {
    it('ADR-0811: one decimal written two ways is one value, which a case cannot write', () => {
        const table = chartDataOf([['x', [1, 1, 2]], ['y', [1, 2, 3]], ['strike', [decimalFromText('1.0'), decimalFromText('1.05'), decimalFromText('1.00')]]]);
        const split = JSON.stringify({
            version: 1, axis: { values: 'numbers' },
            series: [{ id: 'd', name: 'D', kind: 'level', data: 'd', x: 'x', y: 'y', split: 'strike' }],
        });
        expect(readChartSpec(split, () => table).definition.series.map(s => [s.name, s.points.length])).toEqual([['1', 2], ['1.05', 1]]);
    });
});

describe('a table', () => {
    it('ADR-0320: a table that answers undefined has broken its contract, where a missing value is null', () => {
        const table: ChartData = { columns: ['x', 'y'], rowCount: 1, value: (column: string) => (column === 'x' ? 1 : undefined) };
        expect(() => readChartSpec(spec, () => table)).toThrow(TypeError);
    });

    it('ADR-0320: a reference table refuses columns of different lengths and two columns of one name', () => {
        expect(() => chartDataOf([['a', [1]], ['b', [1, 2]]])).toThrow(TypeError);
        expect(() => chartDataOf([['a', [1]], ['a', [2]]])).toThrow(TypeError);
    });

    it('ADR-0320: a reference table refuses a column it does not have and a row past its last', () => {
        const table = chartDataOf([['a', [1]]]);
        expect(table.value('a', 0)).toBe(1);
        expect(() => table.value('b', 0)).toThrow(RangeError);
        expect(() => table.value('a', 1)).toThrow(RangeError);
    });
});

describe('the JSON', () => {
    it('ADR-0320: a member written twice is refused as text that is not JSON, which System.Text.Json reads as its last', () => {
        const twice = '{ "version": 1, "version": 1, "axis": { "values": "numbers" }, "series": [] }';
        expect(() => readChartSpec(twice, () => undefined)).toThrow(new ChartSpecRefusedError('', 'The Chart Spec is not JSON: The member \'version\' is written twice in one object.'));
    });
});

const surfaceSpec = (over: object) => JSON.stringify({ version: 1, surface: { data: 'vols', x: 'tenor', y: 'delta', z: 'vol', zTitle: 'Volatility', ...over } });
const seriesSpec = (over: object) => JSON.stringify({ version: 1, axis: { values: 'labels' }, series: [{ id: 'v', name: 'V', kind: 'amount', data: 'vols', x: 'tenor', y: 'vol', ...over }] });

describe('a spec checked against its columns alone (ADR-0965)', () => {
    // Columns whose rows would refuse any read: one position twice, and a text where a number is asked for.
    const columns = chartDataOf([['tenor', ['1M', '1M']], ['delta', ['ATM', 'ATM']], ['vol', ['high', 'low']]]);
    const table = (handle: string) => (handle === 'vols' ? columns : undefined);

    it('ADR-0965: says nothing of rows, which it does not read', () => {
        expect(() => { checkChartSpec(surfaceSpec({}), table); }).not.toThrow();
        expect(() => { checkChartSpec(seriesSpec({}), table); }).not.toThrow();
        expect(() => readChartSpec(surfaceSpec({}), table)).toThrow(ChartSpecRefusedError);
    });

    it.each([
        ['surface.z', surfaceSpec({ z: 'price' }), 'surface.z: "vols" has no column "price"; its columns are tenor, delta, vol.'],
        ['surface.data', surfaceSpec({ data: 'rates' }), 'surface.data "rates" is not known: '],
        ['surface.zScale', surfaceSpec({ zScale: 'cubic' }), 'surface.zScale'],
        ['series[0].y', seriesSpec({ y: 'price' }), 'series[0].y: "vols" has no column "price"; its columns are tenor, delta, vol.'],
        ['series[0].data', seriesSpec({ data: 'rates' }), 'series[0].data "rates" is not known: '],
    ])('ADR-0965: what no data would mend is refused at %s', (path, text, words) => {
        expect(() => { checkChartSpec(text, table); }).toThrow(words);
        expect(() => { checkChartSpec(text, table); }).toThrow(expect.objectContaining({ path }) as Error);
    });
});
