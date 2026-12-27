import { answerChartSpec, snapshotChartData, type ChartSpecAnswer } from '@ex-grid/chart';
import { readCsvSnapshot, SnapshotError, type CsvSchema } from '@ex-grid/data';

/** A file as a user would choose one with an `<input type="file">`: sample yields in percent, with no 2-year on the 17th. */
export const yieldsCsv = `Day,2Y,10Y
2026-12-14,3.512,3.944
2026-12-15,3.498,3.951
2026-12-16,3.527,3.987
2026-12-17,,4.012
2026-12-18,3.561,4.034
2026-12-21,3.549,4.021
2026-12-22,3.534,3.998
2026-12-23,3.518,3.976
2026-12-24,3.522,3.981
`;

// The columns this application knows, declared: nothing is guessed.
const schema: CsvSchema = {
    columns: [
        { name: 'Day', kind: 'date' },
        { name: '2Y', kind: 'decimal' },
        { name: '10Y', kind: 'decimal' },
    ],
};

// As an AI writes it: the file is named by its Data Handle, and the spec holds none of its numbers.
const spec = JSON.stringify({
    version: 1,
    axis: { values: 'dates', title: 'Day' },
    series: [
        { id: '2y', name: '2-year', kind: 'level', data: 'yields', x: 'Day', y: '2Y', fromZero: false },
        { id: '10y', name: '10-year', kind: 'level', data: 'yields', x: 'Day', y: '10Y', fromZero: false },
    ],
});

export const size = { width: 720, height: 300 };

/** The chart of a file, or why the file or the spec was refused. */
export async function drawYields(csv: string): Promise<Pick<ChartSpecAnswer, 'text' | 'reading'>> {
    try {
        const snapshot = await readCsvSnapshot(schema, new TextEncoder().encode(csv));
        // The Snapshot is the spec's table as it is: its dates need no conversion.
        const table = snapshotChartData(snapshot);
        return answerChartSpec(spec, handle => (handle === 'yields' ? table : undefined), size);
    } catch (refused) {
        if (!(refused instanceof SnapshotError)) throw refused;
        return { text: refused.message, reading: undefined };
    }
}
