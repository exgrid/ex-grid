// Runs the shared cases of the draw_board tool's call (tests/cases/board/, kind boardCall; ADR-0720, ADR-0370 section 3),
// which xUnit runs against ExBoard's BoardSpec.Answer as well: a call answered as the tool answers the AI, accepted or
// refused, in the same words on both sides. tests/cases/README.md says what a file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { answerBoardSpec, BoardDiff } from '../src/index';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/board');

interface CallCase {
    readonly name: string;
    readonly call: string;
    /** The call drawn before, on which `diff` was made (ADR-0722). */
    readonly drawn?: string;
    /** The Board Diff the user made on `drawn`. */
    readonly diff?: string;
    readonly accepted: boolean;
    readonly text: string;
    /** The cells the call changes, as the host is told (ADR-0890). */
    readonly revisions?: readonly unknown[];
}

const files = fs.readdirSync(root).filter(file => file.endsWith('.json')).toSorted();
for (const file of files) {
    const document = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) as { kind?: string; cases: readonly CallCase[] };
    if (document.kind !== 'boardCall') continue;
    describe(`${file} (boardCall)`, () => {
        for (const entry of document.cases) {
            it(entry.name, () => {
                // These cases' host knows no Data Handle: every input is bound by value, or refused.
                const drawn = entry.drawn === undefined ? undefined : answerBoardSpec(entry.drawn, () => undefined).board;
                const options = drawn === undefined || entry.diff === undefined ? {} : { drawn, diff: BoardDiff.read(entry.diff) };
                const answer = answerBoardSpec(entry.call, () => undefined, options);
                expect({ accepted: answer.accepted, text: answer.text }).toEqual({ accepted: entry.accepted, text: entry.text });
                if (entry.revisions !== undefined) expect(answer.revisions).toEqual(entry.revisions);
            });
        }
    });
}
