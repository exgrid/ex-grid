// Rows read on several columns, drawn (ADR-0949): the scales or the frames of the plots, the rows as lines, and the row pointed at over all the others.
// Rows as dots are written as a scatter's marks are. The DOM grows with the series and the bands of their colours, and not with the rows (CH-3).
import type { ChartSeries } from '../model';
import { elementAt } from '../must';
import { bandsOf, dotAt, linesOfRows, profilesOf, type PlacedProfile, type PlacedProfiles } from '../profiles';
import type { ChartScene, SeriesPiece } from '../scene';
import { element, escapeText, lookClasses, markerPath, n } from './svg-markup';

const path = (cls: string, d: string, more: readonly (readonly [string, string])[] = []): string => (d === '' ? '' : element('path', [['class', cls], ...more, ['d', d]]));

const label = (cls: string, x: number, y: number, anchor: string, text: string): string =>
    element('text', [['class', `ex-chart-tick ${cls}`], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor]], escapeText(text));

/** What the rows stand on: a scale up for each column, or the frames of a matrix with its grid lines and its labels; and the columns' names. */
export function scalesMarkup({ as, placed, titles }: PlacedProfiles, lineHeight: number): string {
    const names = titles.map(({ lines, x, y }) => lines.map((line, i) => label('ex-chart-row-title', x, y + i * lineHeight, 'middle', line)).join('')).join('');
    if (as === 'lines') {
        const d = placed.map(({ at, start, end, ticks }) => `M${n(at)},${n(start)}V${n(end)}${ticks.map(t => `M${n(at - lineHeight / 4)},${n(t[1])}H${n(at)}`).join('')}`).join('');
        return element('g', [['class', 'ex-chart-axes']], path('ex-chart-row-scales', d) + names);
    }
    const [standing, lying] = [placed.filter(s => !s.lies), placed.filter(s => s.lies)];
    const grid = standing.flatMap(up => lying.filter(across => across.column !== up.column).map(across =>
        across.ticks.map(t => `M${n(t[1])},${n(up.start)}V${n(up.end)}`).join('') + up.ticks.map(t => `M${n(across.start)},${n(t[1])}H${n(across.end)}`).join(''))).join('');
    const frames = standing.flatMap(up => lying.map(across => `M${n(across.start)},${n(up.end)}H${n(across.end)}V${n(up.start)}H${n(across.start)}Z`)).join('');
    const written = placed.map(({ lies, at, ticks }) => ticks.map(([, along, text]) => (text === null ? ''
        : lies ? label('ex-chart-tick-x', along, at + lineHeight * 0.8, 'middle', text) : label('', at - lineHeight / 3, along, 'end', text))).join('')).join('');
    return element('g', [['class', 'ex-chart-axes']], path('ex-chart-grid', grid) + path('ex-chart-plot', frames) + names + written);
}

/** The labels of the scales the lines run across, over them, each on a halo of the background. */
export const scaleLabelsMarkup = ({ placed }: PlacedProfiles, lineHeight: number): string => element('g', [['class', 'ex-chart-row-labels']],
    placed.map(({ at, ticks }) => ticks.map(([, y, text]) => (text === null ? '' : label('', at - lineHeight / 3, y, 'end', text))).join('')).join(''));

// The colour of a row's line: its series' own, its band's, or grey where it has no value to be coloured by. The palest bands are the background's own colour,
// where a line would not be seen, so every band is mixed with the text's as its key is (.ex-chart-key-ink).
const inkOf = ({ colourDiverging }: SeriesPiece, band: number | null | undefined): string =>
    (band === undefined ? 'currentColor' : band === null ? 'var(--_ex-chart-muted)' : `color-mix(in srgb, var(--_ex-chart-text) 30%, var(--_ex-chart-${colourDiverging ? 'diverge' : 'heat'}-${String(band)}))`);

// Rows without a colour lie under those with one, and the colours' end over their start.
const layerOf = (band: number | null | undefined): number => (typeof band === 'number' ? band : -1);

const bandOf = ({ band, uncoloured }: PlacedProfile): number | null | undefined => (uncoloured ? null : band === null ? undefined : band);

// A row's line from scale to scale, broken where it has no value, and the values that have none beside them, which no line reaches.
function outlineOf(xs: readonly number[], heights: readonly (number | null)[]): { readonly line: string; readonly alone: string } {
    let [line, alone] = ['', ''];
    heights.forEach((y, i) => {
        if (y === null) {
            return;
        }
        const [before, after] = [heights[i - 1], heights[i + 1]];
        const isAfter = before !== undefined && before !== null;
        if (isAfter || (after !== undefined && after !== null)) {
            line += `${isAfter ? 'L' : 'M'}${n(elementAt(xs, i))},${n(y)}`;
        } else {
            // A line of no length with round ends is a dot.
            alone += `M${n(elementAt(xs, i))},${n(y)}h0`;
        }
    });
    return { line, alone };
}

/** The lines of a series, or of its `rows` alone, as one path, or as one a band where they are coloured from a column. */
export function linesMarkup(profiles: PlacedProfiles, piece: SeriesPiece, lines: readonly PlacedProfile[]): string {
    const xs = profiles.placed.map(s => s.at);
    const inks = new Map<number | null | undefined, { line: string; alone: string }>();
    for (const row of lines) {
        const { line, alone } = outlineOf(xs, row.heights);
        const own = inks.get(bandOf(row));
        if (own === undefined) {
            inks.set(bandOf(row), { line, alone });
        } else {
            own.line += line;
            own.alone += alone;
        }
    }
    const drawn = [...inks].toSorted(([a], [b]) => layerOf(a) - layerOf(b)).map(([band, { line, alone }]) =>
        path('ex-chart-row-lines', line, [['stroke', inkOf(piece, band)]]) + path('ex-chart-row-lines ex-chart-row-alone', alone, [['stroke', inkOf(piece, band)]]));
    const isByColour = lines.some(row => bandOf(row) !== undefined);
    return element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}${isByColour ? ' ex-chart-by-colour' : ''}`], ['data-series', piece.id]], drawn.join(''));
}

/** The rows chosen of a series, drawn again as lines over the others. */
export const chosenLinesMarkup = (profiles: PlacedProfiles, s: ChartSeries, piece: SeriesPiece, chosen: ReadonlySet<number>, devicePixelRatio: number): string =>
    linesMarkup(profiles, piece, linesOfRows(profiles, s, devicePixelRatio, chosen));

/** The row read, over every other (ADR-0949): its line bold with a dot on each scale, or the row ringed in every plot it stands in. */
export function rowGuideMarkup(scene: ChartScene, profiles: PlacedProfiles, s: ChartSeries, point: number, lineHeight: number): string {
    const piece = scene.panels.flatMap(p => p.series).find(own => own.id === s.id);
    if (piece === undefined) {
        return '';
    }
    const row = elementAt(profilesOf(s), point);
    const band = bandsOf(profiles, s)(point);
    const ink: readonly [string, string] = ['stroke', inkOf(piece, band)];
    const classes = `ex-chart-guide ${lookClasses(piece.look)}`;
    if (profiles.as === 'lines') {
        const [line] = linesOfRows(profiles, s, 1, new Set([point]));
        if (line === undefined) {
            return '';
        }
        const xs = profiles.placed.map(p => p.at);
        const run = outlineOf(xs, line.heights).line;
        // A line whose colour is a value is edged in the text's, there being pale ones.
        const under = (cls: string, d: string): string => path(`${cls} ex-chart-row-over-halo`, d) + (band === undefined ? '' : path(`${cls} ex-chart-row-over-edge`, d));
        const dots = line.heights.flatMap((y, i) => (y === null ? [] : [`M${n(elementAt(xs, i))},${n(y)}h0`])).join('');
        return element('g', [['class', classes]], under('ex-chart-row-over', run) + path('ex-chart-row-over', run, [ink])
            + under('ex-chart-row-over-dots', dots) + path('ex-chart-row-over-dots', dots, [ink]));
    }
    const rings = scene.panels.flatMap(({ plot }, i) => {
        const at = dotAt(profiles, i, plot, row);
        return at === null ? [] : [markerPath('circle', at.x, at.y, lineHeight / 3)];
    }).join('');
    return element('g', [['class', classes]], path('ex-chart-cell-over ex-chart-cell-over-halo', rings) + (band === undefined ? path('ex-chart-row-ring', rings, [ink]) : path('ex-chart-cell-over', rings)));
}
