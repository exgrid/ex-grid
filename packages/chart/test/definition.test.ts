// Layer 1: what the shared cases cannot say, because C# has no counterpart. A series is handed back as options,
// changed, as C#'s `with` copies a record (ADR-0257's slices are made so): its points stand.
import { describe, expect, it } from 'vitest';
import { Temporal } from 'temporal-polyfill';
import { datePosition } from '../src/date-position';
import { ChartDefinition } from '../src/definition';

describe('a series handed back as options', () => {
    it('ADR-0251: keeps its points, though its bars, empty, come with it', () => {
        const first = new ChartDefinition({
            axis: { values: 'numbers' },
            series: [{ id: 'a', name: 'A', kind: 'level', points: [{ x: 0, y: 1 }, { x: 1, y: 3 }] }],
        });
        const [series] = first.series;
        if (series === undefined) throw new Error('The definition holds no series.');
        const renamed = new ChartDefinition({ axis: first.axis, series: [{ ...series, name: 'B', keys: { colour: 'B' } }] });
        expect(renamed.series[0]?.points).toEqual([{ x: 0, y: 1 }, { x: 1, y: 3 }]);
        expect(renamed.series[0]?.name).toBe('B');
    });
});

describe('a position of a date (ADR-0816)', () => {
    it('is its day number, with the time of that day as its fraction', () => {
        expect(datePosition('2026-06-11')).toBe(739_777);
        expect(datePosition('2026-06-11 12:00')).toBe(739_777.5);
        expect(datePosition(Temporal.PlainDate.from('2026-06-11'))).toBe(739_777);
        expect(datePosition(Temporal.PlainDateTime.from('2026-06-11T18:00'))).toBe(739_777.75);
    });

    it('refuses a text that is no date, and a zone or an offset, which a position has none of', () => {
        for (const text of ['June 11', '2026-02-30', '2026-06-11T09:30Z', '2026-06-11T09:30+09:00']) {
            expect(() => datePosition(text)).toThrow(RangeError);
        }
    });
});
