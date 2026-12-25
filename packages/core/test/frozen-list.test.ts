import { describe, expect, it } from 'vitest';
import { frozenList, longestFrozenList } from '../src/frozen-list';
import type { QueryColumn } from '../src/query/columns';
import { GridSource } from '../src/source/grid-source';

interface Trade {
    readonly id: string;
    readonly amount: number;
}

const columns: readonly QueryColumn<Trade>[] = [{ name: 'Amount', type: 'number', value: row => row.amount }];

const trades = (count: number): Trade[] => Array.from({ length: count }, (_, i) => ({ id: i.toString(), amount: i }));

const keyed = (count: number) => {
    const source = GridSource.from<Trade>(trades(count), { rowKey: row => row.id });
    source.setColumns(columns);
    return source;
};

describe('a list handed out is frozen, and a long one is not (ADR-0350, section 16)', () => {
    it('freezes the list it is handed, and gives a longer one than the bound back as it is', () => {
        const short = trades(longestFrozenList);
        expect(frozenList(short)).toBe(short);
        expect(Object.isFrozen(short)).toBe(true);
        const long = trades(longestFrozenList + 1);
        expect(frozenList(long)).toBe(long);
        expect(Object.isFrozen(long)).toBe(false);
    });

    // Freezing the Window of a million rows took Safari's engine over a second at each Change Batch.
    it('ADR-0141: no publication of a long result freezes its Window: not the first, a batch\'s, a Sort\'s, nor an edit\'s', () => {
        const source = keyed(longestFrozenList + 1);
        const frozen: boolean[] = [Object.isFrozen(source.snapshot().window)];
        source.apply({ changed: [{ id: '5', amount: 50 }] });
        source.publishGathered();
        frozen.push(Object.isFrozen(source.snapshot().window));
        source.setSorts([{ column: 'Amount', direction: 'descending' }]);
        frozen.push(Object.isFrozen(source.snapshot().window));
        const row = source.snapshot().window[0];
        if (row === undefined) throw new Error('the source holds rows');
        source.replaceRow(row, { ...row, amount: 7 });
        frozen.push(Object.isFrozen(source.snapshot().window));
        expect(frozen).toEqual([false, false, false, false]);
        expect(source.snapshot().window).toHaveLength(longestFrozenList + 1);
    });

    it('ADR-0350: the Window of a short result is frozen, whatever published it', () => {
        const source = keyed(3);
        source.apply({ changed: [{ id: '1', amount: 50 }] });
        source.publishGathered();
        source.setSorts([{ column: 'Amount', direction: 'descending' }]);
        const { window } = source.snapshot();
        expect(window.map(row => row.amount)).toEqual([50, 2, 0]);
        expect(() => { (window as Trade[]).push({ id: '9', amount: 9 }); }).toThrow(TypeError);
    });
});
