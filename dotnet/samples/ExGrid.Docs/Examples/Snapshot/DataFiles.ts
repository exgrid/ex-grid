import {
    readArrowSnapshot, readCsvSnapshot, readJsonSnapshot, readParquetSnapshot, SnapshotError, suggestCsvSchema, type JsonTableColumn,
    type Snapshot,
} from '@ex-grid/data';

/** A file to open, and the line that wrote it. */
export interface DataFile {
    readonly name: string;
    readonly writtenBy: string;
}

// They are this site's own. An application's come from its server, or from the user.
export const files: readonly DataFile[] = [
    { name: 'trades.feather', writtenBy: "pandas: frame.to_feather('trades.feather'), packed with LZ4" },
    { name: 'trades.arrow', writtenBy: "Polars: frame.write_ipc('trades.arrow', compression='zstd')" },
    { name: 'trades.parquet', writtenBy: "pandas: frame.to_parquet('trades.parquet'), packed with Snappy" },
    { name: 'trades.csv.gz', writtenBy: "pandas: frame.to_csv('trades.csv.gz', index=False), packed with gzip" },
    { name: 'trades-report.txt', writtenBy: 'Excel: Save As, Unicode Text, from a report with its title above the table' },
    { name: 'trades.ndjson', writtenBy: "Polars: frame.write_ndjson('trades.ndjson'), an object on each line" },
    { name: 'trades.json', writtenBy: 'Python: json.dump(frame.to_dict(as_series=False), file, default=str), a list for each column' },
];

// JSON names its columns and not their kinds, so an application declares them.
const trades: readonly JsonTableColumn[] = [
    { name: 'Trade', kind: 'integer' },
    { name: 'Desk', kind: 'text' },
    { name: 'Instrument', kind: 'text' },
    { name: 'Traded', kind: 'date' },
    { name: 'Notional', kind: 'decimal' },
    { name: 'Price', kind: 'decimal' },
    { name: 'Confirmed', kind: 'boolean' },
];

/** What was read, and what about it a user should confirm. */
export interface ReadFile {
    readonly snapshot: Snapshot;
    readonly notes: readonly string[];
}

/** What a file's name ends in, which file inputs filter by too. */
export const accepted = '.feather,.arrow,.arrows,.parquet,.csv,.tsv,.txt,.ndjson,.jsonl,.json,.gz';

/** Reads a file whole into a Snapshot, by what its name ends in, or refuses it whole with a SnapshotError. */
export async function readDataFile(name: string, bytes: Uint8Array): Promise<ReadFile> {
    // A file packed with gzip has two endings, and is unpacked by what reads it.
    const plain = name.toLowerCase().replace(/\.gz$/, '');
    const ending = plain.slice(plain.lastIndexOf('.'));
    switch (ending) {
        // Packed with LZ4 or ZSTD or not packed: the file says so itself.
        case '.feather':
        case '.arrow':
        case '.arrows':
            return { snapshot: await readArrowSnapshot(bytes), notes: [] };
        // It says its columns and their types itself too.
        case '.parquet':
            return { snapshot: await readParquetSnapshot(bytes), notes: [] };
        case '.csv':
        case '.tsv':
        case '.txt':
            return await readCsv(bytes);
        case '.ndjson':
        case '.jsonl':
            return { snapshot: await readJsonSnapshot({ layout: 'lines', columns: trades }, bytes), notes: [] };
        case '.json':
            return { snapshot: await readJsonSnapshot({ layout: 'columns', columns: trades }, bytes), notes: [] };
        default:
            throw new SnapshotError(`This page opens ${accepted}, and not ${ending}.`);
    }
}

/** Reads a CSV nobody has described, under the Schema suggested for it. An application shows the notes first, and reads the file
 * once its user has confirmed them. */
async function readCsv(bytes: Uint8Array): Promise<ReadFile> {
    const { schema, marks, columns } = await suggestCsvSchema(bytes);
    return {
        snapshot: await readCsvSnapshot(schema, bytes),
        notes: [...marks.map(mark => mark.note), ...columns.flatMap(({ column, marks: own }) => own.map(mark => `${column.name}: ${mark.note}`))],
    };
}

/** One of the page's own files, as its bytes. */
export async function fetchFile(file: DataFile): Promise<Uint8Array> {
    const response = await fetch(`../files/${file.name}`);
    if (!response.ok) throw new Error(`${file.name} was answered with ${String(response.status)}.`);
    return new Uint8Array(await response.arrayBuffer());
}
