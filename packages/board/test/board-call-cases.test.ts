// Runs the shared cases of the draw_board tool's call (tests/cases/board/, kind boardCall; ADR-0720, ADR-0370 section 3),
// which xUnit runs against ExBoard's BoardSpec.Answer as well: a call answered as the tool answers the AI, accepted or
// refused, in the same words on both sides. tests/cases/README.md says what a file holds.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CellAddress, type SheetMoment } from '@ex-grid/sheet-engine';
import { answerBoardSpec, BoardDiff, type BoardSpecAnswer } from '../src/index';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../tests/cases/board');

interface CallCase {
    readonly name: string;
    readonly call: string;
    /** The call drawn before, on which `diff` was made (ADR-0722). */
    readonly drawn?: string;
    /** The Board Diff the user made on `drawn`. */
    readonly diff?: string;
    /** The width the host draws the Board at (ADR-0892). */
    readonly width?: number;
    /** Whether the host has an AI that answers AI Columns (ADR-0893). */
    readonly asks?: boolean;
    readonly accepted: boolean;
    readonly text: string;
    /** The cells the call changes, as the host is told (ADR-0890). */
    readonly revisions?: readonly unknown[];
    /** A sheet of the Board as a file writes it (ADR-0891): `now` as a date and time, each column's width by `Sheet!A`, what cells
     * of its first Sheet show, and the format each table's column takes, by `table.column`. */
    readonly file?: {
        readonly view: string; readonly now?: string; readonly widths: Readonly<Record<string, number>>; readonly shown: Readonly<Record<string, string>>;
        readonly formats: Readonly<Record<string, string | null>>;
    };
}

function moment(written: string): SheetMoment {
    const at = new Date(`${written}Z`);
    return {
        year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate(),
        hour: at.getUTCHours(), minute: at.getUTCMinutes(), second: at.getUTCSeconds(), millisecond: at.getUTCMilliseconds(),
    };
}

/** What the file the case names holds of what the case says it does, to be compared with it. */
function asFile(answer: BoardSpecAnswer, file: NonNullable<CallCase['file']>): unknown {
    const view = answer.bound?.view(file.view);
    if (view?.kind !== 'sheet') throw new Error(`The Board has no sheet '${file.view}'.`);
    const workbook = view.toWorkbook(file.now === undefined ? undefined : moment(file.now));
    const widths: Record<string, number> = {};
    for (const sheet of workbook.sheets) {
        for (let column = 0; column < 26; column++) {
            const width = sheet.getColumnWidth(column)?.width;
            if (width !== undefined) widths[`${sheet.name}!${CellAddress.columnName(column)}`] = Math.round(width * 1e6) / 1e6;
        }
    }
    const shown = Object.keys(file.shown).map(at => [at, workbook.sheets[0]?.getDisplay(CellAddress.parse(at), 60).text] as const);
    const formats = Object.keys(file.formats).map(at => {
        const [table = '', column = ''] = at.split('.');
        const format = view.linkedTableFormat(table, column);
        return [at, format === undefined ? null : format.code] as const;
    });
    return { ...file, widths, shown: Object.fromEntries(shown), formats: Object.fromEntries(formats) };
}

const files = fs.readdirSync(root).filter(file => file.endsWith('.json')).toSorted();
for (const file of files) {
    const document = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) as { kind?: string; cases: readonly CallCase[] };
    if (document.kind !== 'boardCall') continue;
    describe(`${file} (boardCall)`, () => {
        for (const entry of document.cases) {
            it(entry.name, () => {
                // These cases' host knows no Data Handle: every input is bound by value, or refused.
                const drawn = entry.drawn === undefined ? undefined : answerBoardSpec(entry.drawn, () => undefined, { asks: entry.asks === true }).board;
                const options = {
                    ...(drawn === undefined || entry.diff === undefined ? {} : { drawn, diff: BoardDiff.read(entry.diff) }),
                    ...(entry.width === undefined ? {} : { width: entry.width }), asks: entry.asks === true,
                };
                const answer = answerBoardSpec(entry.call, () => undefined, options);
                expect({ accepted: answer.accepted, text: answer.text }).toEqual({ accepted: entry.accepted, text: entry.text });
                if (entry.revisions !== undefined) expect(answer.revisions).toEqual(entry.revisions);
                if (entry.file !== undefined) expect(asFile(answer, entry.file)).toEqual(entry.file);
            });
        }
    });
}
