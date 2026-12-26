// Layer 1, ADR-0880: what the shared cases cannot hold of the Tallies — a server's Change Batch folded into them, the
// check of a server's Level Aggregates, what the answer's builder refuses, and that a Tally shared between cells is
// copied by the one that adds to it.

import { decimalFromText } from '@ex-grid/data';
import { describe, expect, it } from 'vitest';
import { MetNumbering, Tally, medianOf, type TallyNumber } from '../src/aggregates/tally';
import { itemKeyText } from '../src/items/item-key';
import { pivotField } from '../src/fields/pivot-field';
import {
    blankItemKey, PivotAnswerBuilder, pivotQuery, RecordPivotSource, pivotRecordField, textItemKey, type PivotAnswer, type PivotNumber,
} from '../src/index';
import { levelMismatch, type LevelParts } from '../src/levels/level-check';
import { elementAt } from '../src/must';
import { foldServerBatches } from '../src/source/server-batches';

const exact = (text: string): PivotNumber => ({ kind: 'exact', value: decimalFromText(text) });

function cell(values: number, distinctCount: number, median: string): LevelParts {
    return { values, numbers: values, nonFinite: false, distinctCount, median: exact(median) };
}

interface Sale {
    readonly shop: string;
    readonly customer: string | null;
    readonly amount: number;
}

const recordFields = [
    pivotRecordField<Sale>({ name: 'Shop', type: 'text', value: sale => sale.shop }),
    pivotRecordField<Sale>({ name: 'Customer', type: 'text', value: sale => sale.customer }),
    pivotRecordField<Sale>({ name: 'Amount', type: 'number', value: sale => sale.amount }),
];
const fields = [pivotField({ name: 'Shop', type: 'text' }), pivotField({ name: 'Customer', type: 'text' }), pivotField({ name: 'Amount', type: 'number' })];
const query = pivotQuery({ rows: ['Shop'], values: [{ field: 'Customer', parts: ['itemTally'] }, { field: 'Amount', parts: ['numberTally'] }] });

const sales: readonly Sale[] = [
    { shop: 'North', customer: 'Ann', amount: 1 }, { shop: 'North', customer: 'ann', amount: 5 },
    { shop: 'North', customer: 'Bob', amount: 3 }, { shop: 'South', customer: null, amount: 4 },
];

function row(sale: Sale): readonly (string | number | null)[] {
    return [sale.shop, sale.customer, sale.amount];
}

function figures(answer: PivotAnswer): Record<string, unknown> {
    const [customers, amounts] = [elementAt(answer.values, 0), elementAt(answer.values, 1)];
    const shops = elementAt(answer.rows, 0);
    return Object.fromEntries(Array.from({ length: answer.leafCount }, (_, leaf): [string, unknown] =>
        [itemKeyText(elementAt(shops.items, shops.itemAt(leaf))), [customers.distinctCountAt(leaf), amounts.medianAt(leaf)?.value]]));
}

// The server's data after a batch, as it would answer it, beside the answer held with the batch folded in.
async function afterBatch(removed: readonly Sale[], added: readonly Sale[]): Promise<{ folded: PivotAnswer | undefined; fresh: PivotAnswer }> {
    const held = await new RecordPivotSource(sales, recordFields).aggregate(query);
    const kept = sales.filter(sale => !removed.includes(sale));
    return {
        folded: foldServerBatches(query, held, [{ from: held.sourceVersion, to: 'next', removed: removed.map(row), added: added.map(row) }], fields),
        fresh: await new RecordPivotSource([...kept, ...added], recordFields).aggregate(query),
    };
}

describe('ADR-0880: a server\'s Change Batch in the Tallies', () => {
    it('ADR-0880: one record of a value leaving leaves the value, and the last one takes it away', async () => {
        const one = await afterBatch([elementAt(sales, 0)], []);
        expect(figures(one.folded ?? one.fresh)).toEqual({ 'Text:North': [2, 4], 'Text:South': [0, 4] });
        expect(one.folded === undefined ? undefined : figures(one.folded)).toEqual(figures(one.fresh));
        const both = await afterBatch(sales.slice(0, 2), [{ shop: 'South', customer: 'Cy', amount: 10 }]);
        expect(both.folded === undefined ? undefined : figures(both.folded)).toEqual({ 'Text:North': [1, 3], 'Text:South': [1, 7] });
        expect(figures(both.fresh)).toEqual({ 'Text:North': [1, 3], 'Text:South': [1, 7] });
    });

    it('ADR-0880: a value lost that the leaf did not hold is asked of the server again', async () => {
        const { folded } = await afterBatch([{ shop: 'North', customer: 'Dee', amount: 1 }], []);
        expect(folded).toBeUndefined();
    });
});

describe('ADR-0880: a server\'s figures against the groups below them', () => {
    it('ADR-0880: a distinct count lies between the largest of its groups\' and their sum', () => {
        const children = [cell(3, 3, '1'), cell(3, 2, '5')];
        expect(levelMismatch(cell(6, 3, '3'), children)).toBeUndefined();
        expect(levelMismatch(cell(6, 5, '3'), children)).toBeUndefined();
        expect(levelMismatch(cell(6, 2, '3'), children)).toBe('distinctCount');
        expect(levelMismatch(cell(6, 6, '3'), children)).toBe('distinctCount');
    });

    it('ADR-0880: a median lies between the least and the greatest of its groups\'', () => {
        const children = [cell(3, 3, '1'), cell(3, 2, '5')];
        expect(levelMismatch(cell(6, 4, '1'), children)).toBeUndefined();
        expect(levelMismatch(cell(6, 4, '0.9'), children)).toBe('median');
        expect(levelMismatch(cell(6, 4, '5.1'), children)).toBe('median');
    });
});

describe('ADR-0880: the answer\'s builder', () => {
    it('ADR-0880: a leaf is given Tallies, and one that does not count its values is refused', () => {
        const builder = new PivotAnswerBuilder(query, 'v1');
        const leaf = builder.addLeaf([textItemKey('North')], 3);
        builder.setCounts(leaf, 0, 3, 0);
        builder.setCounts(leaf, 1, 3, 3);
        builder.setNumberTally(leaf, 1, [[exact('1'), 1], [exact('1.0'), 1], [exact('4'), 1]]);
        expect(() => { builder.setItemTally(leaf, 0, [[blankItemKey, 1]]); }).toThrow(TypeError);
        expect(() => { builder.setDistinctCount(leaf, 0, 2); }).toThrow('setItemTally');
        builder.setItemTally(leaf, 0, [[textItemKey('Ann'), 2]]);
        expect(() => builder.build()).toThrow("Leaf 0 of 'Customer' holds 3 values, and its Tally of Items counts 2 (ADR-0880).");
    });

    it('ADR-0880: a cell of Level Aggregates is given its figures, and one of numbers without a median is refused', () => {
        const levels = pivotQuery({ rows: ['Shop'], values: query.values, levels: { rows: [{}], columns: [] } });
        const builder = new PivotAnswerBuilder(levels, 'v1');
        const group = builder.addCell([], [], 3);
        builder.setCounts(group, 0, 3, 0);
        builder.setCounts(group, 1, 3, 3);
        expect(() => { builder.setItemTally(group, 0, [[textItemKey('Ann'), 3]]); }).toThrow('setDistinctCount');
        builder.setDistinctCount(group, 0, 2);
        expect(() => builder.build()).toThrow("Leaf 0 of 'Amount' holds 3 numbers, and carries no median (ADR-0880).");
    });
});

it('ADR-0880: a Tally two cells hold is copied by the one that adds to it, and its median is read again', () => {
    const numbering = new MetNumbering<TallyNumber>();
    const [one, nine] = [exact('1'), exact('9')];
    const leaf = new Tally(numbering).with(numbering, numbering.numberOf('1', one));
    const total = leaf.share();
    expect(medianOf(total)).toEqual(one);
    const added = total.with(numbering, numbering.numberOf('9', nine), 2);
    expect([leaf.total, added.total]).toEqual([1, 3]);
    expect([medianOf(leaf), medianOf(added)]).toEqual([one, nine]);
});
