import { useState, type ReactElement } from 'react';
import { ChartDefinition, type ChartSeriesOptions, type SelectedPoint, type StageShape } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

const steps = ['Request received', 'Quoted', 'Quote accepted', 'Checked for credit', 'Settled'];

// A quarter's requests for a quote by who asked, and how many of them got as far as each step.
const requests: readonly (readonly [who: string, counts: readonly (number | null)[]])[] = [
    ['Asset managers', [1840, 1610, 742, 731, 718]],
    ['Hedge funds', [2310, 1980, 486, 402, 391]],
    ['Corporates', [420, 402, 255, 240, 236]],
];

// One desk's: the count of accepted quotes is lost, and a request quoted twice was counted twice.
const incomplete: readonly (readonly [who: string, counts: readonly (number | null)[]])[] = [['Asset managers', [640, 700, null, 310, 296]]];

const stagesOf = (rows: typeof requests, down: boolean, as: StageShape): ChartDefinition => new ChartDefinition({
    axis: { values: 'labels', labels: steps, title: 'Step', down },
    stages: { as, title: 'Requests' },
    series: rows.map(([who, counts]): ChartSeriesOptions => ({
        id: who, name: who, kind: 'stage', formatCode: '#,##0', points: counts.map((y, x) => ({ x, y, row: `${who}: ${steps[x] === undefined ? '' : steps[x]}` })),
    })),
});

/** The page /chart-stages, React's alone (ADR-0952): how many of a quarter's requests for a quote got as far as each step, a lane for each kind of client, as a funnel
 * or a pyramid, down the page or across it, and the stages chosen by a click, said under the chart. */
export function ChartStages(): ReactElement {
    const [chosen, setChosen] = useState<readonly SelectedPoint[]>([]);
    const [asked, setAsked] = useState<{ readonly whole: boolean; readonly down: boolean; readonly as: StageShape }>({ whole: true, down: true, as: 'funnel' });
    const [definition, setDefinition] = useState(() => stagesOf(requests, true, 'funnel'));
    const show = (next: Partial<typeof asked>): void => {
        const all = { ...asked, ...next };
        setAsked(all);
        setChosen([]);
        setDefinition(stagesOf(all.whole ? requests : incomplete, all.down, all.as));
    };
    return (
        <>
            <DemoNav route="chart-stages" />
            <h1>What got as far as each step</h1>
            <p>Point at a bar to read its share of the step before and of the first. Click one to choose it.</p>
            <button type="button" id="data" onClick={() => { show({ whole: !asked.whole }); }}>{asked.whole ? 'With a count missing' : 'By who asked'}</button>
            <button type="button" id="form" onClick={() => { show({ as: asked.as === 'funnel' ? 'pyramid' : 'funnel' }); }}>{asked.as === 'funnel' ? 'A pyramid' : 'A funnel'}</button>
            <button type="button" id="way" onClick={() => { show({ down: !asked.down }); }}>{asked.down ? 'Across the page' : 'Down the page'}</button>
            <ExChart definition={definition} title="Requests for a quote" width={900} height={400} selected={chosen} onSelectionChanged={setChosen} />
            <p id="chosen">{chosen.length === 0 ? 'Nothing chosen.' : `${String(chosen.length)} chosen: ${chosen.map(p => String(p.row)).join(', ')}`}</p>
        </>
    );
}
