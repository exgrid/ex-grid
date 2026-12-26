import { readArrowSnapshot, SnapshotError, type Snapshot } from '@ex-grid/data';

/** A file to open, and the line that wrote it. */
export interface DataFile {
    readonly name: string;
    readonly writtenBy: string;
}

// They are this site's own. An application's come from its server, or from the user.
export const files: readonly DataFile[] = [
    { name: 'trades.feather', writtenBy: "pandas: frame.to_feather('trades.feather'), packed with LZ4" },
    { name: 'trades.arrow', writtenBy: "Polars: frame.write_ipc('trades.arrow', compression='zstd')" },
];

/** What a file's name ends in, which file inputs filter by too. */
export const accepted = '.feather,.arrow,.arrows';

/** Reads a file whole into a Snapshot, by what its name ends in, or refuses it whole with a SnapshotError. */
export async function readDataFile(name: string, bytes: Uint8Array): Promise<Snapshot> {
    const ending = name.slice(name.lastIndexOf('.')).toLowerCase();
    switch (ending) {
        // Packed with LZ4 or ZSTD or not packed: the file says so itself.
        case '.feather':
        case '.arrow':
        case '.arrows':
            return await readArrowSnapshot(bytes);
        default:
            throw new SnapshotError(`This page opens ${accepted}, and not ${ending}.`);
    }
}

/** One of the page's own files, as its bytes. */
export async function fetchFile(file: DataFile): Promise<Uint8Array> {
    const response = await fetch(`../files/${file.name}`);
    if (!response.ok) throw new Error(`${file.name} was answered with ${String(response.status)}.`);
    return new Uint8Array(await response.arrayBuffer());
}
