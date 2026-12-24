import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { ExChart } from '@ex-grid/chart-react';
import { followPivotChart, type PivotChart, type PivotChartFollowing } from '@ex-grid/pivot-chart';
import { LocalPivotReportSource, RecordPivotSource, createPivotLayout, setCollapsed, type PivotLayout } from '@ex-grid/pivot-engine';
import { ExPivot } from '@ex-grid/pivot-react';
import { DemoNav } from '../demo-nav';
import { demoPivotFields, demoPivotTrades } from '../pivot-data';

const firstLayout: PivotLayout = createPivotLayout({
    filters: ['Currency'],
    rows: [{ field: 'Region', collapsed: true }, 'Desk'],
    columns: ['Product'],
    values: [{ field: 'Pnl', aggregation: 'sum', numberFormat: '#,##0' }],
});

/** The page /pivot-chart, React's alone (ADR-0752): /pivot's trades pivoted, and the report's chart above them, which
 * follows the one layout both have. A click on a bar opens the region it stands for, or closes the region of a desk's. */
export function PivotChartPage(): ReactElement {
    const source = useMemo(() => new RecordPivotSource(demoPivotTrades(), demoPivotFields), []);
    const [layout, setLayout] = useState(firstLayout);
    const [stack, setStack] = useState(false);
    const [chart, setChart] = useState<PivotChart>();
    const [failed, setFailed] = useState('');
    const following = useRef<PivotChartFollowing | undefined>(undefined);

    useEffect(() => {
        const reports = new LocalPivotReportSource(source);
        const follower = followPivotChart(reports, {
            onChart: made => { setChart(made); setFailed(''); },
            onFailed: error => { setFailed(String(error)); },
        });
        following.current = follower;
        return () => { follower.stop(); reports.dispose(); };
    }, [source]);
    useEffect(() => { following.current?.follow(layout, { stack }); }, [source, layout, stack]);

    const open = (click: { readonly seriesId: string; readonly position: number }): void => {
        const path = chart?.cellOf(click)?.row.rowPath ?? [];
        const [outermost] = path;
        if (outermost !== undefined) setLayout(setCollapsed(layout, outermost.field, outermost.item, path.length > 1));
    };

    return (
        <>
            <DemoNav route="pivot-chart" />
            <h1>A pivot and its chart</h1>
            <p>The chart draws the report the pivot shows, and follows it. Click a bar to open its region, or to close it again (ADR-0752).</p>
            <p>
                <label><input id="stack" type="checkbox" checked={stack} onChange={({ target }) => { setStack(target.checked); }} /> On top of one another</label>{' '}
                <span id="failed" role="status">{failed}</span>
            </p>
            {chart !== undefined && <ExChart definition={chart.definition} title={chart.title} width={960} height={320} onPointClick={open} />}
            <ExPivot source={source} layout={layout} onLayoutChanged={({ layout: next }) => { setLayout(next); }} viewportHeight={360} />
        </>
    );
}
