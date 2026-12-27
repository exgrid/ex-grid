// Layer 1 (ADR-0818): what a Crosshair writes on the axes, and where. It is the Script Core's alone: the C# engine draws no pointer.
import { describe, expect, it } from 'vitest';
import { crosshairReadings, type CrosshairPlace } from '../src/crosshair';
import { ChartDefinition, type ChartDefinitionOptions } from '../src/definition';
import type { Box, ChartMetrics } from '../src/metrics';
import type { ChartSeriesOptions } from '../src/model';
import { elementAt } from '../src/must';
import { yOf, type ChartScene } from '../src/scene';
import { buildScene } from '../src/whole-scene';

const metrics: ChartMetrics = { width: 400, height: 260, lineHeight: 16, textWidth: text => text.length * 8 };
const level = (id: string, ys: readonly number[], more: Partial<ChartSeriesOptions> = {}): ChartSeriesOptions => ({ id, name: id, kind: 'level', points: ys.map((y, x) => ({ x, y })), ...more });

function laid(options: ChartDefinitionOptions, change: Partial<ChartMetrics> = {}): { readonly definition: ChartDefinition; readonly scene: ChartScene; readonly at: (place: Partial<CrosshairPlace>) => readonly string[]; readonly boxes: (place: Partial<CrosshairPlace>) => readonly { readonly text: string; readonly x: number; readonly y: number; readonly width: number }[] } {
    const definition = new ChartDefinition(options);
    const sized = { ...metrics, ...change };
    const scene = buildScene(definition, sized);
    const readings = (place: Partial<CrosshairPlace>): ReturnType<typeof crosshairReadings> =>
        crosshairReadings(definition, scene, sized, { panel: 0, x: 100, position: null, y: null, read: null, ...place });
    return {
        definition, scene, at: place => readings(place).map(r => r.text),
        boxes: place => readings(place).map(({ text, box }) => ({ text, x: box.x, y: box.y, width: box.width })),
    };
}

// The height of a value on the left axis of the first panel, and of a pixel's part from it.
const heightOf = (scene: ChartScene, value: number, side: 'left' | 'right' = 'left'): number => {
    const panel = elementAt(scene.panels, 0);
    const axis = panel[side];
    if (axis === null) {
        throw new Error(`No ${side} axis.`);
    }
    return yOf(axis, value, panel.plot);
};

describe('the Crosshair (ADR-0818)', () => {
    it('ADR-0818, CH-75: a height that is pointed at is written to the round step a pixel tells from the next, and no finer', () => {
        const { scene, at } = laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('n', [0, 30])] });
        const { height } = elementAt(scene.panels, 0).plot;
        // 30 over some 200 pixels: a pixel is 0.14, and the step 0.2.
        expect(30 / height).toBeGreaterThan(0.1);
        expect(30 / height).toBeLessThan(0.2);
        expect([12.4, 12.43, 12.57].map(value => at({ y: heightOf(scene, value) }))).toEqual([['12.4'], ['12.4'], ['12.6']]);
        expect(at({ y: heightOf(scene, -0) })).toEqual(['0']);
    });

    it('ADR-0818: the axis\' own format writes it, with the decimals the step needs', () => {
        const money = laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('n', [0, 3_000_000], { formatCode: '#,##0.0,,"m"' })] });
        expect(money.at({ y: heightOf(money.scene, 1_234_000) })).toEqual(['1.24m']);
        const shares = laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('a', [1, 3], { stack: 's', share: true }), level('b', [3, 1], { stack: 's', share: true })] });
        expect(shares.at({ y: heightOf(shares.scene, 0.25) })).toEqual(['25.0%']);
    });

    it('ADR-0955: back to back it writes how long a bar would be, on either side of zero, as pointed at and as read', () => {
        const { scene, at } = laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('n', [0, 30], { kind: 'amount' }), level('m', [10, 24], { kind: 'amount', mirrored: true })] });
        expect([12.43, -12.43, 0].map(value => at({ y: heightOf(scene, value) }))).toEqual([['12.5'], ['12.5'], ['0']]);
        expect(at({ y: heightOf(scene, -24), read: 'left' })).toEqual(['24']);
        const coded = laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('m', [10, 24], { kind: 'amount', mirrored: true, formatCode: '#,##0;(#,##0)' })] });
        expect(coded.at({ y: heightOf(coded.scene, -20) })).toEqual(['20.0']);
    });

    it('ADR-0945: beside a break a height is written as finely as anywhere, and inside one nothing is', () => {
        const { scene, at } = laid({ axis: { values: 'labels', labels: ['a', 'b', 'c'] }, series: [level('n', [20, 40, 9000])], axisBreaks: [{}] });
        const { left, plot } = elementAt(scene.panels, 0);
        if (left === null) {
            throw new Error('No left axis.');
        }
        const { from, to } = elementAt(left.leftOut, 0);
        expect([from, to]).toEqual([60, 8980]);
        // A quarter of a pixel to the side of the break its own height is on.
        expect([at({ y: heightOf(scene, from) + 0.25 }), at({ y: heightOf(scene, to) - 0.25 })]).toEqual([['60'], ['8980']]);
        const middle = (heightOf(scene, from) + heightOf(scene, to)) / 2;
        expect(middle).toBeGreaterThan(plot.y);
        expect(at({ y: middle })).toEqual([]);
    });

    it('ADR-0818: a logarithmic axis is written to the step of the height itself', () => {
        const definition = new ChartDefinition({ axis: { values: 'numbers' }, series: [level('n', [1, 100_000])] });
        const scene = buildScene(definition, metrics, { view: { yScale: 'logarithmic' } });
        const at = (value: number): string => elementAt(crosshairReadings(definition, scene, metrics, { panel: 0, x: 100, position: 0, y: heightOf(scene, value), read: null }), 0).text;
        expect([at(3), at(30_000)]).toEqual(['3', '30000']);
        expect(at(3.04)).toBe('3');
    });

    it('ADR-0818: a value that is read is written as it is, on the axis it is read on, and to a pixel on the other', () => {
        const { scene, at } = laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('n', [0, 30]), level('r', [0, 5], { axis: 'right' })] });
        expect(at({ y: heightOf(scene, 12.37), read: 'left' })).toEqual(['12.37', '2.05']);
        expect(at({ y: heightOf(scene, 2.057, 'right'), read: 'right' })).toEqual(['12.4', '2.057']);
        // By a code, as the tooltip writes it, though a height beside it is written to a coarser step; and with the decimals of that step where the code has fewer.
        const coded = (formatCode: string): ReturnType<typeof laid> => laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('n', [0, 30], { formatCode })] });
        expect(['0.00', '0'].map(code => { const { scene: drawn, at: say } = coded(code); return [say({ y: heightOf(drawn, 12.374), read: 'left' }), say({ y: heightOf(drawn, 12.374) })]; }))
            .toEqual([[['12.37'], ['12.40']], [['12.4'], ['12.4']]]);
    });

    it('ADR-0818: the position is written as the tooltip writes it, and a name, which stands under its bar, is not', () => {
        const dates = laid({ axis: { values: 'dates' }, series: [{ id: 'n', name: 'n', kind: 'level', points: [{ x: 740_000, y: 1 }, { x: 740_030, y: 2 }] }] });
        expect(dates.at({ position: 740_000 })).toEqual(['2027-01-20']);
        const names = laid({ axis: { values: 'labels', labels: ['a', 'b'] }, series: [level('n', [0, 30])] });
        expect(names.at({ position: 1 })).toEqual([]);
        const bins = laid({ axis: { values: 'numbers', binWidth: 10 }, series: [{ id: 'n', name: 'n', kind: 'amount', points: [{ x: 5, y: 1 }, { x: 15, y: 2 }] }] });
        expect(bins.at({ position: 15 })).toEqual(['10 – 20']);
    });

    it('ADR-0818: beside the marks of a scatter a number is written to a pixel, and a date is not', () => {
        const cloud = laid({ axis: { values: 'numbers' }, series: [{ id: 'n', name: 'n', kind: 'observation', points: [{ x: 0, y: 1 }, { x: 10, y: 2 }] }] });
        const [text = ''] = cloud.at({ x: 150 });
        expect(text).toMatch(/^\d(\.\d{1,2})?$/);
        const dated = laid({ axis: { values: 'dates' }, series: [{ id: 'n', name: 'n', kind: 'observation', points: [{ x: 740_000, y: 1 }, { x: 740_030, y: 2 }] }] });
        expect(dated.at({ x: 150 })).toEqual([]);
    });

    it('ADR-0818: a box stands on its axis, over the ticks, and never past the chart\'s edge', () => {
        const { scene, boxes } = laid({ axis: { values: 'numbers' }, series: [level('n', [0, 30]), level('r', [0, 5], { axis: 'right' })] });
        const { x, y, width, height } = elementAt(scene.panels, 0).plot;
        const [left, right, under] = boxes({ y: y + height / 2, x: x + width / 2, position: 0.5 });
        expect([left?.x, left?.y]).toEqual([x - 24, y + height / 2 - 8]);
        expect(right?.x).toBe(Math.min(400 - 32, x + width));
        expect([under?.text, under?.x, under?.width]).toEqual(['0.5', x + width / 2 - 16, 32]);
        expect(under?.y).toBeGreaterThan(y + height);
        // At the plot's end the position's box is held on the chart.
        const [, , last] = boxes({ y: y + height / 2, x: 398, position: 1 });
        expect(last?.x).toBe(400 - 16);
    });

    it('ADR-0818: a tick\'s label that a box stands on in part is covered whole, and one beside it stays', () => {
        const { definition, scene } = laid({ axis: { values: 'numbers' }, series: [level('n', [0, 30])] });
        const { x, y, height } = elementAt(scene.panels, 0).plot;
        const covers = (place: Partial<CrosshairPlace>): readonly (readonly Box[])[] =>
            crosshairReadings(definition, scene, metrics, { panel: 0, x: 100, position: null, y: null, read: null, ...place }).map(({ covered }) => covered);
        // Half a line over the 20: a pixel past the label at either end, and as high as letters are; clear of every tick nothing is.
        const twenty = heightOf(scene, 20);
        const [over] = elementAt(covers({ y: twenty - 8 }), 0);
        expect([over?.x, over?.width]).toEqual([x - 4 - 16 - 1, 18]);
        expect([over?.y, over?.height].map(v => Math.round(Number(v) * 100) / 100)).toEqual([Math.round((twenty - 6.88) * 100) / 100, 13.76]);
        expect(covers({ y: twenty - 18 })[0]).toEqual([]);
        // The lowest label's line reaches over the letters written under the corner, which begin 6.9 pixels below the plot: they stay whole.
        const [lowest] = elementAt(covers({ y: y + height - 8 }), 0);
        expect(Number(lowest?.y) + Number(lowest?.height)).toBeLessThan(y + height + 6.9);
        // Under the plot, "0" stands at the axis' start: the box beside it stands on its right half.
        const [zero] = elementAt(covers({ x: x + 24, position: 0.035 }), 0);
        expect([zero?.x, zero?.width]).toEqual([x - 5, 10]);
        expect(zero?.y).toBeCloseTo(y + height + 2.2, 9);
    });

    it('ADR-0818, ADR-0753: where the positions run down, the value is written along the foot and the position at the side', () => {
        const { scene, boxes } = laid({ axis: { values: 'numbers', down: true }, series: [{ id: 'n', name: 'n', kind: 'amount', points: [{ x: 1, y: 10 }, { x: 2, y: 30 }] }] });
        const { x, y, height } = elementAt(scene.panels, 0).plot;
        const [value, position] = boxes({ x: y + 40, y: heightOf(scene, 20), position: 2 });
        expect(value?.text).toBe('20');
        expect(value?.y).toBeGreaterThanOrEqual(y + height);
        // Its near edge a quarter of a line from the axis.
        expect([position?.text, position?.x, position?.y]).toEqual(['2', x - 4 - 16, y + 40 - 8]);
    });
});
