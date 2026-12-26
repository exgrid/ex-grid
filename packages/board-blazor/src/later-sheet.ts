// What stands in the Board's script for `@ex-grid/sheet-engine` and `@ex-grid/sheet` (ADR-0803): the names ExBoard's Script
// Core reads of them, each unset until `loadSheet` has the second script. The build puts this module in the two packages'
// place (tools/scripts/build-blazor.mjs), and a name the Script Core comes to read that is not here fails it. An import is
// a live binding, so the Script Core reads each name as it is once it is set, and its sources, which npm ships too, import
// the packages as any other. `bringsSheet` says when: before a Board or a Diff that holds a sheet is read.

import type * as SheetProduct from '@ex-grid/sheet';
import type * as Engine from '@ex-grid/sheet-engine';
import type * as SheetScript from './sheet-script';

export let BorderChange: typeof Engine.BorderChange;
export let BorderLine: typeof Engine.BorderLine;
export let CellAddress: typeof Engine.CellAddress;
export let CellColour: typeof Engine.CellColour;
export let CellFill: typeof Engine.CellFill;
export let CellFormatChange: typeof Engine.CellFormatChange;
export let CellRange: typeof Engine.CellRange;
export let ConditionalFormat: typeof Engine.ConditionalFormat;
export let ConditionalLook: typeof Engine.ConditionalLook;
export let Culture: typeof Engine.Culture;
export let DataBar: typeof Engine.DataBar;
export let Entry: typeof Engine.Entry;
export let FormulaSyntaxError: typeof Engine.FormulaSyntaxError;
export let NumberFormat: typeof Engine.NumberFormat;
export let Sheet: typeof Engine.Sheet;
export let SheetDocumentError: typeof Engine.SheetDocumentError;
export let SheetEdit: typeof Engine.SheetEdit;
export let Value: typeof Engine.Value;
export let Workbook: typeof Engine.Workbook;
export let WorkbookDocument: typeof Engine.WorkbookDocument;
export let formulaReferences: typeof Engine.formulaReferences;
export let referenceText: typeof Engine.referenceText;
export let serialFromDate: typeof Engine.serialFromDate;
export let createSheet: typeof SheetProduct.createSheet;

/** The second script's address beside this one, its version in it (ADR-0123). The build writes it in. */
declare const EX_SHEET_ADDRESS: string;

/** The stamp of the second script this one was built with. The build writes it in. */
declare const EX_SHEET_EXPECTED_SHA256: string;

let loaded = false;

/** Loads the second script and sets every name of this module, once: a load that fails is tried again by the next Board
 * that holds a sheet. */
export async function loadSheet(): Promise<void> {
    if (loaded) return;
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- what the build puts at the address is sheet-script.ts, which its stamp confirms
    const script = await import(EX_SHEET_ADDRESS) as typeof SheetScript;
    if (script.sheetStamp() !== EX_SHEET_EXPECTED_SHA256) {
        throw new Error(`The browser holds another version of ExBoard's script for sheets than the one this page was built with. Reload the page; if it stays, the server hands out an old ${EX_SHEET_ADDRESS}.`);
    }
    ({
        BorderChange, BorderLine, CellAddress, CellColour, CellFill, CellFormatChange, CellRange, ConditionalFormat, ConditionalLook, Culture, DataBar, Entry,
        FormulaSyntaxError, NumberFormat, Sheet, SheetDocumentError, SheetEdit, Value, Workbook, WorkbookDocument, formulaReferences, referenceText, serialFromDate, createSheet,
    } = script);
    loaded = true;
}
