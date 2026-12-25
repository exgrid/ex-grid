import { useState, type ReactElement } from 'react';
import { ChartDefinition, datePosition, type ChartRange, type ChartTask, type SelectedPoint } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const on = (day: string): number => datePosition(day);

// The plan by which a desk moves to a new risk system: what each step takes, how far it is, what it waits for, and one that has no end yet.
const steps: readonly ChartTask[] = [
    { row: 'A1', group: 'Prepare', name: 'Agree the scope', from: on('2026-09-01'), to: on('2026-09-11'), done: 1, label: 'Ito' },
    { row: 'A2', group: 'Prepare', name: 'Map the positions', from: on('2026-09-14'), to: on('2026-10-02'), done: 1, label: 'Berg' },
    { row: 'A3', group: 'Prepare', name: 'Scope signed', from: on('2026-10-05'), to: null, milestone: true, done: 1, label: '5 Oct' },
    { row: 'B1', group: 'Build', name: 'Feed the trades', from: on('2026-10-06'), to: on('2026-10-30'), done: 0.8, label: 'Berg' },
    { row: 'B2', group: 'Build', name: 'Rebuild the curves', from: on('2026-10-12'), to: on('2026-11-20'), done: 0.45, label: 'Novak' },
    { row: 'B3', group: 'Build', name: 'Clean old books', from: on('2026-10-19'), to: null, label: 'Ito' },
    { row: 'C1', group: 'Prove', name: 'Run both side by side', from: on('2026-11-16'), to: on('2026-12-11'), done: 0, label: 'Novak' },
    { row: 'C2', group: 'Prove', name: 'Explain the differences', from: on('2026-11-23'), to: on('2026-12-16'), done: 0, label: 'Berg' },
    { row: 'C3', group: 'Prove', name: 'Go live', from: on('2026-12-18'), to: null, milestone: true, done: 0, label: '18 Dec' },
];

const waits = [['A1', 'A2'], ['A2', 'A3'], ['A3', 'B1'], ['A3', 'B2'], ['B1', 'C1'], ['B2', 'C1'], ['C1', 'C2'], ['C2', 'C3'], ['B3', 'C3']].map(([from, to]) => ({ from, to }));

const at = (time: string): number => datePosition(`2026-10-${time}`);

const job = (name: string, from: string, to: string): ChartTask => ({ row: `${name} ${from}`, name, from: at(from), to: at(to) });

// A night's jobs on three machines: each machine a row, so that what ran at one time on one stands under another.
const runs: Readonly<Record<'done' | 'again', readonly ChartTask[]>> = {
    done: [
        job('Node 1', '14T18:05', '14T19:40'), job('Node 1', '14T19:55', '14T23:10'), job('Node 1', '15T01:00', '15T03:20'),
        job('Node 2', '14T18:05', '14T21:15'), job('Node 2', '14T22:40', '15T02:05'),
        job('Node 3', '14T19:10', '14T20:00'), job('Node 3', '14T20:30', '15T00:45'),
    ],
    again: [job('Node 2', '14T21:20', '14T22:35'), job('Node 3', '14T23:50', '15T02:30')],
};

const definitions = {
    plan: (): ChartDefinition => new ChartDefinition({
        axis: { values: 'dates' },
        tasks: { links: waits },
        eventMarks: [{ at: on('2026-10-26'), name: 'Today' }],
        series: [{ id: 'plan', name: 'Plan', kind: 'task', tasks: steps }],
    }),
    runs: (): ChartDefinition => new ChartDefinition({
        axis: { values: 'dates' },
        series: [{ id: 'done', name: 'Ran', kind: 'task', tasks: runs.done }, { id: 'again', name: 'Ran again', kind: 'task', tasks: runs.again }],
    }),
} as const;

type Shown = keyof typeof definitions;

const shownWords: Readonly<Record<Shown, string>> = { plan: 'Moving to the new risk system', runs: "A night's jobs by machine" };

/** The page /chart-tasks, React's alone (ADR-0962): a plan with what its steps wait for, and a night's jobs by the clock, with what a click chose and what a drag narrowed to said under the chart. */
export function ChartTasks(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [range, setRange] = useState<ChartRange | null>(null);
    const [asked, setAsked] = useState<Shown>('plan');
    const [definition, setDefinition] = useState(() => definitions.plan());
    const show = (next: Shown): void => {
        setAsked(next);
        setChosen([]);
        setRange(null);
        setDefinition(definitions[next]());
    };
    return (
        <>
            <DemoNav route="chart-tasks" />
            <h1>Tasks from when to when</h1>
            <p>Point at a bar to read it. Click to choose it. Drag along the bars to look at fewer days.</p>
            {(['plan', 'runs'] as const).map(shown => <button key={shown} type="button" id={shown} aria-pressed={asked === shown} onClick={() => { show(shown); }}>{shownWords[shown]}</button>)}
            <ExChart definition={definition} title={shownWords[asked]} width={900} height={440} selected={chosen} onSelectionChanged={setChosen} range={range} onRangeChanged={setRange} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join('; ')}`}</p>
            <p id="range">{range === null ? 'All of it.' : `From ${String(range.from)} to ${String(range.to)}.`}</p>
        </>
    );
}
