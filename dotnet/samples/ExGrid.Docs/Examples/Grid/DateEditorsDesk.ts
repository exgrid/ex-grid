import { useCallback, useState } from 'react';
import { Temporal } from 'temporal-polyfill';
import { GridSource, type GridColumn, type GridEditIntent } from '@ex-grid/core';

interface DatedTrade {
    readonly id: number;
    readonly instrument: string;
    readonly traded: Temporal.PlainDate | null;
    readonly settles: Temporal.PlainDate | null;
    readonly booked: Temporal.PlainDateTime | null;
}

const day = (text: string): Temporal.PlainDate => Temporal.PlainDate.from(text);
const time = (text: string): Temporal.PlainDateTime => Temporal.PlainDateTime.from(text);

const trades: readonly DatedTrade[] = [
    { id: 1, instrument: 'UST 10Y', traded: day('2026-12-21'), settles: day('2026-12-22'), booked: time('2026-12-21T09:31:05') },
    { id: 2, instrument: 'Bund 5Y', traded: day('2026-12-21'), settles: day('2026-12-23'), booked: time('2026-12-21T11:02:40') },
    { id: 3, instrument: 'Gilt 30Y', traded: day('2026-12-22'), settles: day('2026-12-23'), booked: time('2026-12-22T08:15:00') },
    { id: 4, instrument: 'JGB 10Y', traded: day('2026-12-23'), settles: null, booked: time('2026-12-23T01:45:30') },
    { id: 5, instrument: 'CDX IG', traded: day('2026-12-23'), settles: null, booked: null },
    { id: 6, instrument: 'SPX Dec', traded: null, settles: null, booked: null },
];

const columns: readonly GridColumn<DatedTrade>[] = [
    { name: 'Id', type: 'number', value: t => t.id, width: 60, align: 'left' },
    { name: 'Instrument', type: 'text', value: t => t.instrument, width: 130 },
    { name: 'Traded', type: 'date', dateType: 'dateOnly', value: t => t.traded, width: 130, editable: true, editor: { kind: 'date' } },
    // No day outside the quarter: the calendar strikes them out, and one typed is refused with the reason.
    { name: 'Settles', type: 'date', dateType: 'dateOnly', value: t => t.settles, width: 130, editable: true,
        editor: { kind: 'date', min: '2026-12-15', max: '2027-01-15' } },
    // A date and time keeps its time as another day is chosen.
    { name: 'Booked', type: 'date', value: t => t.booked, width: 210, editable: true, editor: { kind: 'date' } },
];

const fields = { Traded: 'traded', Settles: 'settles', Booked: 'booked' } as const;

/** The trades the three Chromes show: their source, their columns, and what an edit does to them. */
export function useDateEditors() {
    const [source] = useState(() => GridSource.from(trades));
    const [message, setMessage] = useState('Press F2 or double-click a date.');

    // `read` is a Temporal.PlainDate where the column holds days, a Temporal.PlainDateTime where it holds dates and
    // times, or null for a Blank.
    const onEdit = useCallback((edit: GridEditIntent<DatedTrade>) => {
        source.replaceRow(edit.row, { ...edit.row, [fields[edit.column as keyof typeof fields]]: edit.read });
        setMessage(`Trade ${String(edit.row.id)}: ${edit.column} is ${edit.value === '' ? 'blank' : edit.value}.`);
    }, [source]);

    return { source, columns, message, onEdit, temporal: Temporal };
}
