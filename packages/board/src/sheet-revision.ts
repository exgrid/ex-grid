// What a Board sent again changes of its sheets' cells (ADR-0890): told to the host and to the AI, and gone through by the
// user on the screen. C#'s SheetRevision, held to the same words by the shared cases.

import { CellAddress, CellRange, Workbook, referenceText, type WorkbookDocument } from '@ex-grid/sheet-engine';
import { restyledCells } from './sheet-merge';
import { cellJson, changedCells } from './sheet-workbook';
import { count, told } from './words';

/** A cell a Board sent again changes, of what the user had before them (ADR-0890). */
export interface BoardCellRevision {
    /** The sheet view's id. */
    readonly view: string;
    /** The Sheet's name. */
    readonly sheet: string;
    /** The cell's address on it, as `C3`. */
    readonly at: string;
    /** What it held, in the JSON a Board writes a cell in: `90`, `"=B2*2"`, or `null` for an empty one. */
    readonly before: string;
    /** What it holds now, in the same form. */
    readonly after: string;
    /** Whether the Board changes its look: its number format, alignment, font, fill or borders. */
    readonly restyled: boolean;
}

/** The cells that hold or look otherwise in `after` than in `before`, in the order of the Sheets and of their rows. */
export function revisedCells(view: string, before: WorkbookDocument, after: WorkbookDocument): readonly BoardCellRevision[] {
    const [was, now] = [Workbook.open(before), Workbook.open(after)];
    const restyled = restyledCells(before, after);
    const contents = changedCells(before, after).map(({ sheet, address }) => ({ sheet, at: address.toString() }));
    return now.sheets.flatMap(({ name }) => {
        const looks = new Set(restyled.filter(cell => cell.sheet === name).map(({ at }) => at));
        return [...new Set([...contents.filter(cell => cell.sheet === name).map(({ at }) => at), ...looks])]
            .toSorted((a, b) => CellAddress.parse(a).compareTo(CellAddress.parse(b)))
            .map(at => Object.freeze({ view, sheet: name, at, before: heldAt(was, name, at), after: heldAt(now, name, at), restyled: looks.has(at) }));
    });
}

/** What a call changes of a sheet, as the AI that made it is told, so that what it did not mean is seen. */
export function sayRevisions(view: string, revisions: readonly BoardCellRevision[], severalSheets: boolean): string {
    const contents = revisions.filter(({ before, after }) => before !== after);
    const looks = revisions.length - contents.length;
    const cells = contents.length === 0 ? [] : [told(contents, ({ sheet, at, before, after }) =>
        `${severalSheets ? referenceText(new CellRange(CellAddress.parse(at)), sheet) : at} from ${orEmpty(before)} to ${orEmpty(after)}`)];
    return `Of the sheet ${view}, this call changes ${[...cells, ...(looks === 0 ? [] : [`the look of ${count(looks, contents.length === 0 ? 'cell' : 'other cell')}`])].join('; and ')}.`;
}

function heldAt(workbook: Workbook, sheet: string, at: string): string {
    const found = workbook.find(sheet);
    return found === undefined ? 'null' : cellJson(found, CellAddress.parse(at));
}

function orEmpty(json: string): string {
    return json === 'null' ? 'empty' : json;
}
