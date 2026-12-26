// The documents a Sheet is opened from and raises (ADR-0048, ADR-0180, ADR-0331 section 6): a Workbook made from one,
// and a new one handed to the Consumer after each change.

import { Culture, Workbook, type WorkbookDocument, type SheetDocument } from '@ex-grid/sheet-engine';
import { elementAt } from '../must';
import { momentIn } from '../sheet-moment';
import type { SheetHost } from './sheet-host';
import type { SheetsChange, SheetOptions } from '../sheet-options';
import { sheetSizeOf } from '../checked-options';

/** What the documents ask of the Sheet. */
export type SheetDocumentsHost = Pick<SheetHost,
    'clock' | 'operations' | 'options' | 'workbook'>;

// A seed drawn from the browser's generator, as the C# Sheet draws one from Random.Shared (ADR-0180).
function chooseSeed(): bigint {
    return elementAt(crypto.getRandomValues(new BigUint64Array(1)), 0);
}

/** The Sheets' names, in tab order. */
const namesOf = (workbook: Workbook): readonly string[] => workbook.sheets.map(sheet => sheet.name);

/** Opens a Workbook from a document, and raises the document after a change. */
export class SheetDocuments {
    readonly #sheet: SheetDocumentsHost;
    // The documents this Sheet handed out: one handed back as `document`, as a controlled component's state comes
    // back, is the Sheet's own state, and is not opened again over its undo stack.
    readonly #raised = new WeakSet<object>();
    // The seed chosen when the document was opened, which draws while no `seed` is given (ADR-0180).
    #chosenSeed = chooseSeed();
    /** Whether the Workbook shown was opened from a file since the Consumer last handed a document (ADR-0330 §10). */
    fileOpened = false;
    // The Sheets' names as the Consumer last heard them, so a change says what it was taken from (ADR-0331 §6): at
    // open, the document's own.
    #sheetNames: readonly string[] = [];

    constructor(sheet: SheetDocumentsHost) {
        this.#sheet = sheet;
    }

    /** The undo stack where it moved, then the document, then a change to the Sheets where the names moved. The stack
     * goes first so a Consumer that renders its own Undo when it hears the document, as a Blazor one does, reads it as
     * it stands. The names are taken as heard before either handler runs, so one that throws or acts on the Sheet again
     * leaves the next change said against these. */
    raise(): void {
        this.#sheet.operations.raiseHistory();
        const before = this.#sheetNames;
        const after = namesOf(this.#sheet.workbook);
        const sheetsChanged = after.length !== before.length || after.some((name, at) => name !== before[at]);
        this.#sheetNames = after;
        const change: SheetsChange = { before, after, shown: this.#sheet.workbook.shown.name };
        const { onWorkbookChanged } = this.#sheet.options;
        if (onWorkbookChanged !== undefined) {
            const raised = this.#sheet.workbook.toDocument();
            this.#raised.add(raised);
            onWorkbookChanged(raised);
        }
        if (sheetsChanged) this.#sheet.options.onSheetsChanged?.(change);
    }

    /** Whether the Workbook shown now was opened from a file. */
    noteOpened(fromFile: boolean): void {
        this.fileOpened = fromFile;
    }

    /** The seed the options give, or the one chosen as the document was opened (ADR-0180). */
    seedOf(options: SheetOptions): bigint {
        return options.seed ?? this.#chosenSeed;
    }

    /** Whether the Sheet handed `document` out itself: handed back, it is the Sheet's own state. */
    isOwn(document: SheetOptions['document']): boolean {
        return document !== undefined && this.#raised.has(document);
    }

    /** The document the options hand is another: opened, with a seed chosen anew where they name none (ADR-0180). */
    openAnew(options: SheetOptions): Workbook {
        this.#chosenSeed = chooseSeed();
        return this.openGiven(options);
    }

    /** The document the options hand, or an empty Workbook, opened at a count of 0 changes (ADR-0180). Its Sheets'
     * names are the ones the Consumer has heard. */
    openGiven(options: SheetOptions): Workbook {
        const workbook = this.#open(options, options.document, this.#chosenSeed);
        this.#sheetNames = namesOf(workbook);
        return workbook;
    }

    /** A document read from a file opened with the options that stand: a seed of its own, as a new document gets one,
     * which is the Sheet's once it lands. The names heard are not touched, since a change to the Sheets is said against
     * those the Consumer has heard (ADR-0180, ADR-0331 §6). */
    openRead(document: WorkbookDocument): Workbook {
        const seed = chooseSeed();
        const workbook = this.#open(this.#sheet.options, document, seed);
        this.#chosenSeed = seed;
        return workbook;
    }

    // `document` opened with `options` around it, and `chosenSeed` where they name no seed.
    #open(options: SheetOptions, document: SheetDocument | WorkbookDocument | undefined, chosenSeed: bigint): Workbook {
        const size = sheetSizeOf(options);
        const workbook = document === undefined ? new Workbook(Culture.of(options.locale ?? navigator.language), undefined, size) : Workbook.open(document, size);
        workbook.setSeed(options.seed ?? chosenSeed, 0);
        if (options.functions !== undefined) workbook.setCustomFunctions(options.functions);
        // The day and the clock, before any row is read: every Sheet reads them, one added later too. NOW reads the zone
        // the options name when the engine asks, once per recalculation.
        workbook.nowSource = () => {
            const zone = this.#sheet.clock.zoneOf(this.#sheet.options);
            return zone === undefined ? undefined : momentIn(zone, new Date());
        };
        workbook.setToday(this.#sheet.clock.resolveDay(options));
        // The document's NOW was computed before the clock was given, and waits until it is read again.
        workbook.recalculateVolatile();
        return workbook;
    }
}
