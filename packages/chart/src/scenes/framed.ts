// What a chart with a plot of its own is framed by, whichever kind it is: its legend, its keys and the box left for its marks.
import { appearanceOf } from '../appearance';
import type { ChartDefinition } from '../definition';
import type { Box, ChartMetricsResolved } from '../metrics';
import type { ChartSeries, SeriesKind, SeriesLook } from '../model';
import { defined, elementAt } from '../must';
import { keyColumnWidth, keyGap, pointKeys, type ColourKey, type SizeKey } from '../point-scales';
import { wholeColour } from '../profiles';
import {
    englishChangeWords, entryAs, frame, legendItems, legendItemWidth, legendKeysOf, legendRows, placeLegend, type LegendEntry, type LegendItem, type SceneOptions,
} from '../scene';

// What a chart with no axis has beside its marks: the legend, a key for each column a colour is read from over every series' values, and the box left for it.
interface Framed {
    readonly visible: readonly ChartSeries[];
    readonly lookOf: (s: ChartSeries) => SeriesLook;
    readonly coloursRepeat: boolean;
    readonly from: number;
    readonly to: number;
    readonly box: Box;
    readonly legendOf: (kind: SeriesKind) => readonly LegendEntry[];
    readonly colourKeys: readonly ColourKey[];
    readonly sizeKeys: readonly SizeKey[];
}

// What the keys beside a chart with no axis are of, where that is not what its series take from columns, and whether it has a legend.
interface KeysAsked {
    readonly keyed: readonly ChartSeries[];
    readonly hasLegend: boolean;
}

export function framedPieces(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions, asked?: KeysAsked): Framed {
    const { view = {}, legend = {} } = options;
    const { position = 'top', align = 'start' } = asked?.hasLegend === false ? {} : legend;
    const { hidden: hiddenKeys = [] } = view;
    const { looks, coloursRepeat } = appearanceOf(definition, m.colourSlots);
    const lookOf = (s: ChartSeries): SeriesLook => defined(looks.get(s.id), `the look of '${s.id}'`);
    // What it is of is read together, so no range of it is shown, whatever the view asks.
    const { visible, from, to, plotLeft, plotWidth: within } = frame(definition, m, { hidden: hiddenKeys }, new Set<string>(hiddenKeys), position, englishChangeWords, { left: 0, right: 0, end: 0 });
    // A key for each column a colour is read from, over the values of every series, where a scatter has one for each series.
    const keyed = asked !== undefined ? asked.keyed : visible.map((s): ChartSeries => { const colourBy = wholeColour(s, definition.series); return colourBy === undefined ? s : { ...s, colourBy }; })
        .filter((s, i, all) => all.findIndex(o => o.colourBy?.title === s.colourBy?.title && o.colourBy?.centre === s.colourBy?.centre) === i);
    const plotWidth = Math.max(1, within + keyColumnWidth(visible, m) - keyColumnWidth(keyed, m));
    const { lineHeight: lh, padding: pad } = m;
    const keys = legendKeysOf(definition.series);
    const items = asked?.hasLegend === false ? [] : legendItems(definition.series, keys, elementAt(definition.series, 0).panel, englishChangeWords);
    const width = (item: LegendItem): number => legendItemWidth(item, m);
    const rows = position === 'top' || position === 'bottom' ? legendRows(items, width, plotWidth) : [];
    const band = rows.length === 0 ? 0 : rows.length * lh + pad / 2;
    const box: Box = Object.freeze({ x: plotLeft, y: pad + (position === 'top' ? band : 0), width: plotWidth, height: Math.max(1, m.height - 2 * pad - band) });
    const entries = placeLegend(items, rows, position, align, m, box, position === 'top' ? pad : box.y + box.height + pad / 2, width);
    const [colourKeys, sizeKeys] = pointKeys(keyed, plotLeft + plotWidth + keyGap(m), box.y, box.height, m);
    return {
        visible, lookOf, coloursRepeat, from, to, box, colourKeys: Object.freeze(colourKeys), sizeKeys: Object.freeze(sizeKeys),
        legendOf: kind => Object.freeze(entries.flatMap(entryAs(kind, definition, keys, lookOf, new Set(visible.map(s => s.id))))),
    };
}
