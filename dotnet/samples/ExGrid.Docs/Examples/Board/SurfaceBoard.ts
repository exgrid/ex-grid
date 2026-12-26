import { answerBoardSpec, type BoardSpecAnswer } from '@ex-grid/board';
import { createSnapshot, decimalFromText, type Snapshot } from '@ex-grid/data';

/** A draw_board call that draws a volatility surface for the currency pair selected in a grid beside it, and under them a book's P&L by two
 * moves at once as a contour map. */
export const surfaceCall = `{"board": {"version": 1, "title": "Options, 26 December",
  "inputs": {
    "pairs": {"columns": [{"name": "pair", "type": "text"}, {"name": "atm", "type": "decimal"}, {"name": "vega", "type": "decimal"}]},
    "vols": {"columns": [{"name": "pair", "type": "text"}, {"name": "tenor", "type": "text"}, {"name": "delta", "type": "text"}, {"name": "vol", "type": "decimal"}]},
    "moves": {"columns": [{"name": "equity", "type": "integer"}, {"name": "rates", "type": "integer"}, {"name": "pnl", "type": "decimal"}]}},
  "views": [
    {"id": "pairs", "title": "Currency pairs", "grid": {"data": "pairs",
      "columns": [{"column": "pair", "header": "Pair", "width": 90}, {"column": "atm", "header": "1Y ATM", "format": "0.00", "width": 100},
        {"column": "vega", "header": "Vega", "format": "#,##0", "width": 90}]}},
    {"id": "smile", "title": "Volatility by tenor and delta", "chart": {"version": 1,
      "surface": {"data": "vols", "x": "tenor", "y": "delta", "z": "vol", "xTitle": "Tenor", "yTitle": "Delta", "zTitle": "Volatility", "zFormat": "0.00"}}},
    {"id": "stress", "title": "P&L by a move in equities and in rates", "chart": {"version": 1,
      "surface": {"data": "moves", "x": "equity", "y": "rates", "z": "pnl", "xTitle": "Equities, %", "yTitle": "Rates, bp", "zTitle": "P&L", "zFormat": "#,##0", "centre": 0, "flat": true}}}],
  "layout": [{"views": ["pairs", "smile"], "widths": [2, 4], "height": 380}, {"views": ["stress"], "height": 340}],
  "links": [{"from": "pairs", "to": ["smile"], "on": ["pair"]}]},
 "data": {"pairs": "h-7e30", "vols": "h-7e31", "moves": "h-7e32"}}`;

// What a pair's quotes are made from, in hundredths of a point: its level, its slope from puts to calls, its curve, and its rise along the tenors.
const quoted = [
    { pair: 'EURUSD', level: 720, skew: 6, curve: 9, rise: 9, vega: 184_000 }, { pair: 'USDJPY', level: 960, skew: -16, curve: 11, rise: -6, vega: -92_000 },
    { pair: 'GBPUSD', level: 810, skew: -9, curve: 10, rise: 12, vega: 61_000 }, { pair: 'AUDUSD', level: 1_040, skew: -12, curve: 12, rise: 5, vega: 47_000 },
];
const tenors = ['1W', '1M', '3M', '6M', '1Y', '2Y'];
const deltas = ['10P', '25P', 'ATM', '25C', '10C'];
const vol = ({ level, skew, curve, rise }: (typeof quoted)[number], tenor: number, delta: number) => ({
    mantissa: BigInt(level + skew * (delta - 2) * (tenor + 2) + curve * (delta - 2) ** 2 * 2 + rise * tenor * 3), scale: 2,
});

// The tables behind the handles: a row a pair, a row a pair, tenor and delta, and a row a pair of moves.
const pairs: Snapshot = createSnapshot({
    columns: [
        { name: 'pair', kind: 'text', values: quoted.map(one => one.pair) },
        { name: 'atm', kind: 'decimal', values: quoted.map(one => vol(one, 4, 2)) },
        { name: 'vega', kind: 'decimal', values: quoted.map(one => decimalFromText(String(one.vega))) },
    ],
});
const quotes = quoted.flatMap(one => tenors.flatMap((tenor, t) => deltas.map((delta, d) => ({ pair: one.pair, tenor, delta, vol: vol(one, t, d) }))));
const vols: Snapshot = createSnapshot({
    columns: [
        { name: 'pair', kind: 'text', values: quotes.map(quote => quote.pair) },
        { name: 'tenor', kind: 'text', values: quotes.map(quote => quote.tenor) },
        { name: 'delta', kind: 'text', values: quotes.map(quote => quote.delta) },
        { name: 'vol', kind: 'decimal', values: quotes.map(quote => quote.vol) },
    ],
});
// Short options on equities and long a bond: it loses either way in equities, and as rates rise.
const steps = Array.from({ length: 9 }, (_, i) => i - 4);
const cells = steps.flatMap(e => steps.map(r => ({ equity: e * 5, rates: r * 25 })));
const moves: Snapshot = createSnapshot({
    columns: [
        { name: 'equity', kind: 'integer', values: cells.map(({ equity }) => BigInt(equity)) },
        { name: 'rates', kind: 'integer', values: cells.map(({ rates }) => BigInt(rates)) },
        { name: 'pnl', kind: 'decimal', values: cells.map(({ equity: e, rates: r }) => decimalFromText(String(60_000 + 2_000 * e - 900 * e * e - 1_800 * r + 20 * e * r))) },
    ],
});
const handles = new Map([['h-7e30', pairs], ['h-7e31', vols], ['h-7e32', moves]]);

/** What the tool answers the model: the Board said in words, the surface that waits for a pair and why, and where the other is lowest and
 * highest; or one sentence naming the path and the reason. */
export function answer(call: string): BoardSpecAnswer {
    return answerBoardSpec(call, handle => handles.get(handle));
}
