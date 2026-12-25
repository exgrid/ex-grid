import { automaticColor, indexedColor, rgbColor, themeColor, type XlsxColor, type XlsxElement } from '@ex-grid/data-xlsx';
import { CellAddress, columnCount, rowCount } from '@ex-grid/sheet-engine';
import { parseDouble } from './invariant';
import type { NotCarriedKind } from './open-report';
import { trimWhiteSpace } from './text-casing';

// What a worksheet's element the file layer does not read holds that the Open Report says (ADR-0330 §4), as ExSheet.Xlsx's
// SheetElements says it: what changes how the Sheet looks or prints, or what else it held. Every file Excel writes carries
// elements in a form that holds nothing of the kind — its margins at their defaults, its phonetic settings, the error marks
// a user dismissed, its dimension — and those are not listed, so a plain file's report is empty and a listed entry means
// something was left behind.

/** Excel's default margins, in inches: left, right, top, bottom, header, footer. */
const defaultMargins: readonly (readonly [string, number])[] = [['left', 0.7], ['right', 0.7], ['top', 0.75], ['bottom', 0.75], ['header', 0.3], ['footer', 0.3]];

/** What says a sheet's protection has a password: the legacy 16-bit hash, or the salted one of newer files. */
const passwordAttributes = ['password', 'algorithmName', 'hashValue', 'saltValue', 'spinCount'];

/** What a protected sheet refuses unless its `sheetProtection` writes the attribute as false (ECMA-376 Part 1, §18.3.1.85). */
const lockedByDefault = [
    'formatCells', 'formatColumns', 'formatRows', 'insertColumns', 'insertRows', 'insertHyperlinks', 'deleteColumns', 'deleteRows',
    'sort', 'autoFilter', 'pivotTables',
];

/** What a protected sheet allows unless its `sheetProtection` writes the attribute as true: selecting its cells. */
const allowedByDefault = ['selectLockedCells', 'selectUnlockedCells'];

/**
 * The colour a worksheet's tab wears (`<sheetPr><tabColor>`; ADR-0735 §1), as the file writes it, or `undefined` for none:
 * `rgb`, `theme` or `indexed` with its `tint`, and `automatic` for `auto` or a colour the file writes in no form it has.
 * The reader resolves it with the file's theme and palette.
 */
export function tabColourOf(elements: readonly XlsxElement[]): XlsxColor | undefined {
    const tab = elements.find(e => e.name === 'sheetPr')?.children.find(c => c.name === 'tabColor');
    if (tab === undefined) return undefined;
    const attribute = (name: string): string | undefined => tab.attributes.get(name);
    const tintText = attribute('tint');
    const tint = tintText === undefined ? 0 : parseDouble(tintText);
    // A tint the file writes as no number leaves the colour unread, said as one it cannot show.
    if (tint === undefined || tint < -1 || tint > 1 || isTrue(attribute('auto'))) return automaticColor;
    const rgb = attribute('rgb');
    if (rgb !== undefined) {
        const value = /^[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?$/u.test(rgb) ? Number.parseInt(rgb, 16) : undefined;
        if (value === undefined) return automaticColor;
        return rgbColor(rgb.length === 6 ? (0xFF000000 | value) >>> 0 : value, tint);
    }
    const theme = colourIndex(attribute('theme'));
    if (theme !== undefined) return themeColor(theme, tint);
    const indexed = colourIndex(attribute('indexed'));
    if (indexed !== undefined) return indexedColor(indexed, tint);
    return automaticColor;
}

/** A theme slot or palette index as a file writes one: up to four digits. */
function colourIndex(text: string | undefined): number | undefined {
    return text !== undefined && /^[0-9]{1,4}$/u.test(text) ? Number(text) : undefined;
}

/** Whether the worksheet's elements say the sheet is protected (`<sheetProtection sheet="1">`; ADR-0650). */
export function protectsSheet(elements: readonly XlsxElement[]): boolean {
    return elements.some(e => e.name === 'sheetProtection' && isTrue(e.attributes.get('sheet')));
}

/** Whether a worksheet's groups have their summary above their rows, and left of their columns (`<sheetPr><outlinePr>`; ADR-0820 §2). */
export function summariesOf(elements: readonly XlsxElement[]): { readonly above: boolean; readonly left: boolean } {
    const outline = elements.find(e => e.name === 'sheetPr')?.children.find(c => c.name === 'outlinePr');
    return { above: isFalse(outline?.attributes.get('summaryBelow')), left: isFalse(outline?.attributes.get('summaryRight')) };
}

/** The panes a worksheet's view freezes, as ExSheet holds them, and what of the file's panes that leaves behind (ADR-0730 §5). */
export interface FileFrozenPanes {
    /** The rows frozen from the first: those above the split. */
    readonly rows: number;
    /** The columns frozen from the first: those left of the split. */
    readonly columns: number;
    /** What the Open Report says of the file's panes: `split` for panes split and not frozen, which open unsplit;
     * `scrolled` for frozen panes whose view starts below row 1 or right of column A, whose rows and columns above or
     * left of it open frozen too; `undefined` where they are carried as they were. */
    readonly notCarried: 'split' | 'scrolled' | undefined;
}

/**
 * The panes the worksheet's first `<sheetView>` freezes (ADR-0730 §5), read from its `<pane>`: a `frozen` or
 * `frozenSplit` pane freezes the rows above its split, `ySplit` rows below the view's top-left cell, and the columns
 * left of it, `xSplit` columns right of that cell. A view with no pane freezes nothing.
 */
export function frozenPanesOf(elements: readonly XlsxElement[]): FileFrozenPanes {
    const view = elements.find(e => e.name === 'sheetViews')?.children.find(v => v.name === 'sheetView');
    const pane = view?.children.find(p => p.name === 'pane');
    if (view === undefined || pane === undefined) return { rows: 0, columns: 0, notCarried: undefined };
    const state = pane.attributes.get('state');
    if (state !== 'frozen' && state !== 'frozenSplit') return { rows: 0, columns: 0, notCarried: 'split' };
    const topLeft = view.attributes.get('topLeftCell');
    const origin = topLeft === undefined ? undefined : CellAddress.tryParse(topLeft);
    const split = (name: string): number => {
        const value = pane.attributes.get(name);
        // A count of rows or columns, as a frozen pane writes it; anything else freezes nothing on that axis.
        return value !== undefined && /^[0-9]{1,7}$/.test(value) ? Number(value) : 0;
    };
    const ySplit = split('ySplit');
    const xSplit = split('xSplit');
    const above = ySplit > 0 && origin !== undefined ? origin.row : 0;
    const left = xSplit > 0 && origin !== undefined ? origin.column : 0;
    const rows = Math.min(ySplit === 0 ? 0 : above + ySplit, rowCount - 1);
    const columns = Math.min(xSplit === 0 ? 0 : left + xSplit, columnCount - 1);
    return { rows, columns, notCarried: above > 0 || left > 0 ? 'scrolled' : undefined };
}

/** One kind of thing not carried, with what names it more closely, where something does. */
export interface ElementNotCarried {
    readonly kind: NotCarriedKind;
    readonly detail: string | undefined;
}

/** What `element` holds that is not carried, each kind with a detail; nothing when it holds none. */
export function elementNotCarried(element: XlsxElement): ElementNotCarried[] {
    const kinds: ElementNotCarried[] = [];
    const add = (kind: NotCarriedKind, detail?: string): void => {
        kinds.push({ kind, detail });
    };
    const attribute = (name: string): string | undefined => element.attributes.get(name);
    switch (element.name) {
        // Nothing a Sheet shows or prints: the used range, the sheet's default row (judged below), phonetic settings,
        // dismissed error marks, calculation flags.
        case 'dimension':
        case 'phoneticPr':
        case 'ignoredErrors':
        case 'sheetCalcPr':
        // The extension list's conditional formats and data validations are the file layer's to read, with the sheet's own
        // (ADR-0770 section 6, ADR-0773 section 8).
        case 'conditionalFormattings':
        case 'dataValidations':
        // The drawing of the notes, which the file layer reads with the notes themselves (ADR-0776 section 6).
        case 'legacyDrawing':
            break;
        case 'sheetFormatPr': {
            // Rows hidden by default (zeroHeight), and rows all given a height (customHeight), are carried as those rows',
            // read by the file layer (ADR-0731 §1, ADR-0873 §6).
            // Excel's own base width is 8 characters, which the default 8.43 is; any other default is the Sheet's own.
            const base = attribute('baseColWidth');
            if (attribute('defaultColWidth') !== undefined || (base !== undefined && base !== '8')) add('defaultColumnWidth');
            break;
        }
        case 'sheetViews':
            if (element.children.some(viewSetsAnything)) add('view');
            break;
        case 'sheetPr':
            if (element.children.some(c => c.name === 'pageSetUpPr' && isTrue(c.attributes.get('fitToPage')))) add('printSettings');
            break;
        case 'pageMargins':
            if (defaultMargins.some(([name, inches]) => {
                const value = attribute(name);
                return value !== undefined && marginInches(value) !== inches;
            })) {
                add('printSettings');
            }
            break;
        case 'printOptions':
            if (['horizontalCentered', 'verticalCentered', 'headings', 'gridLines'].some(a => isTrue(attribute(a)))) add('printSettings');
            break;
        case 'pageSetup':
            if (pageSetupSetsAnything(element)) add('printSettings');
            break;
        case 'headerFooter':
            if (element.children.some(c => c.text !== null && trimWhiteSpace(c.text) !== '')) add('printSettings');
            break;
        case 'rowBreaks':
        case 'colBreaks':
            if (element.children.some(c => c.name === 'brk') || element.childrenCut) add('printSettings');
            break;
        case 'extLst':
            // Each extension by what it holds: sparklines, slicers.
            for (const extension of element.children.filter(e => e.name === 'ext')) {
                for (const held of extension.children) kinds.push(...elementNotCarried(held));
            }
            break;
        case 'mergeCells': add('mergedCells'); break;
        case 'hyperlinks': add('hyperlinks'); break;
        case 'drawing':
        case 'picture':
        case 'oleObjects':
        case 'controls':
        case 'legacyDrawingHF':
        case 'sparklineGroups': add('picturesAndCharts'); break;
        case 'sheetProtection':
            // The protection itself is carried (ADR-0650): the Sheet opens protected. What ExSheet's protection has no place
            // for is said. An element that does not protect the sheet (`sheet` left out, or false) holds nothing.
            if (!isTrue(attribute('sheet'))) break;
            if (passwordAttributes.some(a => attribute(a) !== undefined)) add('protection', 'password');
            if (lockedByDefault.some(a => isFalse(attribute(a))) || allowedByDefault.some(a => isTrue(attribute(a)))) add('protection', 'allowances');
            break;
        case 'protectedRanges': add('protection', 'ranges'); break;
        // The AutoFilter is the file layer's to read whole (ADR-0733 §1); a sort state kept beside it is not carried.
        case 'sortState': add('autoFilter', 'sortState'); break;
        case 'tableParts': break; // The Tables are read by their own parts (ADR-0833).
        case 'slicerList':
        case 'timelineRefs': add('slicers'); break;
        default: add('other', element.name); break;
    }
    return kinds;
}

/**
 * Whether a `<sheetView>` changes how the Sheet looks beyond what is carried: gridlines, headings, zeros or outline symbols
 * hidden, Formulas shown, right to left, a zoom, a page layout. The selection and the scroll position change nothing; panes are carried, and
 * what of them is not is said on its own (`frozenPanes`; ADR-0730).
 */
function viewSetsAnything(view: XlsxElement): boolean {
    if (view.name !== 'sheetView') return false;
    const a = (name: string): string | undefined => view.attributes.get(name);
    const zoom = a('zoomScale');
    const layout = a('view');
    return isFalse(a('showGridLines')) || isFalse(a('showRowColHeaders')) || isFalse(a('showZeros')) || isFalse(a('showOutlineSymbols'))
        || isTrue(a('showFormulas')) || isTrue(a('rightToLeft'))
        || (zoom !== undefined && zoom !== '100')
        || (layout !== undefined && layout !== 'normal');
}

/**
 * Whether a `<pageSetup>` sets anything beyond Excel's defaults (ECMA-376 Part 1, §18.3.1.63). Letter (1) and A4 (9), the
 * paper Excel writes by the machine's locale, are not counted; any other paper, or a size of its own, is. The printer's
 * resolution and its settings part are the printer's, and are not counted.
 */
function pageSetupSetsAnything(element: XlsxElement): boolean {
    for (const [name, value] of element.attributes) {
        let sets: boolean;
        switch (name) {
            case 'horizontalDpi':
            case 'verticalDpi':
            case 'id':
            case 'usePrinterDefaults':
                sets = false;
                break;
            case 'paperSize': sets = value !== '1' && value !== '9'; break;
            case 'orientation': sets = value !== 'default' && value !== 'portrait'; break;
            case 'scale': sets = value !== '100'; break;
            case 'fitToWidth':
            case 'fitToHeight':
            case 'firstPageNumber':
            case 'copies': sets = value !== '1'; break;
            case 'pageOrder': sets = value !== 'downThenOver'; break;
            case 'cellComments': sets = value !== 'none'; break;
            case 'errors': sets = value !== 'displayed'; break;
            case 'blackAndWhite':
            case 'draft':
            case 'useFirstPageNumber': sets = isTrue(value); break;
            default: sets = true; break;
        }
        if (sets) return true;
    }
    return false;
}

function isTrue(value: string | undefined): boolean {
    return value === '1' || value === 'true';
}

function isFalse(value: string | undefined): boolean {
    return value === '0' || value === 'false';
}

/** A margin in inches; one that does not read as a number differs from every default. */
function marginInches(value: string): number {
    const inches = parseDouble(value);
    return inches === undefined ? Number.NaN : inches;
}
