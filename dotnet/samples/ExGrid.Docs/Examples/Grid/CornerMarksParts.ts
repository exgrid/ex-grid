import { GridSource, type CellAppearance, type GridColumn } from '@ex-grid/core';
import { samplePositions, type Position } from './Positions';

export const source = GridSource.from(samplePositions(40));
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const price = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const columns: readonly GridColumn<Position>[] = [
    { name: 'Id', type: 'number', value: p => p.id },
    { name: 'Desk', type: 'text', value: p => p.desk },
    { name: 'Instrument', type: 'text', value: p => p.instrument },
    { name: 'Quantity', type: 'number', value: p => p.quantity, width: 130, format: v => whole.format(v as number) },
    { name: 'Price', type: 'number', value: p => p.price, width: 130, format: v => price.format(v as number) },
];

// What was asked about a figure, by the position's id and its column. Yours would come with the rows.
const questions = new Map<string, { readonly text: string; readonly answered: boolean }>([
    ['5002 Price', { text: 'Sato: is this Friday\'s mark?', answered: false }],
    ['5004 Quantity', { text: 'Novak: booked twice?\nOsei: no, the second is the hedge.', answered: true }],
    ['5006 Price', { text: 'Laurent: the broker quotes 0.40 lower.', answered: false }],
]);
const questionOn = (position: Position, column: GridColumn<Position>) => questions.get(`${String(position.id)} ${column.name}`);

// A mark is a colour and the words a reader is told after the cell's value: never empty, and never the colour's name.
const none: CellAppearance = {};
const open: CellAppearance = { mark: { colour: 0xd97706, label: 'has an open question' } };
const answered: CellAppearance = { mark: { colour: 0x808080, label: 'has an answered question' } };

/** A mark in the corner of each cell that has something said about it (ADR-0775). */
export const cellAppearance = (position: Position, column: GridColumn<Position>): CellAppearance => {
    const question = questionOn(position, column);
    return question === undefined ? none : question.answered ? answered : open;
};

/** What was said, asked for the one cell the Focus or the pointer rests on. */
export const cellMessage = (position: Position, column: GridColumn<Position>): string | undefined => questionOn(position, column)?.text;
