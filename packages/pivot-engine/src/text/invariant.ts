// The invariant culture's conventions, which a value's raw, locale-free text is written in: what a copy carries and a
// grid's raw form reads back (ADR-0060).

import { heldCulture } from '@ex-grid/data';
import type { DateCulture, NumberCulture } from '../culture/culture-data';
import { defined } from '../must';

const invariant = defined(heldCulture('invariant'), 'the invariant culture');

/** The invariant culture's number conventions. */
export const invariantNumbers: NumberCulture = invariant.number;

/** The invariant culture's date conventions. */
export const invariantDates: DateCulture = invariant.date;
