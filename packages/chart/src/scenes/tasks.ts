// Tasks in rows over an axis of dates or numbers, laid out as a chart (ADR-0962).
import { appearanceOf } from '../appearance';
import type { ChartDefinition } from '../definition';
import { eventNotes, layEvents, placeStrip, stripHeight, type ShownEvent } from '../event-marks';
import type { Box, ChartMetricsResolved } from '../metrics';
import type { ChartSeries, SeriesLook } from '../model';
import { defined, elementAt } from '../must';
import { greatest } from '../numbers';
import {
    categorySlots, englishChangeWords, entryAs, frame, legendItems, legendItemWidth, legendKeysOf, legendRows, pieceOf, placeLegend, positionMap, repeating, ticksUnder, titleOf, unmatched,
    widestNames, type ChartScene, type LegendItem, type Map1, type SceneOptions,
} from '../scene';
import { layTasks, namesBeside } from '../task-layout';
import { countsDays, heldPositions, isMilestone, planOf, tasksOf } from '../tasks';
import { standsAt } from '../values';

// Tasks in rows down the page, over an axis of dates or numbers (ADR-0962): the legend, what happened above the plot, the rows' names beside it and the axis under it.
export function taskScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.tasks, 'how the tasks are drawn');
    const { view = {}, style = {}, legend = {} } = options;
    const { position = 'top', align = 'start' } = legend;
    const { scale, yScale, ...shown } = view;
    const { series } = definition;
    const { lineHeight: lh, padding: pad } = m;
    const hidden = new Set<string>(view.hidden);
    const { looks, coloursRepeat } = appearanceOf(definition, m.colourSlots);
    const lookOf = (s: ChartSeries): SeriesLook => defined(looks.get(s.id), `the look of '${s.id}'`);
    const plan = planOf(series, drawing);

    // The names stand beside the plot as a heat map's do, none wider than its share of the chart.
    const widest = m.width * widestNames;
    const besides = plan.tasks.length === 0 ? 0 : greatest(namesBeside(plan, lh).map(({ name, indent }) => Math.min(widest, indent + m.textWidth(name))));
    const { axis, visible, from, to, plotLeft, plotWidth } = frame(definition, m, shown, hidden, position, englishChangeWords, { left: besides === 0 ? 0 : besides + lh / 2, right: 0, end: 0 });
    // A day is as wide as another, the first and the last whole; by the clock a diamond at either end is whole.
    const days = countsDays(axis);
    const hasMilestone = visible.some(s => tasksOf(s).some(isMilestone));
    const inset = days ? (to > from ? plotWidth / 2 / (to - from + 1) : 0) : hasMilestone ? Math.min(lh * 0.75, plotWidth / 4) : 0;
    const slots = categorySlots(definition, axis, from, to);
    const map = positionMap(axis, slots, from, to, plotLeft, plotWidth, inset);
    const at: Map1 = days ? x => plotLeft + (x - from + 0.5) / (to - from + 1) * plotWidth : map;

    const keys = legendKeysOf(series);
    const items = series.length === 1 ? [] : legendItems(series, keys, elementAt(series, 0).panel, englishChangeWords);
    const width = (item: LegendItem): number => legendItemWidth(item, m);
    const rows = position === 'top' || position === 'bottom' ? legendRows(items, width, plotWidth) : [];
    const band = rows.length === 0 ? 0 : rows.length * lh + pad / 2;
    const under = ticksUnder(axis, style, from, to, new Set(visible.flatMap(heldPositions)), slots, map, map, undefined, { start: plotLeft, length: plotWidth }, m);
    // The tick of a month or a week stands where its first day begins, as the tasks of that day do, and one of every day in the middle of its own.
    const ticked = under.ticks.ticks.map(t => t.position);
    const begins = days && to > from && ticked.every((x, i) => i === 0 || x - elementAt(ticked, i - 1) > 1);
    const tickAt: Map1 = begins ? x => at(x - 0.5) : map;

    const beyond: number[] = [];
    const happened = (visible.length === 0 ? [] : definition.eventMarks).flatMap((mark, event): ShownEvent[] => {
        const stands = standsAt(axis, mark.at);
        if (stands < from || stands > to) {
            beyond.push(event);
            return [];
        }
        return [{ event, x: map(stands) }];
    }).toSorted((a, b) => (a.x === b.x ? a.event - b.event : a.x - b.x));
    const events = layEvents(happened, definition.eventMarks, { x: plotLeft, width: plotWidth }, lh, m.textWidth, m.height);

    const top = pad + (position === 'top' ? band : 0) + stripHeight(events.rows, lh);
    const plot: Box = Object.freeze({ x: plotLeft, y: top, width: plotWidth, height: Math.max(1, m.height - pad - under.band - (position === 'bottom' ? band : 0) - top) });
    const strip = events.rows === 0 ? null : placeStrip(events, definition.eventMarks, plot, plot.y, lh);
    const { tasks, notes: said } = layTasks({
        axis, plan, visible, box: plot, beside: { x: plotLeft - besides - lh / 2, width: widest }, from, to, at, metrics: m,
        grid: Object.freeze([...new Set(ticked.map(days ? x => at(x - 0.5) : map))].filter(x => x > plot.x && x < plot.x + plot.width)),
    });
    const entries = placeLegend(items, rows, position, align, m, plot, position === 'top' ? pad : plot.y + plot.height + under.band + pad / 2, width);
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks,
        panels: Object.freeze([Object.freeze({
            name: elementAt(series, 0).panel, plot, left: null, right: null, zeroY: null, labels: none, volumeOf: null,
            legend: Object.freeze(entries.flatMap(entryAs('task', definition, keys, lookOf, new Set(visible.map(s => s.id))))),
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventRings: none, eventFrames: none,
            // One that has no name draws no line, so the lines are as few as the names (ADR-0815).
            eventStems: Object.freeze((strip === null ? [] : strip.marks).filter(mark => mark.label !== null).map(({ x, y, tone }) => Object.freeze({ x, y1: y, y2: plot.y + plot.height, tone }))),
        })]),
        xTicks: Object.freeze(under.ticks.ticks.map(t => Object.freeze([t.position, tickAt(t.position), t.label] as const))),
        xFrom: from, xTo: to,
        notes: Object.freeze([
            ...definition.notes, ...unmatched(definition, hidden),
            ...(scale === 'categories' || scale === 'logarithmic' ? ['The axis across stays proportional: a task is as long as it takes.'] : []), ...(yScale === 'logarithmic' ? ['The rows of a chart of tasks are on no axis to be logarithmic.'] : []),
            ...said, ...eventNotes(definition.eventMarks, definition.axis, beyond, [], events.unnamed), ...(coloursRepeat ? [repeating] : []),
        ]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: strip, logarithmicX: false, colourKeys: none, sizeKeys: none,
        xTitle: titleOf(axis, undefined, []), xAngle: under.ticks.angle, xGroups: under.groups, xInset: inset,
    });
}
