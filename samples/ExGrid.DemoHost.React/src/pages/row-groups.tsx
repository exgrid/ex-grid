import { useCallback, useState, type ReactElement } from 'react';
import { GridSource, type GridColumn, type GridRowToggled, type RowKind } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';
import { useQuery } from '../router';

/** A line of the page: a trade, a group's own line, or a desk's subtotal. */
interface Line {
    readonly key: string;
    readonly kind: RowKind;
    readonly name: string;
    readonly desk: string;
    readonly book: string;
    readonly notional: number;
}

const desks = ['Credit', 'FX', 'Rates'];

/** 24 trades, every value computed from the line's number, so every load is the same. */
const trades = (): Line[] => Array.from({ length: 24 }, (_, i): Line => ({
    key: `t${String(i + 1)}`, kind: 'detail', name: `Trade ${String(i + 1)}`, desk: desks[i % 3] ?? '', book: i % 2 === 0 ? 'London' : 'Tokyo',
    notional: (i + 1) * 1000,
}));

const deskColumn: GridColumn<Line> = { name: 'Desk', type: 'text', value: line => line.desk, width: 110 };
const bookColumn: GridColumn<Line> = { name: 'Book', type: 'text', value: line => line.book, width: 110 };
const columns: readonly GridColumn<Line>[] = [
    { name: 'Name', type: 'text', value: line => line.name, width: 200, queryable: false },
    deskColumn,
    bookColumn,
    { name: 'Notional', type: 'number', value: line => line.notional, width: 130, format: value => String(value) },
];

const sum = (rows: readonly Line[]): number => rows.reduce((total, line) => total + line.notional, 0);
const kindOf = (line: Line): RowKind => line.kind;

/** The heights of `?tall`: a desk's row stands higher than a book's, and a subtotal between them (ADR-0870). */
const tallOf = (line: Line): number | undefined => (line.kind === 'group' ? (line.key.includes('/') ? 36 : 52) : line.kind === 'total' ? 40 : undefined);

/** Row groups (ADR-0710): the source groups, the grid draws the toggles, and the page answers a press. `?tall` gives the
 * groups' rows heights of their own. */
export function RowGroupsPage(): ReactElement {
    const tall = useQuery('tall') !== undefined;
    const [source] = useState(() => GridSource.from<Line>(trades(), {
        rowKey: line => line.key,
        ...(tall ? { rowHeightOf: tallOf } : {}),
        grouping: {
            by: [deskColumn, bookColumn],
            groupRow: group => ({
                key: `g:${group.path.join('/')}`, kind: 'group', name: String(group.value), desk: '', book: '', notional: sum(group.rows),
            }),
            subtotalRow: group => (group.level > 0 ? undefined : {
                key: `s:${group.path.join('/')}`, kind: 'total', name: `Total ${String(group.value)}`, desk: '', book: '', notional: sum(group.rows),
            }),
            openLevels: 1,
        },
    }));
    const [by, setBy] = useState<readonly string[]>(['Desk', 'Book']);
    const onGroupedByChanged = useCallback((names: readonly string[]) => {
        source.groups.setBy(columns.filter(column => names.includes(column.name)).sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name)));
        setBy(names);
    }, [source]);
    const [heard, setHeard] = useState<readonly string[]>([]);
    const onRowToggled = useCallback(({ row, open }: GridRowToggled<Line>) => {
        setHeard(before => [...before, `${row.name} ${open ? 'open' : 'closed'}`]);
        source.groups.setOpen(row, open);
    }, [source]);

    return (
        <>
            <DemoNav route="row-groups" />
            <h1>Row groups</h1>
            <p>
                Twenty-four trades the source gathers by desk and book, with a subtotal after each desk (ADR-0710). A press on a row&apos;s
                toggle, or Space on its cell, is said below and answered by the page, which opens or closes the group in its source.
                The Group Panel above the header holds the columns grouped by (ADR-0862).
            </p>
            <p><span id="row-toggled" role="status">Toggled: {heard.length === 0 ? 'none' : heard.join('; ')}</span></p>
            <ExGrid source={source} columns={columns} showGroupPanel groupedBy={by} onGroupedByChanged={onGroupedByChanged} rowKind={kindOf} rowToggleColumn="Name" rowOpen={source.groups.isOpen} rowDepth={source.groups.depthOf} onRowToggled={onRowToggled}
                rowHeight={28} viewportHeight={400} viewportWidth={600} />
        </>
    );
}
