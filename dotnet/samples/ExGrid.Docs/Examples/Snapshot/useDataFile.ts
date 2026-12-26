import { useRef, useState } from 'react';
import { GridSource, type GridColumn, type InMemoryGridSource } from '@ex-grid/core';
import { SnapshotError } from '@ex-grid/data';
import { fetchFile, readDataFile, type DataFile } from './DataFiles';
import { snapshotColumns, snapshotRows, type SnapshotLine } from './SnapshotGrid';

/** The grid of the file opened last, or the reason it was refused. */
export interface OpenedFile {
    readonly status: string;
    readonly grid?: { readonly source: InMemoryGridSource<SnapshotLine>; readonly columns: readonly GridColumn<SnapshotLine>[] };
}

/** Opens files into a grid, one after another: the one asked for last is the one shown. */
export function useDataFile(): { opened: OpenedFile; open: (file: DataFile | File) => Promise<void> } {
    const [opened, setOpened] = useState<OpenedFile>({ status: 'Open one of the files above, or one of yours. It stays in your browser.' });
    // Two files asked for one after the other may arrive the other way round.
    const latest = useRef(0);
    const open = async (file: DataFile | File): Promise<void> => {
        const turn = ++latest.current;
        const show = (next: OpenedFile): void => { if (turn === latest.current) setOpened(next); };
        try {
            const bytes = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : await fetchFile(file);
            const { snapshot, notes } = await readDataFile(file.name, bytes);
            show({
                status: `${file.name}: ${snapshot.rowCount.toLocaleString('en-US')} rows, ${String(snapshot.columns.length)} columns, ${[`${bytes.byteLength.toLocaleString('en-US')} bytes.`, ...notes].join(' ')}`,
                grid: { source: GridSource.from(snapshotRows(snapshot)), columns: snapshotColumns(snapshot) },
            });
        } catch (refused) {
            if (!(refused instanceof SnapshotError)) throw refused;
            // Whole or nothing: what could not be read, and why, in place of part of a table.
            show({ status: `${file.name}: ${refused.message}` });
        }
    };
    return { opened, open };
}
