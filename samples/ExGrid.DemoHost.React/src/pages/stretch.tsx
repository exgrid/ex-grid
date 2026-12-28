import { useCallback, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ChartDefinition } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import type { GridColumn } from '@ex-grid/core';
import { ExGrid } from '@ex-grid/react';
import { DemoNav } from '../demo-nav';
import { tradeColumns, tradeWindow, type DemoTrade } from '../demo-data';
import { useQuery } from '../router';

// Held once, never rebuilt per render (ADR-0003): DemoData.Window(500, seed: 3), as the Blazor page holds it.
const rows = tradeWindow(500, 3);

/** One grid over the page's rows that stretches on both axes (ADR-0028). */
function Stretched(): ReactElement {
    return <ExGrid columns={tradeColumns} rows={rows} rowHeight={24} viewportHeight="stretch" viewportWidth="stretch"
        temporal={Temporal} />;
}

// The window-box grid's columns, as the Blazor page's: Trader cannot be sorted or filtered, so its menu is the commands
// alone, of which Hide is enabled (KB-30).
const windowColumns: readonly GridColumn<DemoTrade>[] = Object.freeze(tradeColumns.map(column =>
    (column.name === 'Trader' ? { ...column, queryable: false } : column)));

/** The grid whose box follows the window; the page hides nothing, and says which column a Hide asked for. */
function WindowBox(): ReactElement {
    const [hidden, setHidden] = useState('none');
    const onColumnHidden = useCallback((column: string) => { setHidden(column); }, []);
    return (
        <>
            <p><span id="hidden-status">Hidden: {hidden}</span></p>
            {/* The box follows the window's height, so a resize is a change of Viewport. */}
            <section id="window-box" style={{ height: 'calc(100vh - 220px)', minHeight: 0 }}>
                <ExGrid columns={windowColumns} rows={rows} rowHeight={24} viewportHeight="stretch" viewportWidth="stretch"
                    temporal={Temporal} onColumnHidden={onColumnHidden} />
            </section>
        </>
    );
}

/** A grid as tall as its rows, up to 300 pixels (ADR-1021), in a box too narrow for its columns or wide enough. */
function RowsBox(): ReactElement {
    const [count, setCount] = useState(4);
    const [narrow, setNarrow] = useState(false);
    return (
        <>
            <p>
                {[1, 4, 9, 500].map(rowCount => <button key={rowCount} type="button" onClick={() => { setCount(rowCount); }}>{rowCount} rows</button>)}
                <button type="button" onClick={() => { setNarrow(!narrow); }}>{narrow ? 'Widen' : 'Narrow'}</button>
            </p>
            <section id="rows-box" style={{ width: narrow ? 320 : 1100 }}>
                <ExGrid columns={tradeColumns} rows={firstRows(count)} rowHeight={24} viewportHeight={{ rowsUpTo: 300 }} viewportWidth="stretch" temporal={Temporal} />
            </section>
            <p id="under-the-rows">What stands under the grid</p>
        </>
    );
}

// Each made once: a new list on every render would be another result.
const held = new Map<number, readonly DemoTrade[]>();
function firstRows(count: number): readonly DemoTrade[] {
    const given = held.get(count) ?? rows.slice(0, count);
    held.set(count, given);
    return given;
}

// Four columns of 150 pixels: as wide together as the Viewport they stand in below.
const exactColumns: readonly GridColumn<DemoTrade>[] = Object.freeze(
    tradeColumns.filter(({ name }) => name !== 'TradeDate').map(column => ({ ...column, width: 150 })));

/** A grid whose declared Viewport is exactly its header, its rows and its columns (ADR-0028), so whatever reaches a pixel past
 * its last row or column would scroll it: whole, a page at a time (ADR-0015), with a fill handle (ADR-0050), and with a
 * Pinned Column at the left or the right edge (ADR-0004, ADR-0857). */
function ExactBox(): ReactElement {
    const [paged, setPaged] = useState(false);
    const [filled, setFilled] = useState(false);
    const [pinned, setPinned] = useState<'left' | 'right'>();
    return (
        <>
            <p>
                <button type="button" onClick={() => { setPaged(!paged); }}>{paged ? 'One page' : 'Pages'}</button>
                <button type="button" onClick={() => { setFilled(!filled); }}>{filled ? 'No fill handle' : 'Fill handle'}</button>
                <button type="button" onClick={() => { setPinned('left'); }}>Pin the first column</button>
                <button type="button" onClick={() => { setPinned('right'); }}>Pin the last column</button>
            </p>
            <section id="exact-box">
                <ExGrid columns={exactColumns} rows={firstRows(paged ? 9 : 4)} rowHeight={24} headerHeight={24} viewportHeight={5 * 24} viewportWidth={600}
                    {...(paged ? { pageSize: 4 } : {})} pinnedColumnCount={pinned === 'left' ? 1 : 0} pinnedTrailingColumnCount={pinned === 'right' ? 1 : 0} showFillHandle={filled} temporal={Temporal} />
            </section>
        </>
    );
}

const levels = new ChartDefinition({
    axis: { values: 'numbers', title: 'Day' },
    series: [{ id: 'npv', name: 'NPV', kind: 'level', points: Array.from({ length: 200 }, (_, x) => ({ x, y: Math.round(1000 * Math.sin(x / 17)) / 10 })) }],
});

/** Charts as wide as their parents (ADR-1022): two tracks that share the page, an item beside a panel that opens, one in a tab nobody has opened, and
 * one in a box as wide as its contents, which has no width to give until it is given one. */
function ChartBoxes(): ReactElement {
    const [panel, setPanel] = useState(false);
    const [tab, setTab] = useState(false);
    const [roomy, setRoomy] = useState(false);
    const [without, setWithout] = useState<readonly string[]>([]);
    return (
        <>
            <p>
                <button type="button" onClick={() => { setPanel(!panel); }}>{panel ? 'Close panel' : 'Open panel'}</button>
                <button type="button" onClick={() => { setTab(!tab); }}>{tab ? 'Hide tab' : 'Show tab'}</button>
            </p>
            <section id="chart-tracks" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 16 }}>
                <ExChart definition={levels} title="Two shares" width="stretch" height={220} />
                <ExChart definition={levels} title="One share" width="stretch" height={220} />
            </section>
            <p id="under-the-charts">What stands under the charts</p>
            <section id="chart-flex" style={{ display: 'flex' }}>
                <ExChart definition={levels} title="Beside a panel" width="stretch" height={220} />
                {panel ? <aside style={{ flex: '0 0 300px' }}>The panel</aside> : null}
            </section>
            <section id="chart-tab" style={{ display: tab ? 'block' : 'none', width: 480 }}>
                <ExChart definition={levels} title="In a tab" width="stretch" height={220} onParentWithoutWidth={() => { setWithout(heard => [...heard, 'In a tab']); }} />
            </section>
            <section id="chart-inline" style={{ display: roomy ? 'block' : 'inline-block' }}>
                <ExChart definition={levels} title="In an inline block" width="stretch" height={220} onParentWithoutWidth={() => { setWithout(heard => [...heard, 'In an inline block']); }} />
            </section>
            <p>
                <button type="button" onClick={() => { setRoomy(true); }}>Give it a width</button>{' '}
                No width to give: <output id="charts-without-width">{without.join(', ')}</output>
            </p>
        </>
    );
}

/** The page /stretch of the Blazor hosts: a Viewport that takes its parent's box. The Material paper's two grids
 * are the Wrapper's (ADR-0030), and join with `@ex-grid/mui`. The Blazor page's sort line reads a grid that sorts
 * and does not filter, which a grid over `rows`, which does both, has no counterpart of. */
export function Stretch(): ReactElement {
    const parent = useQuery('parent');
    return (
        <>
            <DemoNav route="stretch" />
            <h1>Stretch — a Viewport that takes its parent&apos;s box</h1>
            <p>
                <code>viewportHeight=&quot;stretch&quot;</code> takes the parent&apos;s height instead of a number (ADR-0028).
                The parent&apos;s side of the contract is one sentence: give it a definite height. Each grid here fills a
                parent that does: a sized box, and the rest of a flex column under a toolbar.{' '}
                <code>?parent=window</code> shows one grid whose box follows the window&apos;s height, and{' '}
                <code>?parent=auto</code> one whose parent has no height. <code>?parent=rows</code> shows a grid as tall as its
                rows (ADR-1021), <code>?parent=exact</code> one whose declared Viewport is exactly its rows and columns (ADR-0028),
                and <code>?parent=charts</code> charts as wide as their parents (ADR-1022).
            </p>
            {parent === 'auto' ? (
                <section id="auto-box">
                    <Stretched />
                </section>
            ) : parent === 'window' ? (
                <WindowBox />
            ) : parent === 'rows' ? (
                <RowsBox />
            ) : parent === 'exact' ? (
                <ExactBox />
            ) : parent === 'charts' ? (
                <ChartBoxes />
            ) : (
                <>
                    <section id="fixed-box" style={{ height: 300 }}>
                        <Stretched />
                    </section>
                    <section id="flex-box" style={{ display: 'flex', flexDirection: 'column', height: 360, marginTop: 16 }}>
                        <div id="flex-toolbar" style={{ height: 60, flex: 'none' }}>A toolbar the grid sits under</div>
                        <Stretched />
                    </section>
                </>
            )}
        </>
    );
}
