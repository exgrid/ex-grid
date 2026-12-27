// Runs the shared cases of a Snapshot read as a Chart Spec's table (ADR-0322) against snapshotChartData; xUnit runs the same
// file against ExChart's SnapshotChartData (dotnet/tests/ExChart.Components/Cases/SnapshotChartCaseTests.cs).
// tests/cases/README.md says what it holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCsvSnapshot, type SnapshotDecimal, type SnapshotKind } from '@ex-grid/data';
import { describe, expect, it } from 'vitest';
import { snapshotChartData, type SnapshotChartData } from '../src/snapshot-chart-data';
import { answerChartSpec } from '../src/spec-answer';

interface SnapshotCase {
    readonly name: string;
    readonly schema: { readonly columns: readonly { readonly name: string; readonly kind: SnapshotKind }[] };
    readonly csv: string;
    readonly table?: {
        readonly version: string;
        readonly columns: readonly string[];
        readonly rows: number;
        readonly values: Readonly<Record<string, readonly unknown[]>>;
    };
    readonly spec?: string;
    readonly answer?: { readonly accepted: boolean; readonly text: string };
}

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/chart-snapshot/snapshot.json');
const { kind, cases } = JSON.parse(fs.readFileSync(file, 'utf8')) as { readonly kind: string; readonly cases: readonly SnapshotCase[] };

function tableOf(entry: SnapshotCase): Promise<SnapshotChartData> {
    return readCsvSnapshot(entry.schema, new TextEncoder().encode(entry.csv)).then(snapshotChartData);
}

function isDecimal(value: object): value is SnapshotDecimal {
    return 'mantissa' in value && 'scale' in value;
}

/** A value as a case writes it: a decimal without the zeros its scale keeps, a whole number as text, a date as its ISO text. */
function written(value: unknown): unknown {
    if (typeof value === 'bigint') return value.toString();
    if (typeof value !== 'object' || value === null) return value;
    if (isDecimal(value)) {
        const digits = value.mantissa.toString().padStart(value.scale + 1, '0');
        return value.scale === 0 ? digits : `${digits.slice(0, -value.scale)}.${digits.slice(-value.scale)}`.replace(/\.?0+$/, '');
    }
    expect(Object.prototype.toString.call(value)).toBe('[object Temporal.PlainDateTime]');
    return (value as { toString(): string }).toString().replace(/T00:00:00$/, '');
}

describe('chart-snapshot/snapshot.json', () => {
    it('is of the kind this runner reads', () => {
        expect(kind).toBe('chartSnapshot');
        expect(cases.length).toBeGreaterThan(0);
    });
    for (const entry of cases) {
        it(entry.name, async () => {
            expect.hasAssertions();
            const data = await tableOf(entry);
            if (entry.table !== undefined) {
                expect(data.version.toString()).toBe(entry.table.version);
                expect(data.columns).toEqual(entry.table.columns);
                expect(data.rowCount).toBe(entry.table.rows);
                for (const [name, values] of Object.entries(entry.table.values)) {
                    expect(values.map((_, row) => written(data.value(name, row)))).toEqual(values);
                }
                return;
            }
            if (entry.spec === undefined || entry.answer === undefined) throw new Error(`"${entry.name}" holds neither a table nor a spec with its answer.`);
            const { accepted, text } = answerChartSpec(entry.spec, handle => (handle === 'rates' ? data : undefined));
            expect({ accepted, text }).toEqual(entry.answer);
        });
    }
});

describe('snapshotChartData', () => {
    const [first] = cases;
    if (first === undefined) throw new Error('chart-snapshot/snapshot.json holds no case.');

    it('ADR-0322: a column the Snapshot does not have, and a row past its last, are refused', async () => {
        const data = await tableOf(first);
        expect(() => data.value('Spread', 0)).toThrow(RangeError);
        expect(() => data.value('Day', data.rowCount)).toThrow(RangeError);
        expect(() => data.value('Rate', -1)).toThrow(RangeError);
    });

    it('ADR-0350: a date needs no global Temporal, which Node.js 22 does not have', async () => {
        const data = await tableOf(first);
        const held = Object.getOwnPropertyDescriptor(globalThis, 'Temporal');
        Reflect.deleteProperty(globalThis, 'Temporal');
        try {
            expect('Temporal' in globalThis).toBe(false);
            expect(written(data.value('Day', 0))).toBe('2026-12-24');
        } finally {
            if (held !== undefined) Object.defineProperty(globalThis, 'Temporal', held);
        }
    });
});
