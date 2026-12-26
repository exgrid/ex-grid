import type { CSSProperties, ReactElement } from 'react';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';

/** A position, in the order the page holds them: by desk, then by book. */
interface Position {
    readonly id: number;
    readonly desk: string;
    readonly book: string;
    readonly instrument: string;
    readonly delta: number;
}

const desks = ['Credit', 'Equities', 'FX', 'Rates'] as const;
const books = ['Core', 'Flow', 'Hedge'] as const;

/** Four desks of 300 positions, three books of each a hundred, so a run is taller than the Viewport. */
const positions = desks.flatMap((desk, d) => books.flatMap((book, b) => Array.from({ length: 100 }, (_, at): Position => {
    const id = d * 300 + b * 100 + at;
    return { id, desk, book, instrument: `Instrument ${String(id + 1)}`, delta: ((id * 7919) % 2001) - 1000 };
})));

// Held once, never rebuilt per render: a new array would paint every row again (ADR-0003).
const columns: readonly GridColumn<Position>[] = Object.freeze([
    { name: 'Desk', type: 'text', value: (p: Position) => p.desk, width: 110, repeatedValues: 'once' },
    { name: 'Book', type: 'text', value: (p: Position) => p.book, width: 110, repeatedValues: 'once' },
    { name: 'Instrument', type: 'text', value: (p: Position) => p.instrument, width: 150 },
    { name: 'Delta', type: 'number', value: (p: Position) => p.delta, width: 110 },
] satisfies GridColumn<Position>[]);

// A grid paints no rule between its rows until it is given a colour for one (ADR-0029).
const ruled: CSSProperties & Readonly<Record<`--ex-${string}`, string>> = { '--ex-row-rule-color': '#c8c8c8' };

const source = GridSource.from(positions, { rowKey: p => p.id });

/** Repeated values shown once (ADR-0878), over Row Stripes, with the first of the two columns pinned. */
export function RepeatedValuesPage(): ReactElement {
    return (
        <>
            <DemoNav route="repeated-values" />
            <h1>Repeated values shown once</h1>
            <p>
                Twelve hundred positions by desk and book. Both columns show a value that goes on down the rows once, in the first row
                in sight, and every row still holds it: select and copy one from the middle (ADR-0878).
            </p>
            <div style={ruled}>
                <ExGrid source={source} columns={columns} rowHeadings={at => String(at + 1)} pinnedColumnCount={1} stripeRows viewportHeight={320} viewportWidth={620} />
            </div>
        </>
    );
}
