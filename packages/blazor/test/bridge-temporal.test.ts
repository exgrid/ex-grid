// The dates Blazor's bridge makes of what is typed into a filter (ADR-0350 section 16, note of 2026-12-25), held to
// the ones Temporal itself makes of the same text: `temporal-polyfill`'s, since the Node the tests run on may have no
// Temporal, as the browsers these makers are for have none.
import { Temporal } from 'temporal-polyfill';
import { describe, expect, it } from 'vitest';
import { displayText, type DateType } from '@ex-grid/core';
import { rawText } from '../../core/src/cells/display-text';
import { gridCulture } from '../../core/src/chrome/grid-culture';
import { operandText, readOperand } from '../../core/src/chrome/operand-reading';
import { dateIdentity, dateKey } from '../../core/src/query/dates';
import { bridgeTemporal } from '../src/bridge-temporal';
import { operandOf } from '../src/wire-query';

const typed: readonly (readonly [DateType, string])[] = [
    ['dateOnly', '2026-12-25'], ['dateOnly', '25/12/2026'], ['dateOnly', '0001-01-01'], ['dateOnly', '9999-12-31'], ['dateOnly', '2024-02-29'],
    ['dateTime', '2026-12-25'], ['dateTime', '2026-12-25 13:05:09'], ['dateTime', '25/12/2026 13:05'], ['dateTime', '2026-12-25T13:05:09.1234567'],
    ['dateTime', '2026-12-25T00:00:00.0000001'], ['dateTime', '0001-01-01T00:00:00'], ['dateTime', '9999-12-31T23:59:59.9999999'],
    ['dateTimeOffset', '2026-12-25 13:05:09 +09:00'], ['dateTimeOffset', '2026-12-25T13:05:09.1234567-03:30'], ['dateTimeOffset', '2026-12-25T13:05Z'],
    ['dateTimeOffset', '2026-12-25T00:00:00-00:00'], ['dateTimeOffset', '1969-12-31T23:59:59.5+00:00'], ['dateTimeOffset', '2026-12-25T13:05:09+14:00'],
];

describe('bridgeTemporal', () => {
    it.each(typed)('ADR-0350 section 16: a %s typed as %s is the value Temporal makes of it, to the grid and to .NET', (dateType, text) => {
        const culture = gridCulture('en-GB');
        const read = (temporal: typeof bridgeTemporal): Record<string, unknown> => {
            const { value, refusal } = readOperand('date', text, culture, dateType, temporal);
            return {
                refusal, tag: Object.prototype.toString.call(value), key: dateKey(dateType, value), identity: dateIdentity(value),
                shown: displayText(value), copied: rawText(value), reopened: operandText(value, culture), written: operandOf(value),
            };
        };
        const made = read(bridgeTemporal);
        expect(made).toEqual(read(Temporal));
        expect(made).toMatchObject({ refusal: 'none', written: { type: dateType } });
    });

    it('spine rule 1: a text the core does not write an instant in is refused, never read as some other one', () => {
        for (const text of ['2026-12-25T13:05:09+09:00', '2026-12-25T13:05:09+09:00[Asia/Tokyo]', '2026-12-25T13:05:09.123456789+09:00[+09:00]', '2026-12-25T13:05:09+09:00[+08:00]']) {
            expect(() => bridgeTemporal.ZonedDateTime.from(text)).toThrow(RangeError);
        }
    });
});
