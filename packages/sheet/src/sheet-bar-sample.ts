// A Data Bar drawn beside its name: in the Data Bars list, the rule dialog's preview and the Rules Manager (ADR-0772 section
// 5). A picture of the bar's colours, its axis and its direction, and of no cell: a cell's own bar is a Cell Bar (ADR-0771).

import type { DataBar } from '@ex-grid/sheet-engine';

/** What a sample shows of a Data Bar, its colours as CSS paints them. */
export interface SheetBarSample {
    readonly isGradient: boolean;
    readonly colour: string;
    readonly borderColour: string | undefined;
    readonly negativeColour: string;
    readonly negativeBorderColour: string | undefined;
    /** Where the axis stands, as a share of the sample's width, and its colour; `undefined` for a bar with no axis, drawn with no negative number. */
    readonly axis: { readonly at: number; readonly colour: string } | undefined;
    /** Whether positive numbers run from right to left. */
    readonly isMirrored: boolean;
}

// Where the sample's axis stands when Excel places it by the numbers.
const automaticAxisAt = 0.35;

/** What the sample of `bar` shows. */
export function sampleOf(bar: DataBar): SheetBarSample {
    const colour = bar.colour.toString();
    const borderColour = bar.borderColour?.toString();
    return {
        isGradient: bar.gradient, colour, borderColour,
        negativeColour: bar.negativeColour === undefined ? colour : bar.negativeColour.toString(),
        negativeBorderColour: bar.negativeBorderColour === undefined ? borderColour : bar.negativeBorderColour.toString(),
        axis: bar.axis === 'none' ? undefined : { at: bar.axis === 'middle' ? 0.5 : automaticAxisAt, colour: bar.axisColour.toString() },
        isMirrored: bar.direction === 'rightToLeft',
    };
}

/** The elements of the sample, for a box they are placed in: a positive bar, to `longest` of its width, and where there is an axis a negative one and the axis. */
export function barSample(doc: Document, sample: SheetBarSample, longest = 0.85): HTMLElement[] {
    const { axis, isMirrored } = sample;
    const origin = axis === undefined ? 0 : axis.at;
    const place = (element: HTMLElement, from: number, to: number): HTMLElement => {
        element.style.left = `${String(100 * (isMirrored ? 1 - to : from))}%`;
        element.style.right = `${String(100 * (isMirrored ? from : 1 - to))}%`;
        return element;
    };
    const band = (from: number, to: number, isLeft: boolean, colour: string, border: string | undefined): HTMLElement => {
        const made = doc.createElement('span');
        made.className = 'ex-sheet-bar-sample';
        made.style.border = `1px solid ${border === undefined ? 'transparent' : border}`;
        if (sample.isGradient) made.style.backgroundImage = `linear-gradient(to ${isLeft === isMirrored ? 'right' : 'left'}, ${colour}, color-mix(in srgb, ${colour} 10%, transparent))`;
        else made.style.backgroundColor = colour;
        return place(made, from, to);
    };
    const positive = band(origin, longest, false, sample.colour, sample.borderColour);
    if (axis === undefined) return [positive];
    const line = doc.createElement('span');
    line.className = 'ex-sheet-bar-sample-axis';
    line.style.borderLeft = `1px dashed ${axis.colour}`;
    return [band(origin / 2, origin, true, sample.negativeColour, sample.negativeBorderColour), positive, place(line, origin, 1)];
}

/** The positive bar alone, over the whole of its box, as the Data Bars list shows a ready one. */
export function barPicture(doc: Document, bar: DataBar): HTMLElement {
    const picture = doc.createElement('span');
    picture.className = 'ex-sheet-bar-picture';
    picture.setAttribute('aria-hidden', 'true');
    picture.append(...barSample(doc, { ...sampleOf(bar), axis: undefined }, 1));
    return picture;
}
