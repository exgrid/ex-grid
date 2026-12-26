import { useMemo, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { boardInput, readBoard } from '@ex-grid/board';
import { ExBoard } from '@ex-grid/board-react';
import { ChartDefinition, datePosition, type ChartRange } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

// A fund's net asset value on every business day from 2 January 2024, which wanders the same way every time. The last day is a Thursday.
const everyDay = Array.from({ length: 1100 }, (_, i) => Temporal.PlainDate.from('2024-01-02').add({ days: i })).filter(day => day.dayOfWeek <= 5);
const known = everyDay.findIndex(day => day.toString() === '2026-12-24') + 1;
const navAt = (i: number): number => Math.round((100 + i / 40 + 5 * Math.sin(i / 60) + 1.6 * Math.sin(i / 9) + 0.5 * Math.sin(i * 1.9)) * 100) / 100;

const navOf = (days: number): ChartDefinition => new ChartDefinition({
    axis: { values: 'dates', periods: ['1 month', '3 months', 'year to date', '1 year', '5 years', 'all'] },
    series: [{ id: 'nav', name: 'NAV', kind: 'level', points: everyDay.slice(0, days).map((day, i) => ({ x: datePosition(day), y: navAt(i) })) }],
});

const said = (range: ChartRange | null): string => (range === null ? 'the whole' : JSON.stringify(range));

/** A chart that opens at its last three months, hands back what it raises, and is given another day at a time. */
function Fund({ id, width }: { readonly id: string; readonly width: number }): ReactElement {
    const [range, setRange] = useState<ChartRange | null>({ period: '3 months' });
    const [days, setDays] = useState(known);
    const definition = useMemo(() => navOf(days), [days]);
    return (
        <section id={id}>
            <ExChart definition={definition} title="Net asset value" width={width} height={260} range={range} onRangeChanged={setRange} />
            <p><button type="button" onClick={() => { setDays(count => count + 1); }}>One more day</button> <span className="held">{said(range)}</span></p>
        </section>
    );
}

const board = readBoard(`{"version": 1, "title": "Fund",
 "inputs": {"nav": {"columns": [{"name": "day", "type": "date"}, {"name": "nav", "type": "decimal"}]}},
 "views": [
   {"id": "nav", "title": "Net asset value", "chart": {"version": 1,
     "axis": {"values": "dates", "periods": ["1 month", "3 months", "1 year", "all"], "shows": "1 month"},
     "series": [{"id": "nav", "name": "NAV", "kind": "level", "data": "nav", "x": "day", "y": "nav"}]}}],
 "layout": [{"views": ["nav"], "height": 280}]}`);
const input = boardInput(board, 'nav');
if (input === undefined) throw new Error('The Board asks for no nav.');
const boardData = { nav: input.fromJson(JSON.stringify(everyDay.slice(0, known).map((day, i) => ({ day: day.toString(), nav: navAt(i) })))) };

/** The page /chart-periods, React's alone (ADR-0939): a chart of three years with a button for each period, the same at a phone's width, and a Board whose chart
 * opens at its last month. */
export function ChartPeriodsPage(): ReactElement {
    return (
        <>
            <DemoNav route="chart-periods" />
            <h1>Periods over a chart</h1>
            <p>Each button shows a stretch counted back from the last day. With one more day the chart that shows a period moves on with its data.</p>
            <Fund id="wide" width={760} />
            <Fund id="narrow" width={340} />
            <section id="board"><ExBoard board={board} data={boardData} width={760} locale="en-US" temporal={Temporal} /></section>
        </>
    );
}
