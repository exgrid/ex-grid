import { readArrowSnapshot, readCsvSnapshot, SnapshotError, suggestCsvSchema, type Snapshot } from '@ex-grid/data';

/** A file to open, and the line that wrote it. */
export interface DataFile {
    readonly name: string;
    readonly writtenBy: string;
}

// They are this site's own. An application's come from its server, or from the user.
export const files: readonly DataFile[] = [
    { name: 'trades.feather', writtenBy: "pandas: frame.to_feather('trades.feather'), packed with LZ4" },
    { name: 'trades.arrow', writtenBy: "Polars: frame.write_ipc('trades.arrow', compression='zstd')" },
    { name: 'trades.csv.gz', writtenBy: "pandas: frame.to_csv('trades.csv.gz', index=False), packed with gzip" },
    { name: 'trades-report.txt', writtenBy: 'Excel: Save As, Unicode Text, from a report with its title above the table' },
];

/** What was read, and what about it a user should confirm. */
export interface ReadFile {
    readonly snapshot: Snapshot;
    readonly notes: readonly string[];
}

/** What a file's name ends in, which file inputs filter by too. */
export const accepted = '.feather,.arrow,.arrows,.csv,.tsv,.txt,.gz';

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
        case '.csv':
        case '.tsv':
        case '.txt':
            return await readCsv(bytes);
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
