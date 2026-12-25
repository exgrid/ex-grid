import { useEffect, useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import {
    ChartDefinition, chartDataOf, chartSourceOver, datePosition, readChartSpecThrough, type ChartOptions, type ChartRange, type ChartSourceReading, type PriceBar,
} from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

// Two desks over three years of business days, which wander the same way every time. The last day is a Thursday.
const days = Array.from({ length: 1088 }, (_, i) => Temporal.PlainDate.from('2024-01-02').add({ days: i })).filter(day => day.dayOfWeek <= 5);
const rounded = (value: number): number => Math.round(value * 100) / 100;
const rateAt = (i: number): number => rounded(100 + i / 30 + 9 * Math.sin(i / 70) + 2 * Math.sin(i / 9) + Math.sin(i * 1.9));
const creditAt = (i: number): number => rounded(118 - i / 60 + 7 * Math.sin(i / 50 + 2) + 1.5 * Math.sin(i / 7) + Math.sin(i * 2.3));

const desks = new ChartDefinition({
    axis: { values: 'dates', periods: ['1 month', '3 months', '1 year', 'all'], navigator: true },
    series: [
        { id: 'rates', name: 'Rates', kind: 'level', fromZero: false, points: days.map((day, i) => ({ x: datePosition(day), y: rateAt(i) })) },
        { id: 'credit', name: 'Credit', kind: 'level', fromZero: false, points: days.map((day, i) => ({ x: datePosition(day), y: creditAt(i) })) },
    ],
});

const books = new ChartDefinition({
    axis: { values: 'labels', labels: Array.from({ length: 40 }, (_, i) => `Book ${String(i + 1)}`), navigator: true },
    series: [{ id: 'pnl', name: 'P&L', kind: 'amount', points: Array.from({ length: 40 }, (_, x) => ({ x, y: Math.round(90 * Math.cos(x * 2.3)) / 10 })) }],
});

const sessions = new ChartDefinition({
    axis: { values: 'dates', packed: true, navigator: true },
    series: [{
        id: 'index', name: 'Index', kind: 'priceRange',
        bars: days.slice(-260).map((day, i): PriceBar => {
            const [open, close] = [rateAt(i), rateAt(i + 1)];
            return { x: datePosition(day), open, high: Math.max(open, close) + 0.8, low: Math.min(open, close) - 0.7, close, volume: Math.round(1000 + 400 * Math.sin(i / 5)) };
        }),
    }],
});

const bonds = new ChartDefinition({
    axis: { values: 'numbers', title: 'Maturity in years', navigator: true },
    series: [{
        id: 'bonds', name: 'Bonds', kind: 'observation',
        points: Array.from({ length: 160 }, (_, i) => ({ x: rounded(1 + 29 * ((i * 0.618) % 1)), y: Math.round((3 + ((i * 0.381) % 1) * 2) * 1000) / 1000 })),
    }],
});

const said = (range: ChartRange | null): string => (range === null ? 'the whole' : range.period !== undefined ? range.period : [range.from, range.to].map(end => (end === undefined ? 'the end' : String(end))).join(' to '));

/** A chart that hands back what it raises, and says how often it was told. */
function Narrowed({ id, opens = null, ...options }: { readonly id: string; readonly opens?: ChartRange | null } & Pick<ChartOptions, 'definition' | 'title' | 'height' | 'width'>): ReactElement {
    const [range, setRange] = useState<ChartRange | null>(opens);
    const [told, setTold] = useState(0);
    return (
        <section id={id}>
            <ExChart {...options} range={range} onRangeChanged={next => { setRange(next); setTold(count => count + 1); }} />
            <p className="told">{`Told ${String(told)} times: ${said(range)}`}</p>
        </section>
    );
}

// A tick a minute for two months, which a chart reads through a Chart Source: no more of it than its pixels draw (ADR-0344).
const start = Temporal.PlainDateTime.from('2026-10-26T00:00');
const minutes = Array.from({ length: 60 * 24 * 60 }, (_, i) => i);
const ticks = chartSourceOver(chartDataOf([
    ['at', minutes.map(i => start.add({ minutes: i }))],
    ['price', minutes.map(i => rounded(50 + 6 * Math.sin(i / 9000) + 1.4 * Math.sin(i / 700) + 0.3 * Math.sin(i * 1.3)))],
]));
const spec = JSON.stringify({
    version: 1, title: 'Ticks', axis: { values: 'dates', navigator: true },
    series: [{ id: 'price', name: 'Price', kind: 'level', data: 'ticks', x: 'at', y: 'price' }],
});

/** A chart that holds the ticks of its range alone, asked for anew each time the range is told. */
function Served(): ReactElement {
    const [range, setRange] = useState<ChartRange | null>(null);
    const [read, setRead] = useState<ChartSourceReading | null>(null);
    const [failed, setFailed] = useState('');
    useEffect(() => {
        const asking = new AbortController();
        readChartSpecThrough(spec, () => ticks, 700, { ...(range?.from === undefined ? {} : { from: range.from }), ...(range?.to === undefined ? {} : { to: range.to }), signal: asking.signal })
            .then(setRead, (error: unknown) => { if (!asking.signal.aborted) setFailed(String(error)); });
        return () => { asking.abort(); };
    }, [range]);
    return (
        <section id="served">
            {read !== null && <ExChart definition={read.reading.definition} title="Ticks" width={760} height={240} range={range} onRangeChanged={setRange} />}
            <p className="told">{failed === '' ? `${String(read?.reading.definition.series[0]?.points.length)} points: ${said(range)}` : failed}</p>
        </section>
    );
}

/** The page /chart-navigator, React's alone (ADR-0934): charts with the whole drawn small under their plots and a frame round what is shown, of lines, names,
 * candles and marks, at a phone's width, and of ticks read through a Chart Source, on a page long enough to scroll. */
export function ChartNavigatorPage(): ReactElement {
    return (
        <>
            <DemoNav route="chart-navigator" />
            <h1>The whole under a chart</h1>
            <p>The frame is what is shown. Drag it, drag either end of it, press beside it, or go to a handle with Tab and use the arrows.</p>
            <Narrowed id="desks" title="Desks" definition={desks} width={760} height={260} opens={{ period: '3 months' }} />
            <Narrowed id="books" title="P&L by book" definition={books} width={760} height={240} opens={{ from: 4, to: 15 }} />
            <Narrowed id="sessions" title="Index" definition={sessions} width={760} height={300} />
            <Narrowed id="bonds" title="Yield by maturity" definition={bonds} width={760} height={260} opens={{ from: 5, to: 12 }} />
            <Narrowed id="narrow" title="Desks" definition={desks} width={340} height={220} opens={{ period: '1 year' }} />
            <Served />
            <div style={{ height: 600 }} />
        </>
    );
}
