// Layer 1: the shared cases of a whole report written as text (tests/cases/pivot/report-files.json; ADR-0886), kind
// "pivotReportFile", against the TypeScript engine; ExPivot.Engine's runner is PivotReportFileCaseTests.cs, which writes the
// answers.
import { describe, expect, it } from 'vitest';
import {
    LocalPivotReportSource, pivotReportCsv, pivotReportHtml, pivotReportTable, PivotTableError, pivotWordIdList, type PivotCsvOptions, type PivotHtmlOptions,
    type PivotReportSettings,
} from '../src/index';
import { array, caseFiles, inherited, layoutOf, must, text, wordsOf, type Json, type JsonObject } from './cases';
import { open } from './source-cases';

function settingsOf(file: JsonObject, entry: JsonObject): PivotReportSettings {
    const label = wordsOf(inherited(file, entry, 'words'));
    const words: Record<string, string> = {};
    if (label !== undefined) {
        for (const id of pivotWordIdList()) {
            const word = label(id);
            if (word !== undefined) words[id] = word;
        }
    }
    return { locale: text(inherited(file, entry, 'locale')), words, today: text(inherited(file, entry, 'today')) };
}

async function answerOf(file: JsonObject, entry: JsonObject): Promise<Json> {
    const reports = new LocalPivotReportSource(open(file, entry).source);
    const { csv, html, maxLeaves } = entry;
    try {
        const table = await pivotReportTable(reports, layoutOf(must(entry, 'layout')), {
            settings: settingsOf(file, entry), ...(typeof maxLeaves === 'number' ? { maxLeaves } : {}),
        });
        return {
            ...(csv === undefined ? {} : { csv: array(csv).map(options => pivotReportCsv(table, options as PivotCsvOptions)) }),
            ...(html === undefined ? {} : { html: array(html).map(options => pivotReportHtml(table, options as PivotHtmlOptions)) }),
        };
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a refusal is the case's answer, compared below
        if (error instanceof PivotTableError && error.refusal !== undefined) return { refused: error.refusal.kind, saying: error.message };
        if (error instanceof RangeError || error instanceof TypeError) return { refused: 'argument' };
        throw error;
    } finally {
        reports.dispose();
    }
}

for (const file of caseFiles('pivotReportFile')) {
    describe(`pivot/${file.file}`, () => {
        for (const entry of file.cases) {
            it(text(must(entry, 'name')), async () => {
                expect(await answerOf(file.document, entry)).toEqual(must(entry, 'expect'));
            });
        }
    });
}
