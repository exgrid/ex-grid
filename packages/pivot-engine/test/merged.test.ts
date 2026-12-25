// Some leaves of an answer merged into one set of records (ADR-0762, ADR-0066): what is read of them is what the records
// themselves give, whatever the Aggregation. dotnet/tests/ExPivot.Engine.Tests/MergedLeavesTests.cs is C#'s.
import { describe, expect, it } from 'vitest';
import { aggregatePartsOf, AggregateAccumulator, aggregations, createSnapshot, decimalFromText } from '@ex-grid/data';
import { createPivotLayout, createPivotValueField, PivotAnswer, PivotRefusals, pivotQuery, queryForLayout, SnapshotPivotSource } from '../src/index';

const records = ([[1, '0.1'], [1, '0.2'], [2, '300.25'], [2, null], [2, '-400'], [3, '7'], [3, '7'], [4, '12345678901234567890.25']] as const)
    .map(([day, pnl]) => ({ day, pnl: pnl === null ? null : decimalFromText(pnl) }));
const trades = createSnapshot({
    columns: [{ name: 'day', kind: 'double', values: records.map(({ day }) => day) }, { name: 'pnl', kind: 'decimal', values: records.map(({ pnl }) => pnl) }],
});
const source = new SnapshotPivotSource(trades);

describe('some leaves of an answer merged (ADR-0762)', () => {
    it.each(aggregations)('reads %s as the records the leaves hold give it, and counts them', async aggregation => {
        const query = queryForLayout(createPivotLayout({ rows: [{ field: 'day' }], values: [createPivotValueField({ field: 'pnl', aggregation })] }));
        const answer = await source.aggregate(query);
        for (const [from, to] of [[1, 2], [2, 3], [2, 2], [1, 4], [5, 9]] as const) {
            const leaves = Array.from({ length: answer.leafCount }, (_, leaf) => leaf).filter(leaf => {
                const item = answer.rows[0]?.items[answer.rows[0].itemAt(leaf)];
                return Number(item?.value) >= from && Number(item?.value) <= to;
            });
            const rows = new AggregateAccumulator(aggregatePartsOf(aggregation));
            const kept = records.filter(({ day }) => day >= from && day <= to);
            for (const { pnl } of kept) if (pnl !== null) rows.addExact(pnl);

            const total = answer.merged(query, leaves);
            expect(total.recordCount).toBe(kept.length);
            const [merged, direct] = [total.read(0, aggregation), rows.read(aggregation)];
            // A variance merged of two is the one of their records but for the last bits of a double (Chan's merge, ADR-0060).
            if (merged.kind !== 'number' || direct.kind !== 'number' || merged.exact !== undefined) expect(merged).toEqual(direct);
            else expect(merged.number / direct.number).toBeCloseTo(1, 12);
        }
    });

    it('reads the two only a pivot computes, Distinct Count and Median, off every value of the leaves (ADR-0880)', async () => {
        const values = (['distinctCount', 'median'] as const).map(aggregation => createPivotValueField({ field: 'pnl', aggregation }));
        const query = queryForLayout(createPivotLayout({ rows: [{ field: 'day' }], values }));
        const answer = await source.aggregate(query);
        const total = answer.merged(query, Array.from({ length: answer.leafCount }, (_, leaf) => leaf));
        // 0.1, 0.2, 300.25, -400, 7, 7 and the largest: six of them different, and 7 in the middle.
        expect(total.read(0, 'distinctCount')).toMatchObject({ kind: 'number', number: 6 });
        expect(total.read(0, 'median')).toMatchObject({ kind: 'number', number: 7 });
    });

    it('refuses an answer to another question, a refusal, and a field in Values the question has not', async () => {
        const query = pivotQuery({ rows: [{ field: 'day' }], values: [{ field: 'pnl', parts: ['sum'] }] });
        const answer = await source.aggregate(query);
        const refused = PivotAnswer.refused(PivotRefusals.tooManyLeaves(200_000));

        expect(() => answer.merged(pivotQuery({ values: [{ field: 'pnl', parts: ['sum'] }] }), [])).toThrow('The answer does not answer the question:');
        expect(() => refused.merged(query, [])).toThrow('The answer does not answer the question: the source refused: This layout needs more than 200,000 cells. (ADR-0066).');
        expect(() => answer.merged(query, [0]).read(1, 'sum')).toThrow(RangeError);
        expect(() => answer.merged(query, [0]).read(0, 'max')).toThrow('max reads a part this field was not aggregated with');
    });
});
