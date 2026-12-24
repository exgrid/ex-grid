import { useEffect, useRef, useState } from 'react';
import type { PivotLayout, PivotReportSource } from '@ex-grid/pivot-engine';
import { followPivotChart, type PivotChart, type PivotChartFollowing, type PivotChartOptions } from '@ex-grid/pivot-chart';

/**
 * The chart of `layout`'s report, made again whenever the layout, the options or the data change. `reportsOf` makes the
 * chart's own report source over the pivot's data: a report source holds the versions its one reader still needs, so the
 * chart and the table each have one. Pass a function and options that are the same from one render to the next.
 */
export function usePivotChart(reportsOf: () => PivotReportSource, layout: PivotLayout, options: PivotChartOptions): {
    readonly chart: PivotChart | undefined;
    readonly failed: string | undefined;
} {
    const [chart, setChart] = useState<PivotChart>();
    const [failed, setFailed] = useState<string>();
    const following = useRef<PivotChartFollowing | undefined>(undefined);

    useEffect(() => {
        const reports = reportsOf();
        const follower = followPivotChart(reports, {
            onChart: made => { setChart(made); setFailed(undefined); },
            // The last chart still stands, so why it was not made again is said beside it.
            onFailed: error => { setFailed(error instanceof Error ? error.message : String(error)); },
        });
        following.current = follower;
        return () => { follower.stop(); reports.dispose(); };
    }, [reportsOf]);

    // Every layout is given in turn, and only the newest one's chart is ever shown.
    useEffect(() => { following.current?.follow(layout, options); }, [layout, options, reportsOf]);

    return { chart, failed };
}
