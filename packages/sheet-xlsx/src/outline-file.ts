import type { XlsxColumn, XlsxOutlineRun } from '@ex-grid/data-xlsx';
import { OutlineLevels, type HiddenPositions, type OutlineRun } from '@ex-grid/sheet-engine';

// The groups of a worksheet's rows and columns, between the file and the Sheet Document, as ExSheet.Xlsx's OutlineFile
// reads and writes them (ADR-0820 §2).

/** The groups of a worksheet's rows, their summaries above them where `above`. */
export function outlineOfRows(runs: readonly XlsxOutlineRun[], above: boolean): OutlineLevels {
    return OutlineLevels.of(runs, above);
}

/** The groups of a worksheet's columns, their summaries left of them where `left`. Of two ranges that name one column the first counts. */
export function outlineOfColumns(columns: readonly XlsxColumn[], left: boolean): OutlineLevels {
    const runs: OutlineRun[] = [];
    let next = 0;
    for (const { first, last, outlineLevel, collapsed } of columns.toSorted((a, b) => a.first - b.first)) {
        const from = Math.max(first, next);
        if (last < from) continue;
        next = last + 1;
        if (outlineLevel > 0 || collapsed) runs.push({ first: from, last, level: outlineLevel, collapsed });
    }
    return OutlineLevels.of(runs, left);
}

/**
 * The groups as they are written: a row or column keeps its mark that the group beside it is collapsed only while that group
 * is hidden, since a mark left beside rows shown again would have Excel offer to open a group that is open.
 */
export function marksInFile(outline: OutlineLevels, hidden: HiddenPositions): OutlineLevels {
    if (!outline.runs.some(run => run.collapsed)) return outline;
    const runs: OutlineRun[] = [];
    for (const run of outline.runs) {
        if (!run.collapsed) {
            runs.push(run);
            continue;
        }
        for (let at = run.first; at <= run.last; at++) {
            const beside = outline.summaryBefore ? at + 1 : at - 1;
            const collapsed = hidden.has(beside) && outline.levelAt(beside) > run.level;
            if (run.level > 0 || collapsed) runs.push({ first: at, last: at, level: run.level, collapsed });
        }
    }
    return OutlineLevels.of(runs, outline.summaryBefore);
}
