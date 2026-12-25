// The numbers a Value Field's Conditional Formats turn on (ADR-0913), gathered over the whole report: the screen holds a Window of
// it, and the lowest and the highest figure may stand on rows it was never sent. A cell's look is then a function of its rule,
// these numbers and its own figure. The C# engine's PivotConditionalScales.

import type { PivotConditionalFormat, PivotScalePlace } from '../layout/conditional-format';
import type { PivotColumnRole, PivotReportForm, PivotRowRole } from '../layout/pivot-enums';
import { elementAt, unreachable } from '../must';
import { pieceUnits, sortedSteps } from '../source/slicing';
import type { PivotReport, PivotRowLabel } from './report';

/** The numbers one Conditional Format turns on in one report (ADR-0913). */
export interface PivotConditionalScale {
    /** The Value Field, by its place in Values. */
    readonly valueField: number;
    /** The rule, by its place among the Value Field's. */
    readonly rule: number;
    /** What the rule's figures come to: the last figure of a `top` rule, the average, each point's number of a Colour Scale, the
     * two ends of a Data Bar, or where each icon after the first begins. Empty where the rule turns on none, a `cell` or an
     * `error` rule, or the report has no figure for it. Absent where the rule cannot be judged: the source answered only some
     * of the rows, and its scale over those would change as the user scrolls. */
    readonly numbers?: readonly number[];
}

/** Whether a row stands for a total, whose cells a rule is over only where it says `all`: a subtotal or the grand total, or the
 * group row that carries its Item's subtotal at the top. A collapsed Item's row is none: nothing stands under it. */
export function isTotalRow(role: PivotRowRole, labels: readonly PivotRowLabel[], form: PivotReportForm): boolean {
    if (role === 'subtotal' || role === 'grandTotal') return true;
    // The Tabular form has a group row for a collapsed Item alone.
    return role === 'group' && form !== 'tabular' && !labels.some(label => label.toggle?.isCollapsed === true);
}

/** Whether a value column stands for a total. */
export function isTotalColumn(role: PivotColumnRole, layoutHasColumns: boolean): boolean {
    // A report with no column field has one column a Value Field, the grand total's, and its Items' figures stand there.
    return layoutHasColumns && role !== 'item';
}

/** The places a rule stands at among its figures, a Data Bar's left-out end being the lower (higher) of 0 and the figures. */
function placesOf(rule: PivotConditionalFormat): readonly (PivotScalePlace | 'low' | 'high')[] {
    switch (rule.kind) {
        case 'colourScale': return rule.points;
        case 'dataBar': return [rule.min ?? 'low', rule.max ?? 'high']; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0913: an end left out is the figures' own or 0
        case 'iconSet': return rule.steps;
        case 'cell': case 'top': case 'average': case 'error': return [];
        default: return unreachable(rule);
    }
}

function needsFigures(rule: PivotConditionalFormat): boolean {
    if (rule.kind === 'top' || rule.kind === 'average') return true;
    return placesOf(rule).some(place => typeof place === 'string' || place.at !== 'number');
}

const needsOrder = (rule: PivotConditionalFormat): boolean => rule.kind === 'top' || placesOf(rule).some(place => typeof place !== 'string' && place.at === 'percentile');

// PERCENTILE.INC over ascending figures, one of them at least.
function percentile(ascending: readonly number[], percent: number): number {
    const rank = (percent / 100) * (ascending.length - 1);
    const below = Math.floor(rank);
    const low = elementAt(ascending, below);
    return below + 1 < ascending.length ? low + (elementAt(ascending, below + 1) - low) * (rank - below) : low;
}

interface Gathered {
    readonly figures: number[];
    sum: number;
    lowest: number;
    highest: number;
}

function numbersOf(rule: PivotConditionalFormat, { figures, sum, lowest, highest }: Gathered, ascending: readonly number[]): readonly number[] {
    if (rule.kind === 'cell' || rule.kind === 'error') return [];
    if (figures.length === 0) return needsFigures(rule) ? [] : placesOf(rule).flatMap(place => (typeof place !== 'string' && place.at === 'number' ? [place.value] : []));
    if (rule.kind === 'average') return [sum / figures.length];
    if (rule.kind === 'top') {
        // N percent is the whole part of that share of the figures, and at least one, as a Sheet's rule (ADR-0770).
        const rank = Math.min(figures.length, rule.percent === true ? Math.max(1, Math.floor((figures.length * rule.count) / 100)) : rule.count);
        return [elementAt(ascending, rule.bottom === true ? rank - 1 : figures.length - rank)];
    }
    return placesOf(rule).map(place => {
        if (place === 'low') return Math.min(0, lowest);
        if (place === 'high') return Math.max(0, highest);
        switch (place.at) {
            case 'min': return lowest;
            case 'max': return highest;
            case 'number': return place.value;
            case 'percent': return lowest + ((highest - lowest) * place.value) / 100;
            case 'percentile': return percentile(ascending, place.value);
            default: return unreachable(place);
        }
    });
}

/** Each Conditional Format's numbers over a report, the Value Fields in their order and each one's rules in theirs, a piece at a
 * time; none for a layout without a rule. */
export function* conditionalScaleSteps(report: PivotReport): Generator<void, readonly PivotConditionalScale[]> {
    const { layout, rows, valueColumns } = report;
    if (layout.values.every(value => value.conditionalFormats === undefined)) return Object.freeze([]);
    // The figures of each Value Field that has a rule in need of them, its Items' cells and every cell.
    const gathered = layout.values.map(({ conditionalFormats: rules = [] }) => {
        const asked = (all: boolean): Gathered | undefined => (rules.some(rule => (rule.cells === 'all') === all && needsFigures(rule))
            ? { figures: [], sum: 0, lowest: Number.POSITIVE_INFINITY, highest: Number.NEGATIVE_INFINITY } : undefined);
        return { items: asked(false), all: asked(true) };
    });
    const isHeld = rows.every(row => row.role !== 'pending');
    if (isHeld && gathered.some(({ items, all }) => items !== undefined || all !== undefined)) {
        const hasColumns = layout.columns.length > 0;
        const totals = valueColumns.map(column => isTotalColumn(column.role, hasColumns));
        const add = (to: Gathered | undefined, figure: number): void => {
            if (to === undefined) return;
            to.figures.push(figure);
            to.sum += figure;
            to.lowest = Math.min(to.lowest, figure);
            to.highest = Math.max(to.highest, figure);
        };
        let read = 0;
        for (const row of rows) {
            if (!row.carriesValues) continue;
            const isTotal = isTotalRow(row.role, row.labels, layout.form);
            for (let c = 0; c < valueColumns.length; c++) {
                const vf = report.valueFieldAt(row, c);
                if (vf < 0) continue;
                const { items, all } = elementAt(gathered, vf);
                if (all === undefined && (items === undefined || isTotal || totals[c] === true)) continue;
                const figure = report.figureAt(row, c);
                if (figure === undefined) continue;
                add(all, figure);
                if (!isTotal && totals[c] !== true) add(items, figure);
            }
            read += valueColumns.length;
            if (read >= pieceUnits) {
                read = 0;
                yield;
            }
        }
    }
    const scales: PivotConditionalScale[] = [];
    for (const [valueField, { conditionalFormats: rules = [] }] of layout.values.entries()) {
        const { items, all } = elementAt(gathered, valueField);
        const ordered = new Map<Gathered, readonly number[]>();
        for (const [index, rule] of rules.entries()) {
            const over = rule.cells === 'all' ? all : items;
            if (!needsFigures(rule) || over === undefined) {
                scales.push(Object.freeze({ valueField, rule: index, numbers: Object.freeze(numbersOf(rule, { figures: [], sum: 0, lowest: 0, highest: 0 }, [])) }));
                continue;
            }
            if (!isHeld) {
                scales.push(Object.freeze({ valueField, rule: index }));
                continue;
            }
            let ascending = ordered.get(over);
            if (ascending === undefined && needsOrder(rule)) {
                ascending = yield* sortedSteps(over.figures, (a, b) => a - b);
                ordered.set(over, ascending);
            }
            scales.push(Object.freeze({ valueField, rule: index, numbers: Object.freeze(numbersOf(rule, over, ascending ?? over.figures)) }));
        }
    }
    return Object.freeze(scales);
}
