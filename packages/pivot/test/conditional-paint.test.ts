import { cellIconDrawings, type CellAppearance } from '@ex-grid/core';
import { RecordPivotSource, LocalPivotReportSource, createPivotLayout, pivotRecordField, type PivotConditionalFormatInput, type PivotLayoutInput, type PivotReportState } from '@ex-grid/pivot-engine';
import { describe, expect, it } from 'vitest';
import { readableOn, reportFormats, type IconWords } from '../src/conditional-paint';
import { elementAt } from '../src/must';

interface Sale { readonly region: string; readonly month: string; readonly amount: number }
const fields = [
    pivotRecordField<Sale>({ name: 'Region', type: 'text', value: sale => sale.region }), pivotRecordField<Sale>({ name: 'Month', type: 'text', value: sale => sale.month }),
    pivotRecordField<Sale>({ name: 'Amount', type: 'number', value: sale => sale.amount }),
];
const amounts = [-50, 0, 10, 50, 100];
const sales = amounts.map((amount, i): Sale => ({ region: `R${i}`, month: 'Jan', amount }));
const says: IconWords = (step, count) => `Icon ${step} of ${count}`;

async function reportOf(formats: readonly PivotConditionalFormatInput[], input: PivotLayoutInput = {}, records = sales): Promise<PivotReportState> {
    const layout = createPivotLayout({ rows: [{ field: 'Region' }], values: [{ field: 'Amount', aggregation: 'sum', conditionalFormats: formats }], ...input });
    const answer = await new LocalPivotReportSource(new RecordPivotSource(records, fields)).window({ requestId: 'r', layout, settings: { locale: 'en-US' }, window: { start: 0, count: 50 } });
    if (answer.refusal !== undefined) throw new Error(answer.refusal.message);
    return answer;
}

// The looks of the first value column, the grand total's last.
async function looks(formats: readonly PivotConditionalFormatInput[]): Promise<readonly CellAppearance[]> {
    const report = await reportOf(formats);
    const paint = reportFormats(report.metadata, says);
    if (paint === undefined) throw new Error('The layout has a rule.');
    return report.rows.map(row => paint.look(row, 0));
}

const fill = { fill: '#112233' };
const filled = (all: readonly CellAppearance[]): readonly boolean[] => all.map(look => look.fill === 0x112233);

describe('What Conditional Formats paint', () => {
    it.each([
        ['equals', { operand: 10 }, [false, false, true, false, false]],
        ['doesNotEqual', { operand: 10 }, [true, true, false, true, true]],
        ['greaterThan', { operand: 10 }, [false, false, false, true, true]],
        ['greaterThanOrEqual', { operand: 10 }, [false, false, true, true, true]],
        ['lessThan', { operand: 10 }, [true, true, false, false, false]],
        ['lessThanOrEqual', { operand: 10 }, [true, true, true, false, false]],
        ['between', { operand: 50, operand2: 0 }, [false, true, true, true, false]],
        ['notBetween', { operand: 0, operand2: 50 }, [true, false, false, false, true]],
    ] as const)('ADR-0913: a figure compared with %s', async (comparison, operands, expected) => {
        expect(filled(await looks([{ kind: 'cell', comparison, ...operands, look: fill }]))).toEqual([...expected, false]);
    });

    it('ADR-0913: 0.1 + 0.2 equals 0.3, as fifteen digits say it, and is not above it', async () => {
        const report = await reportOf([{ kind: 'cell', comparison: 'greaterThan', operand: 0.3, look: { bold: true } }, { kind: 'cell', comparison: 'equals', operand: 0.3, look: fill }], {},
            [{ region: 'R', month: 'Jan', amount: 0.1 }, { region: 'R', month: 'Jan', amount: 0.2 }]);
        const row = elementAt(report.rows, 0);
        expect(reportFormats(report.metadata, says)?.look(row, 0)).toEqual({ fill: 0x112233, fontColour: 0xFFFFFF });
    });

    it('ADR-0913: the totals are judged only where the rule says all', async () => {
        const rule = { kind: 'cell', comparison: 'greaterThan', operand: 100, look: fill } as const;
        expect(filled(await looks([rule]))).toEqual([false, false, false, false, false, false]);
        expect(filled(await looks([{ ...rule, cells: 'all' }]))).toEqual([false, false, false, false, false, true]);
    });

    it('ADR-0913: top, bottom and average rules hold from the numbers the report carries', async () => {
        expect(filled(await looks([{ kind: 'top', count: 2, look: fill }]))).toEqual([false, false, false, true, true, false]);
        expect(filled(await looks([{ kind: 'top', count: 40, percent: true, bottom: true, look: fill }]))).toEqual([true, true, false, false, false, false]);
        // The average of the five is 22.
        expect(filled(await looks([{ kind: 'average', look: fill }]))).toEqual([false, false, false, true, true, false]);
        expect(filled(await looks([{ kind: 'average', below: true, look: fill }]))).toEqual([true, true, true, false, false, false]);
    });

    it('ADR-0913: each part of the look comes from the first rule that sets it', async () => {
        const all = await looks([
            { kind: 'cell', comparison: 'greaterThan', operand: 40, look: { fontColour: '#FF0000', bold: true } },
            { kind: 'cell', comparison: 'greaterThan', operand: 0, look: { fontColour: '#0000FF', italic: true } },
        ]);
        expect(all.slice(1)).toEqual([{}, { fontColour: 0x0000FF, italic: true }, { fontColour: 0xFF0000, bold: true, italic: true }, { fontColour: 0xFF0000, bold: true, italic: true }, {}]);
    });

    it('ADR-0913: a Color Scale paints between its points, and text that reads on it', async () => {
        const all = await looks([{ kind: 'colourScale', points: [{ at: 'number', value: 0, colour: '#000000' }, { at: 'number', value: 100, colour: '#FFFFFF' }] }]);
        expect(all.slice(0, 5)).toEqual([
            { fill: 0x000000, fontColour: 0xFFFFFF }, { fill: 0x000000, fontColour: 0xFFFFFF }, { fill: 0x1A1A1A, fontColour: 0xFFFFFF },
            { fill: 0x808080, fontColour: 0x000000 }, { fill: 0xFFFFFF, fontColour: 0x000000 },
        ]);
        expect([0xFFC7CE, 0x638EC6, 0x006100, 0x0000FF].map(readableOn)).toEqual([0x000000, 0x000000, 0xFFFFFF, 0xFFFFFF]);
    });

    it('ADR-0913: a Data Bar grows from its axis where the figures stand on both sides of 0, and may stand without its figure', async () => {
        const report = await reportOf([{ kind: 'dataBar', colour: '#638EC6', negativeColour: '#FF0000', gradient: false, showsValue: false }]);
        const paint = reportFormats(report.metadata, says);
        const bars = report.rows.map(row => paint?.look(row, 0).bar);
        const axis = { at: 50 / 150, colour: 0 };
        expect(bars[0]).toEqual({ from: 0, to: 50 / 150, colour: 0xFF0000, axis });
        expect(bars[1]).toEqual({ from: 50 / 150, to: 50 / 150, colour: 0x638EC6, axis });
        expect(bars[4]).toEqual({ from: 50 / 150, to: 1, colour: 0x638EC6, axis });
        expect(bars[5]).toBeUndefined();
        expect(report.rows.map(row => paint?.hidesText(row, 0))).toEqual([true, true, true, true, true, false]);
    });

    it('ADR-0913: an icon is the step a figure reached, told by its place', async () => {
        const steps = [{ at: 'number', value: 10 }, { at: 'number', value: 50, orEqual: false }] as const;
        const all = await looks([{ kind: 'iconSet', set: '3Arrows', steps }]);
        expect(all.map(look => look.icon?.label)).toEqual(['Icon 1 of 3', 'Icon 1 of 3', 'Icon 2 of 3', 'Icon 2 of 3', 'Icon 3 of 3', undefined]);
        expect(all[0]?.icon?.paths).toBe(cellIconDrawings.redDownArrow);
        const reversed = await looks([{ kind: 'iconSet', set: '3Arrows', steps, reversed: true }]);
        expect(reversed[0]?.icon).toEqual({ label: 'Icon 1 of 3', paths: cellIconDrawings.greenUpArrow });
    });

    it('ADR-0913: an Error Value takes only the rules that ask for one, and an empty cell none', async () => {
        const report = await reportOf([{ kind: 'cell', comparison: 'lessThan', operand: 5, look: fill }, { kind: 'error', look: { bold: true } }],
            { columns: [{ field: 'Month' }], values: [{ field: 'Amount', aggregation: 'var', conditionalFormats: [{ kind: 'cell', comparison: 'lessThan', operand: 5, look: fill }, { kind: 'error', look: { bold: true } }] }] },
            [{ region: 'A', month: 'Jan', amount: 1 }, { region: 'B', month: 'Feb', amount: 1 }, { region: 'B', month: 'Feb', amount: 2 }]);
        const paint = reportFormats(report.metadata, says);
        const [a, b] = [elementAt(report.rows, 0), elementAt(report.rows, 1)];
        const [feb, jan] = [report.metadata.valueColumns.findIndex(column => column.header === 'Feb'), report.metadata.valueColumns.findIndex(column => column.header === 'Jan')];
        expect(paint?.look(a, jan)).toEqual({ bold: true });
        expect(paint?.look(a, feb)).toEqual({});
        expect(paint?.look(b, feb)).toEqual({ fill: 0x112233, fontColour: 0xFFFFFF });
    });

    it('ADR-0913: a rule the source could not judge paints nothing and is counted; a layout without a rule has no paint', async () => {
        const report = await reportOf([{ kind: 'top', count: 1, look: fill }, { kind: 'cell', comparison: 'greaterThan', operand: 10, look: { bold: true } }]);
        const unjudged = { ...report.metadata, conditionalScales: [{ valueField: 0, rule: 0 }, { valueField: 0, rule: 1, numbers: [] }] };
        const paint = reportFormats(unjudged, says);
        expect(paint?.unjudged).toBe(1);
        expect(paint?.look(elementAt(report.rows, 4), 0)).toEqual({ bold: true });
        const plain = await reportOf([], { values: [{ field: 'Amount', aggregation: 'sum' }] });
        expect(reportFormats(plain.metadata, says)).toBeUndefined();
    });
});
