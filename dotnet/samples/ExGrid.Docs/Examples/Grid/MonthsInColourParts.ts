import { cellColourScale, GridSource, type CellAppearance, type GridColumn } from '@ex-grid/core';
import { deskYears, figuresOf, monthNames, type DeskYear } from './DeskYears';

export const source = GridSource.from(deskYears);
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const columns: readonly GridColumn<DeskYear>[] = [
    { name: 'Desk', type: 'text', value: year => year.desk, width: 160 },
    ...monthNames.map((name, month): GridColumn<DeskYear> => ({
        name, type: 'number', value: year => year.months[month], width: 74, format: v => whole.format(v as number),
    })),
];

// As far on one side of zero as on the other, so that white is nothing gained and nothing lost. Worked out once, over every
// row: from the rows in sight a colour would change as the user scrolls.
const furthest = Math.max(...deskYears.flatMap(figuresOf).map(Math.abs));

// Red for a loss and blue for a gain, which nearly every reader tells apart, and the number stays in the cell. The scale also
// answers the text's colour, black or white, whichever reads better on the fill.
const colourOf = cellColourScale([
    { at: -furthest, colour: 0xb2182b },
    { at: 0, colour: 0xffffff },
    { at: furthest, colour: 0x2166ac },
]);

export const cellAppearance = (year: DeskYear, column: GridColumn<DeskYear>): CellAppearance => {
    const month = monthNames.findIndex(name => name === column.name);
    return month < 0 ? {} : colourOf(year.months[month]);
};
