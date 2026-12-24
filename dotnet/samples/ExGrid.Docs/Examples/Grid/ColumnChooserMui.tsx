import { useMemo, useRef, useState, type ReactElement } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { Temporal } from 'temporal-polyfill';
import { GridSource, type ColumnChoice, type GridColumn, type GridHandle, type GridHeaderGroup } from '@ex-grid/core';
import { MuiExGrid } from '@ex-grid/mui';
import { samplePositions, type Position } from './Positions';

const source = GridSource.from(samplePositions());
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const share = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 });

const all: readonly GridColumn<Position>[] = [
    { name: 'Id', type: 'number', value: p => p.id, align: 'left' },
    { name: 'Instrument', type: 'text', value: p => p.instrument, width: 120 },
    { name: 'Desk', type: 'text', value: p => p.desk, width: 100 },
    { name: 'Trader', type: 'text', value: p => p.trader, width: 110 },
    { name: 'Quantity', type: 'number', value: p => p.quantity, format: v => whole.format(v as number) },
    { name: 'Cost', type: 'number', value: p => p.cost, format: v => money.format(v as number) },
    { name: 'Price', type: 'number', value: p => p.price, format: v => money.format(v as number) },
    { name: 'Pnl', type: 'number', value: p => p.pnl, header: 'P&L', width: 132, format: v => money.format(v as number) },
    { name: 'LimitUsed', type: 'number', value: p => p.limitUsed, header: 'Limit used', format: v => share.format(v as number) },
    { name: 'TradeDate', type: 'date', value: p => p.tradeDate, header: 'Trade date', dateType: 'dateOnly' },
    { name: 'Hedged', type: 'boolean', value: p => p.hedged },
];

const valuation: readonly string[] = ['Quantity', 'Cost', 'Price', 'Pnl', 'LimitUsed'];
const choiceOf = ({ name, header }: GridColumn<Position>): ColumnChoice => ({
    name, required: name === 'Id', ...(header === undefined ? {} : { header }), ...(valuation.includes(name) ? { groups: ['Valuation'] } : {}),
});

const declared = (name: string): GridColumn<Position> => {
    const column = all.find(each => each.name === name);
    if (column === undefined) throw new Error(`No column is named '${name}'.`);
    return column;
};

// What is shown, every column's place and how many are pinned are yours to hold; the panel answers with all three at once.
export default function ColumnChooserMui(): ReactElement {
    const grid = useRef<GridHandle<Position>>(null);
    const [view, setView] = useState(() => ({
        columns: ['Id', 'Instrument', 'Desk', 'Quantity', 'Price', 'Pnl', 'TradeDate'] as readonly string[],
        order: all.map(column => column.name) as readonly string[],
        pinnedCount: 2,
    }));
    const columns = useMemo(() => view.columns.map(declared), [view]);
    const choices = useMemo(() => view.order.map(name => choiceOf(declared(name))), [view]);
    // A group may only name columns that are shown.
    const groups = useMemo((): readonly GridHeaderGroup[] => {
        const shown = valuation.filter(name => view.columns.includes(name));
        return shown.length > 0 ? [{ label: 'Valuation', columns: shown }] : [];
    }, [view]);
    return (
        <>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
                <Button size="small" variant="outlined" onClick={() => { grid.current?.openColumnPanel(); }}>Columns…</Button>
                <Typography variant="body2">{view.columns.length} of {all.length} shown</Typography>
            </Stack>
            <MuiExGrid ref={grid} source={source} columns={columns} headerGroups={groups} pinnedColumnCount={view.pinnedCount} temporal={Temporal}
                columnChoices={choices} onColumnsChosen={setView} viewportHeight={400} viewportWidth="stretch" />
        </>
    );
}
