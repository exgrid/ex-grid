// Runs the shared cases of describe_data (tests/cases/board/, kind dataDescription; ADR-0720, ADR-0370 section 3), which
// xUnit runs against ExBoard's BoardSpec.Describe as well: a table described without its rows, or the tool's refusal,
// in the same words on both sides. tests/cases/README.md says what a file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BoardInput, readJsonText } from '@ex-grid/data';
import { answerDescribeData, describeSnapshot } from '../src/index';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/board');

interface DescriptionCase {
    readonly name: string;
    readonly declared?: readonly { readonly name: string; readonly type: string }[];
    readonly rows?: string;
    readonly call?: string;
    readonly accepted?: boolean;
    readonly text: string;
}

const files = fs.readdirSync(root).filter(file => file.endsWith('.json')).toSorted();
for (const file of files) {
    const document = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) as { kind?: string; cases: readonly DescriptionCase[] };
    if (document.kind !== 'dataDescription') continue;
    describe(`${file} (dataDescription)`, () => {
        for (const entry of document.cases) {
            it(entry.name, () => {
                if (entry.call !== undefined) {
                    // These cases' host knows no Data Handle.
                    const answer = answerDescribeData(entry.call, () => undefined);
                    expect({ accepted: answer.accepted, text: answer.text }).toEqual({ accepted: entry.accepted, text: entry.text });
                    return;
                }
                if (entry.declared === undefined || entry.rows === undefined) throw new Error(`${entry.name} has neither a call nor a table.`);
                const input = BoardInput.read('table', readJsonText(JSON.stringify({ columns: entry.declared })), 'inputs.table');
                expect(describeSnapshot(input.fromJson(entry.rows))).toBe(entry.text);
            });
        }
    });
}
