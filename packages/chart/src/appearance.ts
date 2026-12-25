// Each series' look from its Appearance Keys (ADR-0256).
import type { ChartDefinition } from './definition';
import type { AppearanceKeys, MarkerShape, SeriesLook } from './model';
import { elementAt } from './must';

/** The line-style slots the stylesheet defines: solid, dashed, dotted, dash-dot. */
export const lineStyles = 4;

/** The marker shapes there are. */
export const markers = 4;

/** The colour slots the stylesheet defines unless a theme declares more. */
export const defaultColourSlots = 10;

/** The marker shapes in their slots' order: a marker key that is one of them takes its slot (ADR-0811). */
export const markerShapes: readonly MarkerShape[] = Object.freeze(['circle', 'square', 'diamond', 'triangle'] as const);

/** The line patterns by name, in their slots' order: a line-style key that is one of them takes its slot (ADR-0811). */
export const linePatterns: readonly string[] = Object.freeze(['solid', 'dashed', 'dotted', 'dashDotted']);

/** Each series' look, and whether colours repeat. */
export interface Looks {
    /** Each series' look by its identity. */
    readonly looks: ReadonlyMap<string, SeriesLook>;
    /** Whether more colour keys than slots made colours repeat. */
    readonly coloursRepeat: boolean;
}

/** A look of these slots. */
export function seriesLook(colour: number, lineStyle: number, marker: number): SeriesLook {
    return Object.freeze({ colour, lineStyle, marker, shape: elementAt(markerShapes, marker % markers) });
}

// A key's slot: the one it took when first named, or the next.
function slot(table: Map<string, number>, key: string): number {
    const found = table.get(key);
    if (found !== undefined) {
        return found;
    }
    table.set(key, table.size);
    return table.size - 1;
}

// A line-style or a marker key's slot: its own where the key is the name of one (ADR-0811), or the next.
function namedSlot(names: readonly string[], table: Map<string, number>, key: string): number {
    const named = names.indexOf(key);
    return named < 0 ? slot(table, key) % names.length : named;
}

/**
 * Each series' look by its identity, and whether more colour keys than `colourSlots` made colours repeat.
 * A key takes the next slot the first time any series of the definition names it, hidden series included,
 * so the same key keeps the same look when another series is hidden, filtered or added after it. The keys the
 * definition puts first ({@link ChartDefinition.firstKeys}) take theirs before any (ADR-0936). A
 * line-style key or a marker key that is a pattern's or a shape's own name takes that one. A series
 * that sets no line-style key is solid; one that sets no marker key takes a circle.
 */
export function appearanceOf(definition: ChartDefinition, colourSlots = defaultColourSlots): Looks {
    if (!Number.isInteger(colourSlots) || colourSlots < 1) {
        throw new RangeError(`${String(colourSlots)} colour slots is not a count of one at least.`);
    }
    const colours = new Map<string, number>();
    const lines = new Map<string, number>();
    const marks = new Map<string, number>();
    const looks = new Map<string, SeriesLook>();
    const lookOf = (k: AppearanceKeys): SeriesLook => seriesLook(
        slot(colours, k.colour) % colourSlots,
        k.lineStyle === undefined ? 0 : namedSlot(linePatterns, lines, k.lineStyle),
        k.marker === undefined ? 0 : namedSlot(markerShapes, marks, k.marker));
    for (const k of definition.firstKeys) lookOf(k);
    for (const s of definition.series) looks.set(s.id, lookOf(s.effectiveKeys));
    // Two keys of its own series in one slot: a key it only put first is drawn nowhere.
    const own = new Set(definition.series.map(s => s.effectiveKeys.colour));
    const taken = new Set([...looks.values()].map(l => l.colour));
    return Object.freeze({ looks, coloursRepeat: own.size > taken.size });
}
