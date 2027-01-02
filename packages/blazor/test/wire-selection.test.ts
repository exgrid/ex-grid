// What a grid raises of its Selection, as every product's bridge writes it for .NET.
import { describe, expect, it } from 'vitest';
import { wireSelection, wireSummary } from '../src/wire-selection';

describe('a Selection as .NET reads it (ADR-0201\'s note of 2026-10-27)', () => {
    it('ADR-0201: no Selection crosses as no range and no Focus, which .NET reads as the empty Selection', () => {
        expect(wireSelection({ ranges: [], focus: undefined, focusRange: undefined })).toEqual({ ranges: [], focus: null, focusRangeIndex: 0 });
    });

    it('ADR-0052: the range holding the Focus is named by identity, so of two alike rectangles the one that holds it is named', () => {
        const first = { topRow: 1, leftColumn: 1, rowCount: 1, columnCount: 1 };
        const second = { ...first };
        expect(wireSelection({ ranges: [first, second], focus: { row: 1, column: 1 }, focusRange: second })).toEqual({
            ranges: [first, second], focus: { row: 1, column: 1 }, focusRangeIndex: 1,
        });
    });
});

describe('a Selection Summary as ExPivot\'s and ExSheet\'s .NET read it', () => {
    const request = { ranges: [], columns: ['A'], rowSequenceVersion: 1, figures: ['sum' as const], focus: undefined };

    it('ADR-0370 s1: an exact figure crosses as its decimal\'s digits, which no JSON number holds, and any other as it is', () => {
        const figures = {
            sum: { kind: 'number' as const, number: 0.3, exact: { mantissa: 12345678901234567891n, scale: 2 } },
            average: { kind: 'number' as const, number: 0.5, exact: undefined },
            min: { kind: 'empty' as const },
        };
        expect(wireSummary({ status: 'answered', request, result: { kind: 'answered', figures, texts: { sum: '0.30' } } }, asked => asked.columns)).toEqual({
            status: 'answered', request: ['A'],
            result: { figures: { sum: { kind: 'number', exact: '123456789012345678.91' }, average: { kind: 'number', number: 0.5 }, min: { kind: 'empty' } }, texts: { sum: '0.30' } },
        });
    });

    it('ADR-0370 s1: a question declined crosses as its reason, and no question and no answer as null', () => {
        expect(wireSummary({ status: 'declined', request, result: { kind: 'declined', reason: 'Too many cells.' } }, () => 'asked')).toEqual({ status: 'declined', request: 'asked', result: { reason: 'Too many cells.' } });
        expect(wireSummary({ status: 'none', request: undefined, result: undefined }, () => 'asked')).toEqual({ status: 'none', request: null, result: null });
    });
});
