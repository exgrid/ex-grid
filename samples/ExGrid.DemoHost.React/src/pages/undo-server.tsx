import { useCallback, useState, type ReactElement } from 'react';
import {
    applyQuery, GridSource, GridUndoStack, type FetchingGridSource, type GridColumn, type GridEditIntent, type GridPage, type GridQuery,
    type GridRestoredPage, type GridStepDirection,
} from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';
import { useFetchingSource } from '../use-fetching-source';

const total = 20_000;
const delayMs = 100;

interface ServerLine {
    readonly id: number;
    readonly quantity: number;
}

interface LineWrite {
    readonly id: number;
    readonly from: number;
    readonly to: number;
}

const columns: readonly GridColumn<ServerLine>[] = Object.freeze([
    { name: 'Id', type: 'number', value: (l: ServerLine) => l.id, width: 90 },
    { name: 'Quantity', type: 'number', value: (l: ServerLine) => l.quantity, width: 130, editable: true },
] satisfies GridColumn<ServerLine>[]);

function later(signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, delayMs);
        signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason instanceof Error ? signal.reason : new Error('The fetch was called off.'));
        }, { once: true });
    });
}

/** 20,000 lines in the order of their quantities, line n of 10n, as UndoServer.razor's: a line written in moves to where its
 * quantity belongs, and only this class knows where that is. */
class LineServer {
    #lines: readonly ServerLine[] = Array.from({ length: total }, (_, at) => ({ id: at + 1, quantity: 10 * (at + 1) }));
    #writes = 0;

    readonly page = async (query: GridQuery, signal: AbortSignal): Promise<GridPage<ServerLine>> => {
        await later(signal);
        const rows = this.#result(query);
        const start = Math.min(query.range.start, rows.length);
        return { rows: rows.slice(start, start + query.range.count), start, totalCount: rows.length, orderToken: String(this.#writes) };
    };

    async pageAfter(id: number, query: GridQuery, signal: AbortSignal): Promise<GridRestoredPage<ServerLine>> {
        const page = await this.page(query, signal);
        const start = this.#result(query).findIndex(line => line.id === id);
        return { ...page, restored: { runs: start < 0 ? [] : [{ start, count: 1, columns: ['Quantity'] }], hidden: start < 0 } };
    }

    async write(id: number, quantity: number): Promise<void> {
        await later();
        this.#lines = this.#lines.map(line => (line.id === id ? { id, quantity } : line))
            .sort((one, other) => one.quantity - other.quantity || one.id - other.id);
        this.#writes += 1;
    }

    #result(query: GridQuery): readonly ServerLine[] {
        return applyQuery(this.#lines, columns, query.filter, query.sorts);
    }
}

/** The page /undo-server of the Blazor hosts: a history over a source that fetches (ADR-0790 section 8). */
export function UndoServer(): ReactElement | null {
    const [{ server, history }] = useState(() => ({ server: new LineServer(), history: new GridUndoStack() }));
    const source = useFetchingSource(() => GridSource.fetch(server.page, { rowKey: line => line.id }), [server]);
    return source === undefined ? null : <UndoServerPage server={server} history={history} source={source} />;
}

function UndoServerPage({ server, history, source }: {
    readonly server: LineServer; readonly history: GridUndoStack; readonly source: FetchingGridSource<ServerLine>;
}): ReactElement {
    const [written, setWritten] = useState('—');

    const onEdit = useCallback(async (edit: GridEditIntent<ServerLine>): Promise<void> => {
        if (!/^\d+$/u.test(edit.value)) {
            edit.refuse(`'${edit.value}' is not a quantity.`);
            return;
        }
        const write: LineWrite = { id: edit.row.id, from: edit.row.quantity, to: Number(edit.value) };
        const step = async (direction: GridStepDirection, quantity: number): Promise<void> => {
            await server.write(write.id, quantity);
            await source.readRestored(direction, (query, signal) => server.pageAfter(write.id, query, signal));
        };
        await server.write(write.id, write.to);
        history.record({ undo: () => step('undo', write.from), redo: () => step('redo', write.to) });
        setWritten(`line ${String(write.id)} from ${String(write.from)} to ${String(write.to)}`);
        await source.readAgain([write.id]);
    }, [server, history, source]);

    return (
        <>
            <DemoNav route="undo-server" />
            <h1>Undo over a server</h1>
            <p>
                Twenty thousand lines a server holds in the order of their quantities, one Window at a time (ADR-0790 section 8).
                A quantity typed in moves its line to where it belongs. Ctrl+Z and Ctrl+Y ask the server, which says
                where the line went, and the grid goes there.
            </p>
            <p className="demo-status">
                <span id="written">Written: {written}</span>
            </p>
            <ExGrid source={source} columns={columns} history={history} onEdit={onEdit}
                {...(source.cellChangedAt === undefined ? {} : { cellChangedAt: source.cellChangedAt })} rowHeight={28} viewportHeight={340} viewportWidth={420} />
        </>
    );
}
