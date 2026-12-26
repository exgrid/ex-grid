// Layer 1: a chart that follows its report (ADR-0752 section 9), over a source that answers when the test says, so that
// what is shown is held to the order things were told in and never to which answer was quicker.
// dotnet/tests/ExPivot.Chart.Tests/PivotChartFollowerTests.cs holds the same of ExPivot.Chart.
import { createSnapshot } from '@ex-grid/data';
import {
    createPivotLayout, LocalPivotReportSource, SnapshotPivotSource, type PivotReportRequest, type PivotReportSource, type PivotReportUpdateMode,
} from '@ex-grid/pivot-engine';
import { describe, expect, it } from 'vitest';
import { followPivotChart, type PivotChart } from '../src/index';

const byDesk = createPivotLayout({ rows: [{ field: 'Desk' }], values: [{ field: 'Amount', aggregation: 'sum' }] });
const bySide = createPivotLayout({ rows: [{ field: 'Side' }], values: [{ field: 'Amount', aggregation: 'sum' }] });
const settings = { locale: 'en-US' };

/** A question the source was asked and has not answered. */
interface Asked {
    readonly request: PivotReportRequest;
    readonly signal: AbortSignal | undefined;
    answer(): Promise<void>;
    fail(error: Error): Promise<void>;
}

// Every promise already settled has run its handlers.
async function settled(): Promise<void> {
    await new Promise(resolve => { setTimeout(resolve, 0); });
}

function heldSource(updateMode: PivotReportUpdateMode = 'incremental') {
    const real = new LocalPivotReportSource(new SnapshotPivotSource(createSnapshot({
        recordKey: 'Id',
        columns: [
            { name: 'Id', kind: 'integer', values: [1, 2] },
            { name: 'Desk', kind: 'text', values: ['Rates', 'Credit'] },
            { name: 'Side', kind: 'text', values: ['Buy', 'Sell'] },
            { name: 'Amount', kind: 'double', values: [10, 7] },
        ],
    })));
    const asked: Asked[] = [];
    const listeners = new Set<() => void>();
    const source: Pick<PivotReportSource, 'fields' | 'updateMode' | 'window' | 'subscribe'> = {
        fields: real.fields,
        updateMode,
        window: (request, signal) => new Promise((resolve, reject) => {
            asked.push({
                request, signal,
                answer: async () => { resolve(await real.window({ ...request, refreshData: false })); await settled(); },
                fail: async error => { reject(error); await settled(); },
            });
        }),
        subscribe: listener => {
            const told = (): void => { listener({}); };
            listeners.add(told);
            return () => { listeners.delete(told); };
        },
    };
    return { source: source as PivotReportSource, asked, listeners, change: () => { for (const told of listeners) told(); } };
}

function followed(updateMode?: PivotReportUpdateMode) {
    const held = heldSource(updateMode);
    const charts: PivotChart[] = [];
    const failures: unknown[] = [];
    const following = followPivotChart(held.source, { onChart: chart => { charts.push(chart); }, onFailed: error => { failures.push(error); } });
    const question = (index: number): Asked => {
        const asked = held.asked[index];
        if (asked === undefined) throw new Error(`Question ${String(index)} was not asked.`);
        return asked;
    };
    return { ...held, charts, failures, following, question, axes: () => charts.map(chart => chart.definition.axis.title) };
}

describe('ADR-0752 §9: a chart that follows its report', () => {
    it('tells the chart of each layout it is given, under its options', async () => {
        const { following, question, charts, axes } = followed();
        following.follow(byDesk, { settings });
        await question(0).answer();
        following.follow(bySide, { settings, down: true });
        await question(1).answer();
        expect(axes()).toEqual(['Desk', 'Side']);
        expect(charts.map(chart => chart.definition.axis.down)).toEqual([false, true]);
    });

    it('shows the newest layout whatever order the answers come back in', async () => {
        const { following, question, axes, failures } = followed();
        following.follow(byDesk, { settings });
        following.follow(bySide, { settings });
        expect(question(0).signal?.aborted).toBe(true);
        await question(1).answer();
        await question(0).answer();
        expect(axes()).toEqual(['Side']);
        expect(failures).toEqual([]);
    });

    it('asks once, after the question that is out, for every change told meanwhile', async () => {
        const { following, question, asked, change, charts } = followed();
        following.follow(byDesk, { settings });
        change();
        change();
        change();
        expect(asked).toHaveLength(1);
        await question(0).answer();
        expect(asked).toHaveLength(2);
        expect(charts).toHaveLength(1);
        await question(1).answer();
        expect(asked).toHaveLength(2);
        expect(charts).toHaveLength(2);
        change();
        expect(asked).toHaveLength(3);
    });

    it('asks a source that cannot name its changes for its data again, and goes on asking until it is answered', async () => {
        const { following, question, change } = followed('fullRefresh');
        const refreshed = (index: number): boolean | undefined => question(index).request.refreshData;
        following.follow(byDesk, { settings });
        await question(0).answer();
        change();
        following.follow(bySide, { settings });
        await question(2).fail(new Error('the server is away'));
        following.follow(bySide, { settings });
        await question(3).answer();
        following.follow(byDesk, { settings });
        expect([0, 1, 2, 3, 4].map(refreshed)).toEqual([false, true, true, true, false]);
    });

    it('asks a source that names its changes for nothing again', async () => {
        const { following, question, change } = followed('incremental');
        following.follow(byDesk, { settings });
        await question(0).answer();
        change();
        expect(question(1).request.refreshData).toBe(false);
    });

    it('says a failure and leaves the last chart standing, to be asked again by the next change', async () => {
        const { following, question, asked, change, charts, failures } = followed();
        following.follow(byDesk, { settings });
        await question(0).answer();
        change();
        const away = new Error('the server is away');
        await question(1).fail(away);
        expect(charts).toHaveLength(1);
        expect(failures).toEqual([away]);
        expect(asked).toHaveLength(2);
        change();
        await question(2).answer();
        expect(charts).toHaveLength(2);
    });

    it('takes a layout given from the chart it tells', async () => {
        const { source, asked, change } = heldSource();
        const axes: string[] = [];
        const following = followPivotChart(source, {
            onChart: chart => {
                axes.push(chart.definition.axis.title);
                if (axes.length === 1) following.follow(bySide, { settings });
            },
            onFailed: error => { throw error; },
        });
        following.follow(byDesk, { settings });
        change();
        await asked[0]?.answer();
        expect(asked).toHaveLength(2);
        await asked[1]?.answer();
        expect(axes).toEqual(['Desk', 'Side']);
    });

    it('tells nothing once stopped, and follows nothing more', async () => {
        const { following, question, listeners, charts, failures } = followed();
        following.follow(byDesk, { settings });
        following.stop();
        expect(question(0).signal?.aborted).toBe(true);
        expect(listeners.size).toBe(0);
        await question(0).answer();
        expect(charts).toEqual([]);
        expect(failures).toEqual([]);
        expect(() => { following.follow(bySide); }).toThrow('A chart that was stopped follows nothing more.');
    });
});
