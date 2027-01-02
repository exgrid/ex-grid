// A double written as ExPivot.Xlsx writes it with the invariant culture (ADR-0370, section 2), so that a written part
// reads alike in both packages.

import { roundTrip as invariantText } from '../../shared/src/invariant';

/** C#'s `ToString("R", CultureInfo.InvariantCulture)` of a finite double. One that is not finite is refused: no number of a
 * workbook holds it. */
export function roundTrip(value: number): string {
    if (!Number.isFinite(value)) throw new RangeError(`${String(value)} is not a finite number.`);
    return invariantText(value);
}
