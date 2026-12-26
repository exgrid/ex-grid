// The depth of an order book (ADR-0944), as ExChart.Engine's `MarketDepth` is: at each price, what is bid there or higher, or offered there or lower, added
// up from the best one. A Consumer calls this, explicitly, or a Chart Spec asks for a side by name; the chart adds up nothing on its own. Held to the C#
// engine's by the shared cases in tests/cases/chart/market-depth.json.
import { ExactTotal, exactSum } from './bars';
import { checkedValue } from './definition';
import { grouped, upToPlaces } from './invariant-text';
import type { ChartPoint, ChartSeriesOptions, ChartValue, ReferenceLine } from './model';
import { differenceOf } from './spans';
import { invariantText, toNumber } from './values';

/** One row of an order book: an order, or all of those at a price. */
export interface DepthRow {
    /** The price. */
    readonly price: ChartValue;
    /** What is bid or offered at it; `null` where that is not known, whose row is left out and counted. */
    readonly quantity: ChartValue | null;
}

/** An order book as a Consumer hands it in. */
export interface OrderBook {
    /** What the identities of its series begin with: `btc` for `btc/bids` and `btc/asks`. */
    readonly id: string;
    /** What it is called: `BTC-USD`, for `BTC-USD bids` and `BTC-USD asks`. */
    readonly name: string;
    /** What is bid, in any order; rows at one price are added up. */
    readonly bids: readonly DepthRow[];
    /** What is offered. */
    readonly asks: readonly DepthRow[];
    /** How far from the best price of its side a price may lie and be drawn, as a share of it: `0.02` for two percent. Every price unless given. */
    readonly within?: number;
    /** The Excel format code its quantities are written with, if any. */
    readonly formatCode?: string;
}

/** The depth of an order book (ADR-0944): what a chart of it takes, on an axis of numbers. */
export interface MarketDepth {
    /** The bids and the asks, each an area in stairs from zero; a side with no rows has none. */
    readonly series: readonly ChartSeriesOptions[];
    /** Where the middle between the best two prices is, where there are both. */
    readonly referenceLines: readonly ReferenceLine[];
    /** What the heights are, the best prices and what is not drawn, in one line of the chart's Notes. */
    readonly note: string;
}

/** A side of an order book. */
export type DepthSide = 'bids' | 'asks';

/** One side added up. */
export interface SideDepth {
    readonly side: DepthSide;
    /** What is bid or offered at each price or a better one, in the order of the prices. */
    readonly points: readonly ChartPoint[];
    /** The highest bid or the lowest ask. */
    readonly best: ChartValue;
    /** How many prices are further out than the ones drawn. */
    readonly beyond: number;
    /** How many rows have no quantity. */
    readonly lacking: number;
}

/** The depth of `book`. */
export function marketDepthOf(book: OrderBook): MarketDepth {
    const { id, name, within, formatCode } = book;
    const sides = (['bids', 'asks'] as const).flatMap((side): SideDepth[] => {
        const rows = book[side].map(({ price, quantity }, i) => ({ price: checkedPrice(price, side, i), quantity: checkedValue(quantity, () => `'${name}' ${side}, row ${String(i + 1)}`) }));
        const depth = sideDepthOf(side, rows, within);
        if (typeof depth === 'string') {
            throw new TypeError(`'${name}' ${depth}`);
        }
        return depth === undefined ? [] : [depth];
    });
    return Object.freeze({
        series: Object.freeze(sides.map(({ side, points }): ChartSeriesOptions => Object.freeze({
            id: `${id}/${side}`, name: `${name} ${side}`, kind: 'level', points, ...drawnAs(`${id}/${side}`, side), ...(formatCode === undefined ? {} : { formatCode }),
        }))),
        referenceLines: Object.freeze(middleOf(sides)),
        note: depthNote(name, sides, within),
    });
}

function checkedPrice(price: ChartValue, side: DepthSide, i: number): ChartValue {
    const checked = checkedValue(price, () => `the price of ${side} row ${String(i + 1)}`);
    if (checked === null) {
        throw new TypeError(`Row ${String(i + 1)} of the ${side} has no price.`);
    }
    return checked;
}

/** What makes a Level a side of a book: an area of its own from zero, each price's quantity held to the next worse one's side. */
export const drawnAs = (id: string, side: DepthSide): Pick<ChartSeriesOptions, 'stack' | 'held'> => ({ stack: id, held: side === 'bids' ? 'preceding' : 'following' });

/** One side of a book added up from its best price, `undefined` where nothing is on it, or why it cannot be. */
export function sideDepthOf(side: DepthSide, rows: readonly DepthRow[], within: number | undefined): SideDepth | string | undefined {
    if (within !== undefined && !(within > 0 && within < 1)) {
        return `is drawn within ${String(within)} of the best price: it is a share of it between 0 and 1, such as 0.02 for two percent.`;
    }
    const at = new Map<number, { readonly price: ChartValue; readonly quantities: ChartValue[] }>();
    let lacking = 0;
    for (const { price, quantity } of rows) {
        if (quantity === null) {
            lacking++;
            continue;
        }
        if (toNumber(quantity) < 0) {
            return `has ${invariantText(quantity)} in its ${side} at ${invariantText(price)}: a quantity is not below zero, and the side is not said by its sign.`;
        }
        // A price whose orders are gone is sent with nothing at it.
        if (toNumber(quantity) === 0) {
            continue;
        }
        const own = at.get(toNumber(price));
        if (own === undefined) {
            at.set(toNumber(price), { price, quantities: [quantity] });
        } else {
            own.quantities.push(quantity);
        }
    }
    const prices = [...at.keys()].toSorted((a, b) => (side === 'bids' ? b - a : a - b));
    const [best] = prices;
    if (best === undefined) {
        return undefined;
    }
    // A hair beyond, so that a price that lies at the very end as it is written is not lost to a rounding.
    const reach = within === undefined ? Infinity : Math.abs(best) * within * (1 + 1e-12);
    const drawn = prices.filter(p => Math.abs(p - best) <= reach);
    const running = new ExactTotal();
    const points = drawn.map((x): ChartPoint => {
        const own = at.get(x);
        if (own === undefined) {
            throw new Error('Internal: a price of the book has no orders.');
        }
        own.quantities.forEach(q => { running.add(q); });
        return Object.freeze({ x, y: running.value });
    });
    const first = at.get(best);
    return first === undefined ? undefined
        : Object.freeze({ side, points: Object.freeze(side === 'bids' ? points.toReversed() : points), best: first.price, beyond: prices.length - drawn.length, lacking });
}

/** The line in the middle between the best bid and the best ask, where there are both. */
export function middleOf(sides: readonly SideDepth[]): readonly ReferenceLine[] {
    const [bid, ask] = bestOf(sides);
    if (bid === undefined || ask === undefined) {
        return [];
    }
    const at = toNumber(exactSum([bid, ask])) / 2;
    return [Object.freeze({ name: `Middle ${invariantText(at)}`, at, axis: 'positions' })];
}

const bestOf = (sides: readonly SideDepth[]): readonly [bid: ChartValue | undefined, ask: ChartValue | undefined] =>
    [sides.find(s => s.side === 'bids')?.best, sides.find(s => s.side === 'asks')?.best];

/** What the Notes say of a book's depth, whose sides are `sides`. */
export function depthNote(name: string, sides: readonly SideDepth[], within: number | undefined): string {
    const [bid, ask] = bestOf(sides);
    if (bid === undefined && ask === undefined) {
        return `${name}: nothing is bid or offered.`;
    }
    const what = ask === undefined ? 'bid at it or higher' : bid === undefined ? 'offered at it or lower' : 'bid at it or higher, or offered at it or lower';
    const parts = [`${name}: at each price, what is ${what}, added up from the best one.`];
    if (bid === undefined || ask === undefined) {
        parts.push(bid === undefined ? `Best ask ${text(ask)}, and nothing is bid.` : `Best bid ${text(bid)}, and nothing is offered.`);
    } else {
        const spread = differenceOf(bid, ask);
        const apart = toNumber(spread);
        parts.push(`Best bid ${text(bid)}, best ask ${text(ask)}, ${apart > 0 ? `spread ${text(spread)}` : apart === 0 ? 'with no spread between them' : 'which is lower: the book is crossed'}.`);
    }
    const beyond = sides.reduce((sum, s) => sum + s.beyond, 0);
    if (beyond > 0 && within !== undefined) {
        parts.push(`Not drawn: ${beyond === 1 ? '1 price' : `${grouped(beyond)} prices`} further than ${upToPlaces(within * 100, 4)}% from the best.`);
    }
    const lacking = sides.reduce((sum, s) => sum + s.lacking, 0);
    if (lacking > 0) {
        parts.push(`Left out: ${lacking === 1 ? '1 row' : `${grouped(lacking)} rows`} with no quantity.`);
    }
    return parts.join(' ');
}

const text = (value: ChartValue | undefined): string => (value === undefined ? '' : invariantText(value));
