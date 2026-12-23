// The tables the application holds. A capability of the application computed them and returned their Data Handles; the
// model is told the handles and, through describe_data, their shapes, never their rows. Both halves of the sample make
// the same tables from the same seed: the server answers the model's calls over them, and the page draws them. A real
// application fetches a table by its handle instead.
import { createSnapshot, decimalFromText, ticksFromText, type Snapshot } from '@ex-grid/data';

const desks = ['Rates', 'FX', 'Credit', 'Equities', 'Commodities'] as const;
const months = ['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'] as const;
const centre: Record<(typeof desks)[number], number> = { Rates: 420, FX: -130, Credit: 260, Equities: 610, Commodities: -40 };

interface Trade { readonly desk: string; readonly month: string; readonly trader: string; readonly pnl: string }

// A fixed seed, so every run and both halves hold the same rows. The figures are made up, in cents.
function made(): Trade[] {
    let seed = 7;
    const next = (): number => {
        seed = (seed * 48271) % 2147483647;
        return seed / 2147483647;
    };
    const trades: Trade[] = [];
    for (const month of months) {
        for (const desk of desks) {
            for (let k = 1; k <= 4; k++) {
                const cents = Math.round((centre[desk] / 4 + (next() - 0.5) * 220) * 100);
                trades.push({ desk, month, trader: `${desk.slice(0, 2).toUpperCase()}-${String(k)}`, pnl: centsText(cents) });
            }
        }
    }
    return trades;
}

function centsText(cents: number): string {
    const sign = cents < 0 ? '-' : '';
    const whole = Math.abs(cents);
    return `${sign}${String(Math.trunc(whole / 100))}.${String(whole % 100).padStart(2, '0')}`;
}

const rows = made();

const trades: Snapshot = createSnapshot({
    columns: [
        { name: 'desk', kind: 'text', values: rows.map(row => row.desk) },
        { name: 'month', kind: 'date', values: rows.map(row => ticksFromText(row.month)) },
        { name: 'trader', kind: 'text', values: rows.map(row => row.trader) },
        { name: 'pnl', kind: 'decimal', values: rows.map(row => decimalFromText(row.pnl)) },
    ],
});

// Each month's total of the trades' P&L, summed in cents so no binary fraction creeps in, with the month's budget.
const totals = months.map(month => rows
    .filter(row => row.month === month)
    .reduce((sum, row) => sum + Math.round(Number(row.pnl) * 100), 0));

const monthly: Snapshot = createSnapshot({
    columns: [
        { name: 'month', kind: 'date', values: months.map(month => ticksFromText(month)) },
        { name: 'pnl', kind: 'decimal', values: totals.map(cents => decimalFromText(centsText(cents))) },
        { name: 'budget', kind: 'decimal', values: months.map(() => decimalFromText('1000.00')) },
    ],
});

/** The Data Handles the application's capability returned, and what each holds, as the system prompt tells the model. */
export const handles: Readonly<Record<string, { readonly table: Snapshot; readonly about: string }>> = {
    'h-trades': { table: trades, about: 'every trade booked from July to December 2026: its desk, month, trader and P&L' },
    'h-monthly': { table: monthly, about: 'the total of h-trades\' P&L for each month, with the month\'s budget' },
};

/** The table behind a Data Handle, or `undefined` for a handle the application does not hold. */
export function tables(handle: string): Snapshot | undefined {
    return Object.hasOwn(handles, handle) ? handles[handle]?.table : undefined;
}
