// The periods a Filter names (ADR-0854). "This month" is a condition with bounds of its own, made on the day it was asked for: as the day turns, or where a view
// saved last month comes back, it is asked for again with today's.

import type { GridFilter } from '../query/filter';
import { filtersEqual, specsEqual } from '../source/filters';
import { conditionsOf, mapFilterSpecs } from '../query/filter-group';
import { isBlank } from '../query/query-engine';
import { periodCondition } from '../chrome/period-condition';
import type { GridHost } from './grid-host';

/** What the periods of a Filter ask of the grid. */
export type PeriodTurnsHost<Row> = Pick<GridHost<Row>,
    'invalidate' | 'options' | 'reports' | 'source' | 'state'>;

// How often a grid filtered by a period looks whether the day has turned, at the longest: a timer for the midnight alone
// is late by as long as the machine slept (ADR-0854).
const dayTurnCheckMs = 600_000;

/** Holds each period in the Filter to its bounds as they are today, looked at again as midnight passes. */
export class PeriodTurns<Row> {
    readonly #grid: PeriodTurnsHost<Row>;
    // The next look at whether the day has turned under a period, and the Filter whose bounds were last asked for again.
    #cancelDayTurn: (() => void) | undefined;
    #staleFilter: GridFilter | undefined;

    constructor(grid: PeriodTurnsHost<Row>) {
        this.#grid = grid;
    }

    /** Holds each period in the Filter to its bounds as they are today (ADR-0854): asked for again where the source's are
     * another day's, as in a view saved last month or as midnight passes. One the source answers with the same bounds is
     * not asked for twice. */
    renew(): void {
        this.#cancelDayTurn?.();
        this.#cancelDayTurn = undefined;
        const { filter } = this.#grid.state;
        if (filter === undefined || [...Object.values(filter.columns), ...(filter.where === undefined ? [] : conditionsOf(filter.where).map(({ spec }) => spec))].every(spec => isBlank(spec.period))) {
            this.#staleFilter = undefined;
            return;
        }
        const now = new Date();
        const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
        // oxlint-disable-next-line ex-grid/no-timer-for-rest -- midnight, not a rest
        this.#cancelDayTurn = this.#grid.reports.clock.setTimer(() => { this.renew(); }, Math.min(dayTurnCheckMs, Math.max(1, midnight - now.getTime())));
        const next = mapFilterSpecs(filter, (name, spec) => {
            const declared = this.#grid.options.columns.find(({ column }) => column.name === name)?.column;
            if (isBlank(spec.period) || declared?.type !== 'date') return spec;
            const today = periodCondition(spec.period, { dateType: declared.dateType, culture: this.#grid.options.culture, temporal: this.#grid.options.temporal });
            return specsEqual(spec, today) ? spec : today;
        });
        if (filtersEqual(filter, next)) {
            this.#staleFilter = undefined;
        } else if (!filtersEqual(filter, this.#staleFilter)) {
            this.#staleFilter = filter;
            this.#grid.source.setFilter(next);
            this.#grid.invalidate();
        }
    }

    /** The grid goes: no period is asked for again. */
    giveUp(): void {
        this.#cancelDayTurn?.();
    }
}
