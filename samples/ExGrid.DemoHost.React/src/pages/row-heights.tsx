import { useState, type ReactElement } from 'react';
import { GridSource, type GridColumn, type GridRowHeightChange, type InMemoryGridSource } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';

/** A line of the page's list: its number, and the height it is given, written out so that a picture can be read. */
interface Line {
    readonly id: number;
    readonly stands: string;
    readonly notional: number;
}

const total = 400_000;
const rowHeight = 28;

/** The heights the lines are given, seven by seven; `undefined` leaves a line at the grid's. Four hundred thousand of them
 * are taller than a browser lays out, so the scroll height is compressed too (ADR-0053). */
const pattern: readonly (number | undefined)[] = [undefined, 48, 12.5, 160, undefined, 72, 300];

/** The lines raised by the button stand above every line a test looks at. */
const raised = 1000;

interface Lines {
    readonly source: InMemoryGridSource<Line>;
    readonly raise: () => void;
    readonly setHeight: (change: GridRowHeightChange) => void;
}

function lines(): Lines {
    let taller = false;
    // The heights the user gave, by line, over the pattern's (ADR-0871).
    const given = new Map<number, number>();
    const source = GridSource.from(
        Array.from({ length: total }, (_, at): Line => ({ id: at, stands: `${String(pattern[at % pattern.length] ?? rowHeight)} px`, notional: 1_000_000 + ((at * 7919) % 50) * 250_000 })),
        { rowHeightOf: line => given.get(line.id) ?? (taller && line.id < raised ? 90 : pattern[line.id % pattern.length]) });
    return {
        source,
        raise: () => {
            taller = true;
            source.rowHeightsChanged();
        },
        // The page never sorts, so a row's position is its line's number.
        setHeight: ({ rows, heightPx }) => {
            for (const { start, count } of rows) {
                for (let line = start; line < start + count; line++) {
                    if (heightPx === undefined) given.delete(line);
                    else given.set(line, heightPx);
                }
            }
            source.rowHeightsChanged();
        },
    };
}

// Held once, never rebuilt per render: a new array would paint every row again (ADR-0003).
const columns: readonly GridColumn<Line>[] = Object.freeze([
    { name: 'Line', type: 'number', value: (l: Line) => l.id, width: 90 },
    { name: 'Stands', type: 'text', value: (l: Line) => l.stands, width: 120 },
    { name: 'Notional', type: 'number', value: (l: Line) => l.notional, width: 150, format: (value: unknown) => (typeof value === 'number' ? value.toLocaleString('en-US') : String(value)) },
] satisfies GridColumn<Line>[]);

/** Rows of their own height (ADR-0870): four hundred thousand lines whose heights repeat seven by seven. */
export function RowHeightsPage(): ReactElement {
    const [{ source, raise, setHeight }] = useState(lines);
    return (
        <>
            <DemoNav route="row-heights" />
            <h1>Rows of their own height</h1>
            <p>
                Four hundred thousand lines, each at the height its Stands column names, from 12.5 to 300 pixels. The source names
                the heights, and the grid adds them up to place the rows, the selection and the scroll bar (ADR-0870). Drag a row
                heading's lower edge and the row takes the height you leave it at; double-click the edge and it takes its own back
                (ADR-0871).
            </p>
            <p className="demo-status">
                <button id="raise" type="button" onClick={raise}>Make the first thousand lines 90 px</button>
            </p>
            <ExGrid source={source} columns={columns} rowHeadings={at => String(at + 1)} onRowHeightChanged={setHeight} rowHeight={rowHeight} viewportHeight={400} viewportWidth={520} />
        </>
    );
}
