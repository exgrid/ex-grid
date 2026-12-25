// Layer 1: the Column Panel's rows and moves (ADR-0856), free of the DOM.
import { describe, expect, it } from 'vitest';
import { columnPanelEntries, columnsChosen, movedTo, peersOf } from '../src/chrome/column-panel-model';
import type { ColumnChoice } from '../src/dom/column-choice';

const choices: readonly ColumnChoice[] = [
    { name: 'Id', required: true }, { name: 'Desk' }, { name: 'Trader' },
    { name: 'Cost', groups: ['Valuation', 'Economics'] }, { name: 'Price', groups: ['Valuation', 'Economics'] },
    { name: 'Pnl', header: 'P&L', groups: ['Valuation', 'Risk'] }, { name: 'Limit', groups: ['Valuation', 'Risk'] },
    { name: 'Booked' },
];
const marks = { leading: '|', scrollable: '', trailing: '>' } as const;
const rows = (shown: readonly string[], pinned = 0, trailing = 0): string =>
    columnPanelEntries(choices, shown, pinned, trailing).map(entry => `${marks[entry.band]}${entry.shown ? '' : '-'}${entry.name}`).join(' ');
const names = (moved: readonly { readonly name: string }[] | undefined): string | undefined => moved?.map(entry => entry.name).join(' ');

describe('The Column Panel\'s rows (ADR-0856)', () => {
    it.each([
        ['every column shown stands as the grid shows it', ['Booked', 'Id', 'Desk', 'Trader', 'Pnl', 'Limit', 'Cost', 'Price'], 'Booked Id Desk Trader Pnl Limit Cost Price'],
        ['a hidden one stands after the nearest before it', ['Id', 'Trader', 'Cost', 'Price', 'Pnl', 'Limit', 'Booked'], 'Id -Desk Trader Cost Price Pnl Limit Booked'],
        ['the first of a moved group goes back to its group, before the one after it', ['Id', 'Price', 'Pnl', 'Limit', 'Booked', 'Desk', 'Trader'], 'Id -Cost Price Pnl Limit Booked Desk Trader'],
        ['a group hidden whole stands beside its outer group\'s other half', ['Pnl', 'Limit', 'Id', 'Desk', 'Trader', 'Booked'], '-Cost -Price Pnl Limit Id Desk Trader Booked'],
        ['a hidden one is put past the whole of a group it is not in', ['Id', 'Desk', 'Trader', 'Limit', 'Pnl', 'Price', 'Cost'], 'Id Desk Trader Limit Pnl Price Cost -Booked'],
    ])('%s', (_, shown, expected) => {
        expect(rows(shown)).toBe(expected);
    });

    it('a hidden column is pinned where Pinned Columns stand on both sides of it, or its group is pinned', () => {
        expect(rows(['Id', 'Trader', 'Booked'], 2)).toBe('|Id |-Desk |Trader -Cost -Price -Pnl -Limit Booked');
        expect(rows(['Cost', 'Id', 'Desk'], 1)).toBe('|Cost |-Price |-Pnl |-Limit -Booked Id Desk -Trader');
    });

    it('a move passes one neighbour inside its own group and on its own side of the pinned boundary', () => {
        const entries = columnPanelEntries(choices, choices.map(choice => choice.name), 1, 0);
        expect(peersOf(entries, 0, 0), 'the one Pinned Column has nowhere to go').toHaveLength(1);
        expect(peersOf(entries, 1, 0), 'Desk, Trader, the Valuation group and Booked').toEqual([{ first: 1, count: 1 }, { first: 2, count: 1 }, { first: 3, count: 4 }, { first: 7, count: 1 }]);
        expect(names(movedTo(entries, 2, 0, 2)), 'Trader passes the group whole').toBe('Id Desk Cost Price Pnl Limit Trader Booked');
        expect(names(movedTo(entries, 3, 0, 0)), 'and the group passes both').toBe('Id Cost Price Pnl Limit Desk Trader Booked');
        expect(names(movedTo(entries, 3, 1, 1)), 'an inner group moves inside the outer').toBe('Id Desk Trader Pnl Limit Cost Price Booked');
        expect(names(movedTo(entries, 3, 2, 1)), 'a column inside the inner').toBe('Id Desk Trader Price Cost Pnl Limit Booked');
        expect([movedTo(entries, 3, 2, 2), movedTo(entries, 3, 2, -1), movedTo(entries, 3, 2, 0)], 'and no further').toEqual([undefined, undefined, undefined]);
    });

    it('ADR-0857: the columns pinned at the right edge are a band of their own, and the answer counts them', () => {
        expect(rows(['Id', 'Desk', 'Trader', 'Booked'], 1, 1)).toBe('|Id Desk Trader -Cost -Price -Pnl -Limit >Booked');
        const entries = columnPanelEntries(choices, ['Id', 'Desk', 'Trader', 'Booked'], 1, 1);
        expect(peersOf(entries, 7, 0), 'the one pinned there has nowhere to go').toHaveLength(1);
        expect(columnsChosen(entries)).toMatchObject({ pinnedCount: 1, pinnedTrailingCount: 1 });
    });

    it('the answer counts the Pinned Columns still shown, and orders the hidden too', () => {
        const entries = columnPanelEntries(choices, ['Id', 'Desk', 'Booked'], 2, 0);
        for (const entry of entries) if (entry.name === 'Desk') entry.shown = false;
        expect(columnsChosen(entries)).toEqual({ columns: ['Id', 'Booked'], order: choices.map(choice => choice.name), pinnedCount: 1 });
    });
});
