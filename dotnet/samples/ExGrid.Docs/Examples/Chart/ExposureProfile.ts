import { Temporal } from 'temporal-polyfill';
import { ChartDefinition, datePosition, type ChartSeriesOptions } from '@ex-grid/chart';

const start = Temporal.PlainDate.from('2026-10-30');

/** Expected exposure over ten years, monthly: a hump, `scale` high. Fixed sample values, computed from no model. */
function hump(id: string, name: string, scale: number): ChartSeriesOptions {
    return {
        id, name, kind: 'level', formatCode: '#,##0.00',
        points: Array.from({ length: 121 }, (_, m) => ({
            x: datePosition(start.add({ months: m })),
            y: Math.round(scale * Math.sin(Math.PI * m / 120) * (1 + 0.6 * Math.exp(-(((m - 36) / 18) ** 2))) * 100) / 100,
        })),
    };
}

/** The exposure of a counterparty before and after a trade. */
export const exposure = new ChartDefinition({
    axis: { values: 'dates', title: 'Date' },
    series: [hump('epe-before', 'EPE · Before', 10), hump('epe-after', 'EPE · After', 7)],
});
