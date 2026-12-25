import { useEffect, useState, type ReactElement } from 'react';
import { ChartDefinition, datePosition, type ChartOptions, type ChartPoint, type ChartRange, type PriceBar } from '@ex-grid/chart';
import { ExChart } from '@ex-grid/chart-react';
import { DemoNav } from '../demo-nav';

// Everything is a function of how many ticks have come, so a run of the page is the same each time.
const cents = (value: number): number => Math.round(value * 100) / 100;
const open = datePosition('2026-06-11 09:00');
const minute = (i: number): number => open + i / 1440;
const price = (at: number): number => cents(101.2 + 0.9 * Math.sin(at / 17) + 0.35 * Math.sin(at / 4.3) + 0.12 * Math.sin(at * 2.7));

// Four ticks a minute: three move the minute under way, and the fourth opens the next. Ninety minutes are held.
const ticksAMinute = 4;
const heldMinutes = 90;
const minuteOf = (tick: number): number => heldMinutes - 1 + Math.floor(tick / ticksAMinute);
const atMinute = (i: number, tick: number): number => price(Math.min(i + 0.75, i + ((tick % ticksAMinute) + 1) / ticksAMinute));
const closed = (i: number): number => price(i + 0.75);
const averageAt = (i: number, last: number): number => cents([last, ...Array.from({ length: 14 }, (_, k) => closed(i - 1 - k))].reduce((sum, v) => sum + v, 0) / 15);
const lastPrice = (value: number): NonNullable<ConstructorParameters<typeof ChartDefinition>[0]['referenceLines']> => [{ name: 'Last', at: value }];

const prices = new ChartDefinition({
    axis: { values: 'dates' },
    series: [
        { id: 'price', name: 'Price', kind: 'level', fromZero: false, formatCode: '0.00', points: Array.from({ length: heldMinutes }, (_, i): ChartPoint => ({ x: minute(i), y: i === heldMinutes - 1 ? atMinute(i, 0) : closed(i) })) },
        { id: 'average', name: 'Average of 15 minutes', kind: 'level', fromZero: false, formatCode: '0.00', points: Array.from({ length: heldMinutes }, (_, i): ChartPoint => ({ x: minute(i), y: averageAt(i, i === heldMinutes - 1 ? atMinute(i, 0) : closed(i)) })) },
    ],
    referenceLines: lastPrice(atMinute(heldMinutes - 1, 0)),
});

function pricesAfter(tick: number, held: ChartDefinition): ChartDefinition {
    const i = minuteOf(tick);
    const now = atMinute(i, tick);
    return held.updated({
        points: { price: [{ x: minute(i), y: now }], average: [{ x: minute(i), y: averageAt(i, now) }] },
        from: minute(i - heldMinutes + 1), referenceLines: lastPrice(now),
    });
}

// Daily candles, of which the last is today's: it moves with every tick, and none is added.
const today = datePosition('2026-06-11');
const dayOpen = (i: number): number => cents(96 + i / 9 + 2.4 * Math.sin(i / 6));
const day = (i: number): PriceBar => {
    const [a, b] = [dayOpen(i), dayOpen(i + 1)];
    return { x: today - 41 + i, open: a, high: cents(Math.max(a, b) + 0.6), low: cents(Math.min(a, b) - 0.5), close: b, volume: null };
};
const todayAfter = (tick: number): PriceBar => {
    const first = dayOpen(41);
    const all = Array.from({ length: tick + 1 }, (_, k) => cents(first + 0.05 * k + 0.8 * Math.sin(k / 3)));
    return { x: today, open: first, high: Math.max(first, ...all), low: Math.min(first, ...all), close: all.at(-1) ?? null, volume: null };
};
const candles = new ChartDefinition({
    axis: { values: 'dates' },
    series: [{ id: 'index', name: 'Index', kind: 'priceRange', formatCode: '0.00', bars: [...Array.from({ length: 41 }, (_, i) => day(i)), todayAfter(0)] }],
});

// Eight desks, two of which trade at each tick.
const desks = ['Rates', 'Credit', 'FX', 'Equities', 'Commodities', 'Repo', 'Vol', 'Macro'];
const deskAt = (x: number, tick: number): number => Math.round((40 * Math.cos(x * 2.1) + 14 * Math.sin((tick + x) / 3)) * 10) / 10;
const pnl = new ChartDefinition({
    axis: { values: 'labels', labels: desks },
    series: [{ id: 'pnl', name: 'P&L', kind: 'amount', formatCode: '0.0', points: desks.map((_, x) => ({ x, y: deskAt(x, 0) })) }],
});

const tradeAt = (i: number): ChartPoint => ({ x: Math.round(10 + 480 * ((i * 0.618) % 1)), y: cents(price(i / 3) + 0.4 * Math.sin(i * 5.1)), row: i });
const trades = new ChartDefinition({
    axis: { values: 'numbers', title: 'Size' },
    series: [{ id: 'trades', name: 'Trades', kind: 'observation', formatCode: '0.00', points: Array.from({ length: 60 }, (_, i) => tradeAt(i)) }],
});

interface Fed {
    readonly tick: number;
    readonly prices: ChartDefinition;
    readonly candles: ChartDefinition;
    readonly pnl: ChartDefinition;
    readonly trades: ChartDefinition;
}

function afterNext(held: Fed): Fed {
    const tick = held.tick + 1;
    return {
        tick,
        prices: pricesAfter(tick, held.prices),
        candles: held.candles.updated({ bars: { index: [todayAfter(tick)] } }),
        pnl: held.pnl.updated({ points: { pnl: [tick % 8, (tick + 3) % 8].map(x => ({ x, y: deskAt(x, tick) })) } }),
        trades: held.trades.updated({ points: { trades: [tradeAt(59 + tick)] } }),
    };
}

const said = (range: ChartRange | null): string => (range === null ? 'the whole' : `${range.from} to ${range.to}`);

/** A chart fed by the page, with what it raised written under it. */
function Live({ id, width = 760, ...options }: { readonly id: string } & Pick<ChartOptions, 'definition' | 'title' | 'width' | 'height' | 'marksUpdates'>): ReactElement {
    const [range, setRange] = useState<ChartRange | null>(null);
    const [told, setTold] = useState('nothing raised');
    return (
        <section id={id}>
            <ExChart {...options} width={width} range={range} onRangeChanged={next => { setRange(next); setTold(`range: ${said(next)}`); }}
                onPointClick={({ seriesId, position }) => { setTold(`click: ${seriesId} at ${String(position)}`); }} />
            <p className="told">{told}</p>
        </section>
    );
}

/** The page /chart-updates (ADR-0938): charts handed what came since they were made, a tick at a time by the first button and ten a second by the other. */
export function ChartUpdatesPage(): ReactElement {
    const [fed, setFed] = useState<Fed>({ tick: 0, prices, candles, pnl, trades });
    const [isRunning, setRunning] = useState(false);
    useEffect(() => {
        if (!isRunning) {
            return undefined;
        }
        const timer = setInterval(() => { setFed(afterNext); }, 100);
        return () => { clearInterval(timer); };
    }, [isRunning]);
    return (
        <>
            <DemoNav route="chart-updates" />
            <h1>Charts of a stream</h1>
            <p>Each tick hands the charts what came and no more. What it brought or changed is marked until the next, and a drag, a box and a wheel go on while it runs.</p>
            <p>
                <button type="button" id="tick" onClick={() => { setFed(afterNext); }}>One tick</button>{' '}
                <button type="button" id="run" onClick={() => { setRunning(was => !was); }}>{isRunning ? 'Stop' : 'Ten a second'}</button>{' '}
                <span id="ticks">{fed.tick}</span>
            </p>
            <Live id="price" title="Price, the last 90 minutes" definition={fed.prices} height={260} />
            <Live id="candles" title="Index by day" definition={fed.candles} height={240} />
            <Live id="pnl" title="P&L by desk" definition={fed.pnl} height={220} />
            <Live id="trades" title="Trades by size" definition={fed.trades} height={240} />
            <Live id="unmarked" title="Price, nothing marked" definition={fed.prices} height={200} marksUpdates={false} />
            <Live id="narrow" title="Price, at a phone's width" definition={fed.prices} width={360} height={280} />
        </>
    );
}
