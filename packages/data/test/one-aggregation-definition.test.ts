// DA-18's inspection, made a test for the Script Cores, as ExPivot.Components' OneAggregationDefinitionTests makes it
// for .NET: the eleven Aggregations have one definition, in @ex-grid/data, and both ExGrid's Selection Summary
// (@ex-grid/core) and ExPivot's engine (@ex-grid/pivot-engine) answer through it (ADR-0130/0060). Read from their
// sources: each imports the definition from @ex-grid/data, and neither defines a piece of it again. A copy written
// under another name is not seen here: that half of DA-18 stays a reading of the code.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const packages = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function sources(dir: string): readonly { readonly file: string; readonly text: string }[] {
    return fs.readdirSync(dir, { withFileTypes: true, recursive: true })
        .filter(entry => entry.isFile() && entry.name.endsWith('.ts'))
        .map(entry => {
            const file = path.join(entry.parentPath, entry.name);
            return { file: path.relative(packages, file), text: fs.readFileSync(file, 'utf8') };
        });
}

function read(file: string): string {
    return fs.readFileSync(path.join(packages, file), 'utf8');
}

// The pieces of the definition, as a declaration of one would be written: the decimal arithmetic the Aggregations
// are computed in, the folding, merging, finishing and reading of the parts, and the two running sums that carry
// them in double (Neumaier's compensation, Welford's squared deviations).
const definitionPieces: readonly RegExp[] = [
    /\b(function|const|let)\s+(decimalAdd|decimalDivide|decimalCompare|decimalToNumber|decimalCanonical|decimalOfWhole|readAggregate|finishSum|finishExtremes|mergeSum|mergeExtremes|mergeVariance|addToVariance|addExactToSum|addDoubleToSum|addExactToExtremes|addDoubleToExtremes|sumToInexact|neumaier|addCompensated)\b/,
    /\bcompensation\s*\+=/,
    /\bm2\s*\+=/,
];

describe('DA-18: one definition of the Aggregations', () => {
    it('ADR-0130 / DA-18: the Selection Summary folds its cells into @ex-grid/data\'s accumulator and reads them there', () => {
        const summary = read('core/src/summary/summary-accumulator.ts');
        expect(summary).toMatch(/import \{[^}]*\bAggregateAccumulator\b[^}]*\} from '@ex-grid\/data'/);
        expect(summary).toMatch(/#accumulator\.read\(/);
    });

    it('ADR-0060 / DA-18: ExPivot\'s engine folds, merges, finishes and reads every Aggregation through @ex-grid/data', () => {
        const parts = read('pivot-engine/src/aggregates/parts.ts');
        for (const piece of ['readAggregate', 'finishSum', 'finishExtremes', 'mergeSum', 'mergeExtremes', 'mergeVariance', 'addExactToSum', 'addToVariance']) {
            expect(parts, piece).toMatch(new RegExp(`import \\{[^}]*\\b${piece}\\b[^}]*\\} from '@ex-grid/data'`));
        }
        // The two of ExPivot's own, read from Tallies rather than from these parts, are all it adds (ADR-0880).
        expect(read('pivot-engine/src/layout/pivot-enums.ts')).toMatch(/export type PivotAggregation = Aggregation \| 'distinctCount' \| 'median';/);
    });

    it('ADR-0130 / DA-18: neither defines a piece of the definition of its own again', () => {
        const found = [...sources(path.join(packages, 'core/src')), ...sources(path.join(packages, 'pivot-engine/src'))]
            .flatMap(({ file, text }) => definitionPieces.filter(piece => piece.test(text)).map(piece => `${file}: ${piece.source}`));
        expect(found).toEqual([]);
    });

    it('DA-18: the test above sees a piece where one is written', () => {
        const pieces = sources(path.join(packages, 'data/src/aggregates')).map(({ text }) => text).join('\n');
        for (const piece of definitionPieces) expect(pieces, piece.source).toMatch(piece);
    });
});
