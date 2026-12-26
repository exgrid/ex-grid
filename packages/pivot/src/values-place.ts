// Where Σ Values stands among the fields of an axis (ADR-0782), which decides what a row or a column of the report below
// or above it stands for.

import { entriesIn, isValuesPseudoField, type PivotAxis, type PivotLayout } from '@ex-grid/pivot-engine';

/** How many of an axis' fields Σ Values stands after, or `undefined` where it stands on the other axis or nowhere. */
export function valuesPlaceOn(layout: PivotLayout, axis: PivotAxis): number | undefined {
    const place = entriesIn(layout, axis).findIndex(isValuesPseudoField);
    return place < 0 ? undefined : place;
}
