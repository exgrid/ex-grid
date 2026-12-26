import { GridSource, type CellAppearance, type CellBar, type CellIcon, type GridColumn } from '@ex-grid/core';
import { samplePositions, type Position } from './Positions';

const rows = samplePositions(40);
export const source = GridSource.from(rows);
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const share = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const columns: readonly GridColumn<Position>[] = [
    { name: 'Id', type: 'number', value: p => p.id },
    { name: 'Desk', type: 'text', value: p => p.desk },
    { name: 'Instrument', type: 'text', value: p => p.instrument },
    { name: 'Limit used', type: 'number', value: p => p.limitUsed, width: 170, format: v => share.format(v as number) },
    { name: 'P&L', type: 'number', value: p => p.pnl, width: 240, format: v => whole.format(v as number) },
];

// The colours are the Consumer's, as 0xRRGGBB, in tones either scheme's text reads over.
const blue = 0x4f7fc4;
const amber = 0xb07a1e;
const red = 0xd0504a;
const green = 0x3f9160;

// A drawing of your own in a box of 16 by 16, and what it says: a reader is told the words after the number.
const overLimit: CellIcon = {
    label: 'over its limit',
    paths: [{ d: 'M8 1.5 15 14H1Z', fill: 0xffd54a, stroke: 0x3a2a00 }, { d: 'M8 6v3.6M8 11v1.3', stroke: 0x3a2a00, strokeWidth: 1.6 }],
};

// The largest gain or loss is the whole of its side. Work it out once, over the rows you show, not for each cell.
const largest = Math.max(...rows.map(p => Math.abs(p.pnl)));

// As long as the limit is used, and full past it. Its colour thins out to the right, under the number, and its outline
// keeps the end in sight.
const limitBar = (used: number): CellBar => {
    const colour = used > 1 ? red : used > 0.8 ? amber : blue;
    return { from: 0, to: Math.min(used, 1), colour, fade: 'right', borderColour: colour };
};

// From an axis in the middle: a gain to the right, a loss to the left.
const fromTheMiddle = (part: number): CellBar =>
    ({ from: Math.min(0.5, 0.5 + part), to: Math.max(0.5, 0.5 + part), colour: part < 0 ? red : green, axis: { at: 0.5, colour: 0x808080 } });

const none: CellAppearance = {};

/** A bar behind the number and an icon beside it (ADR-0771). The grid draws what this answers: how long a bar is, where its
 * axis stands and what an icon means are the Consumer's. */
export const cellAppearance = (position: Position, column: GridColumn<Position>): CellAppearance => {
    if (column.name === 'P&L') return { bar: fromTheMiddle(position.pnl / largest / 2) };
    if (column.name !== 'Limit used') return none;
    const bar = limitBar(position.limitUsed);
    return position.limitUsed > 1 ? { bar, icon: overLimit } : { bar };
};
