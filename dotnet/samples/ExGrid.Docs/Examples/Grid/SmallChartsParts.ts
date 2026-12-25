import { cellSparkline, GridSource, type CellAppearance, type CellSparkline, type GridColumn } from '@ex-grid/core';
import { deskYears, figuresOf, type DeskYear } from './DeskYears';

export const source = GridSource.from(deskYears);
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const total = (year: DeskYear): number => figuresOf(year).reduce((sum, figure) => sum + figure, 0);
const monthsUp = (year: DeskYear): number => figuresOf(year).filter(figure => figure > 0).length;

export const columns: readonly GridColumn<DeskYear>[] = [
    { name: 'Desk', type: 'text', value: year => year.desk, width: 160 },
    { name: 'December', type: 'number', value: year => year.months[11], format: v => whole.format(v as number) },
    { name: 'Year', type: 'number', value: total, format: v => whole.format(v as number) },
    { name: 'Months up', type: 'number', value: monthsUp },
];

// The colours are the Consumer's, as 0xRRGGBB, in tones that show on either scheme.
const blue = 0x4f7fc4;
const red = 0xd0504a;
const green = 0x3f9160;
const grey = 0x808080;

// The lowest and the highest month of all the desks: worked out once, over every row and not over those in sight.
const every = deskYears.flatMap(figuresOf);
const lowest = Math.min(...every);
const highest = Math.max(...every);

// What a reader is told in place of the drawing. Only you know what matters about it.
const inWords = (year: DeskYear): string => {
    const figures = figuresOf(year);
    return `from ${whole.format(figures[0]!)} in January, between ${whole.format(Math.min(...figures))} and ${whole.format(Math.max(...figures))}`;
};

// Each in a width of its own beside its number: the column, whose width is Auto, makes room for both.
const line = (year: DeskYear, oneScale: boolean): CellSparkline | undefined => cellSparkline(year.months, {
    label: inWords(year), colour: blue, marks: { lowest: red, highest: green }, widthPx: 150,
    ...(oneScale ? { low: lowest, high: highest } : {}),
});
const byMonth = (year: DeskYear, oneScale: boolean): CellSparkline | undefined => cellSparkline(year.months, {
    kind: 'columns', label: inWords(year), colour: blue, negativeColour: red, axisColour: grey, widthPx: 150,
    ...(oneScale ? { low: lowest, high: highest } : {}),
});
const upOrDown = (year: DeskYear): CellSparkline | undefined => cellSparkline(year.months, {
    kind: 'winLoss', label: `of ${figuresOf(year).length}`, colour: green, negativeColour: red, widthPx: 120,
});

// Each row's drawings are made once: the grid asks again whenever it paints the row.
const drawn = (oneScale: boolean): (year: DeskYear, column: GridColumn<DeskYear>) => CellAppearance => {
    const made = new Map(deskYears.map(year => [year, new Map<string, CellAppearance>([
        ['December', { sparkline: line(year, oneScale) }],
        ['Year', { sparkline: byMonth(year, oneScale) }],
        ['Months up', { sparkline: upOrDown(year) }],
    ])]));
    return (year, column) => made.get(year)?.get(column.name) ?? {};
};

/** Each desk between its own lowest and highest month: its shape. */
export const ownScale = drawn(false);
/** Every desk between the lowest and the highest month of them all: their sizes. */
export const oneScale = drawn(true);
