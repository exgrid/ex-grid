import { useState, type ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ChartDefinition, datePosition, type ChartOptions, type ChartRange } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

// Two years of business days, a price that wanders the same way every time.
const days = Array.from({ length: 730 }, (_, i) => Temporal.PlainDate.from('2025-01-01').add({ days: i })).filter(day => day.dayOfWeek <= 5);
const prices = new ChartDefinition({
    axis: { values: 'dates' },
    series: [{
        id: 'price', name: 'Price', kind: 'level',
        points: days.map((day, i) => ({ x: datePosition(day), y: Math.round((100 + 12 * Math.sin(i / 70) + 4 * Math.sin(i / 11) + 1.5 * Math.sin(i * 1.9)) * 100) / 100 })),
    }],
});

const desks = new ChartDefinition({
    axis: { values: 'labels', labels: Array.from({ length: 40 }, (_, i) => `Desk ${String(i + 1)}`) },
    series: [{ id: 'pnl', name: 'P&L', kind: 'amount', points: Array.from({ length: 40 }, (_, x) => ({ x, y: Math.round(90 * Math.cos(x * 2.3)) / 10 })) }],
});

const bonds = new ChartDefinition({
    axis: { values: 'numbers', title: 'Maturity in years' },
    series: [{
        id: 'bonds', name: 'Bonds', kind: 'observation',
        points: Array.from({ length: 160 }, (_, i) => ({ x: Math.round((1 + 29 * ((i * 0.618) % 1)) * 100) / 100, y: Math.round((3 + ((i * 0.381) % 1) * 2) * 1000) / 1000 })),
    }],
});

const said = (range: ChartRange | null): string => (range === null ? 'the whole'
    : [range.from, range.to, ...(range.yFrom === undefined ? [] : [range.yFrom, range.yTo])].map(String).join(' to '));

/** A chart that hands back what it raises, and says how often it was told. */
function Zoomed({ id, ...options }: { readonly id: string } & Pick<ChartOptions, 'definition' | 'title' | 'height' | 'zoom'>): ReactElement {
    const [range, setRange] = useState<ChartRange | null>(null);
    const [told, setTold] = useState(0);
    return (
        <section id={id}>
            <ExChart {...options} width={760} range={range} onRangeChanged={next => { setRange(next); setTold(count => count + 1); }} />
            <p className="told">{`Told ${String(told)} times: ${said(range)}`}</p>
        </section>
    );
}

/** The page /chart-zoom, React's alone (ADR-0933): charts zoomed by the wheel with Ctrl held, by two fingers and by keys, and moved along their axis, on a page
 * long enough to scroll; one that takes the plain wheel, and one that leaves the wheel to the browser. */
export function ChartZoomPage(): ReactElement {
    return (
        <>
            <DemoNav route="chart-zoom" />
            <h1>Charts zoomed and moved</h1>
            <p>Ctrl or Cmd with the wheel, or two fingers, zoom about what is pointed at. Narrowed, a chart is moved by the names under it, by the wheel turned sideways and by Shift with the arrows.</p>
            <Zoomed id="prices" title="Price" definition={prices} height={260} />
            <Zoomed id="desks" title="P&L by desk" definition={desks} height={260} />
            <Zoomed id="bonds" title="Yield by maturity" definition={bonds} height={300} />
            <Zoomed id="wheel" title="Price, by the plain wheel" definition={prices} height={240} zoom="wheel" />
            <Zoomed id="none" title="Price, the wheel left to the browser" definition={prices} height={240} zoom="none" />
            <div style={{ height: 600 }} />
        </>
    );
}
