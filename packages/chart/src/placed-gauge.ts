// Values on dials as they are placed (ADR-0959), and which of them a place on the chart is of. gauge-layout.ts places them.
import type { ChartValue, GaugeShape, ReferenceTone } from './model';
import { elementAt } from './must';
import type { StageCorner } from './placed-stages';

/** How much of the way from a ring to the next the ring takes. */
export const ringShare = 0.7;

/** A text of a gauge: a name, its value, what is under that, or a number of the scale (ADR-0959). */
export interface GaugeText {
    /** The text, whole. */
    readonly text: string;
    /** Where it is written across, in CSS pixels: its start, its middle or its end. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** What stands at `x`. */
    readonly anchor: 'start' | 'middle' | 'end';
    /** What it says. */
    readonly says: 'name' | 'value' | 'under' | 'scale';
    /** How many times as large as the chart's other text it is written. */
    readonly size: number;
}

/** Two circles around one middle, in CSS pixels, and what lies between them. */
export interface GaugeRim {
    /** The outer radius. */
    readonly radius: number;
    /** The inner one. */
    readonly hole: number;
}

/** A stretch of a circle, in turns clockwise from the top. */
export interface GaugeArc {
    /** Where it begins. */
    readonly from: number;
    /** Where it ends. */
    readonly to: number;
}

/** A dial of a gauge, with the scale written round it. */
export interface PlacedDial {
    /** Its middle. */
    readonly middle: StageCorner;
    /** The ring its arcs are on, or that all of its rings are within. */
    readonly rim: GaugeRim;
    /** Where the bands of the Reference Lines stand beside it, or `null` where there are none. */
    readonly bands: GaugeRim | null;
    /** The name over it, and the numbers of the scale there is room for. */
    readonly texts: readonly GaugeText[];
}

/** What a gauge reads at a name, as drawn. */
export interface PlacedGaugeReading {
    /** The series. */
    readonly seriesId: string;
    /** The name, as its place on the axis. */
    readonly position: number;
    /** The place of its point among the series', or `null` where the series has none there. */
    readonly point: number | null;
    /** Its value, or `null` where it is missing. */
    readonly value: ChartValue | null;
    /** What it is of its target, or `null` where there is no share. */
    readonly share: number | null;
    /** The dial it is on, as its place among them. */
    readonly dial: number;
    /** The ring it is on. */
    readonly rim: GaugeRim;
    /** Its arc, or `null` where nothing is drawn, or what is drawn is a needle. */
    readonly arc: GaugeArc | null;
    /** Where a Level's needle points, in turns, or `null`. */
    readonly needle: number | null;
    /** The middle of its arc, where the needle points, or the middle of its dial. */
    readonly middle: StageCorner;
    /** Its value and what it is of, and on a ring its name, where there is room. */
    readonly texts: readonly GaugeText[];
}

/** A Reference Line on the scale of a gauge, in turns clockwise from the top. */
export interface PlacedGaugeLine {
    /** Its name and value. */
    readonly says: string;
    /** Its tone, or `null`. */
    readonly tone: ReferenceTone | null;
    /** Whether it is a band, and not a line. */
    readonly band: boolean;
    /** Where it begins. */
    readonly from: number;
    /** Where it ends; where it begins for a line. */
    readonly to: number;
}

/** A gauge, laid out (ADR-0959). */
export interface PlacedGauge {
    /** The form. */
    readonly as: GaugeShape;
    /** Where every arc's scale begins, in turns clockwise from the top. */
    readonly begins: number;
    /** Where it ends. */
    readonly ends: number;
    /** Where zero is, where it is neither end of the scale, or `null`. */
    readonly zero: number | null;
    /** Where the whole of a target is, or `null` for a series with none. */
    readonly whole: number | null;
    /** The numbers written round each dial, in turns; none where only the ends or nothing has room. */
    readonly ticks: readonly number[];
    /** The Reference Lines. */
    readonly lines: readonly PlacedGaugeLine[];
    /** The dials, one for all the rings; none where they do not fit. */
    readonly dials: readonly PlacedDial[];
    /** What is read at each name, in the axis' order; none where the dials do not fit. */
    readonly readings: readonly PlacedGaugeReading[];
}

/** What a gauge reads at a place of the plot, as its place among what it reads, or −1: that of the dial there, or of the ring. */
export function gaugeAt({ as, dials, readings }: PlacedGauge, x: number, y: number): number {
    return readings.findIndex(({ dial, rim }) => {
        const { middle, rim: whole } = elementAt(dials, dial);
        const away = Math.hypot(x - middle.x, y - middle.y);
        const between = (rim.radius - rim.hole) * (1 / ringShare - 1) / 2;
        return as === 'dials' ? away <= whole.radius : away > rim.hole - between && away <= rim.radius + between;
    });
}
