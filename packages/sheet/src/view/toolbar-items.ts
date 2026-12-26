// The Toolbar Items as they stand over the Focus cell (ADR-0100): each one's face, whether it is pressed or cannot be,
// its list, and what a press does.

import type { GridSelection } from '@ex-grid/core';
import {
    BorderChange, BorderLine, CellFill, CellFormatChange, NumberFormat, type Culture, type Workbook, type CellColour, type CellFormat,
    type HorizontalAlignment, type VerticalAlignment,
} from '@ex-grid/sheet-engine';
import type { SheetMergeChoice, SheetToolbarBorder, SheetToolbarCommand } from '../sheet-words';
import type { SheetToolbarIcon, SheetToolbarItem, SheetToolbarPaint } from '../sheet-toolbar';
import { choiceOf, type SheetToolbarChoice } from '../sheet-choices';
import { automaticColour, colourFromRgb, paintOf } from '../cell-colour';
import { commaStyleCode, defaultCodeOf, recogniseNumberFormat } from '../number-format-codes';
import { sheetFormatChangeFor, type SheetFormatKey } from '../sheet-format-keys';
import { widensAsAHomeTabButtonDoes } from '../sheet-widening';
import { fontSizeShown, offeredFontNames, sameFontName } from '../font-choices';
import { formatCellsOffer, type NumberFormatCategory } from '../format-cells-offer';
import type { SheetHost } from './sheet-host';
import { toolbarKeyTips, toolbarRowsOf, defaultToolbarRow } from '../sheet-toolbar-rows';
import type { SheetToolbarRowOptions, SheetToolbarButton } from '../sheet-options';

/** What the Toolbar Items ask of the Sheet. */
export type ToolbarItemsHost = Pick<SheetHost,
    'annotations' | 'filtering' | 'focusCell' | 'formatCells' | 'formatting' | 'frame' | 'isEditing' | 'merging' | 'options'
    | 'panels' | 'panes' | 'refusals' | 'rules' | 'selectionNow' | 'sorting' | 'source' | 'toolbar' | 'validation' | 'words'
    | 'workbook'>;

// Excel's Borders presets, in its list's order, each relative to every selected range as Format Cells' are (ADR-0100).
const toolbarBorders: readonly SheetToolbarBorder[] = ['bottom', 'top', 'left', 'right', 'none', 'all', 'outside', 'thickOutside'];

const thinLine = new BorderLine('thin');

const borderPresets: Readonly<Record<SheetToolbarBorder, BorderChange>> = {
    bottom: new BorderChange({ bottom: thinLine }),
    top: new BorderChange({ top: thinLine }),
    left: new BorderChange({ left: thinLine }),
    right: new BorderChange({ right: thinLine }),
    none: BorderChange.none,
    all: new BorderChange({ top: thinLine, bottom: thinLine, left: thinLine, right: thinLine, insideHorizontal: thinLine, insideVertical: thinLine }),
    outside: BorderChange.outline(thinLine),
    thickOutside: BorderChange.outline(new BorderLine('thick')),
};

// An alignment item's change: the alignment, or General where the Focus cell has it, as Excel's buttons do (ADR-0100).
const align = (alignment: HorizontalAlignment) => (focused: CellFormat): CellFormatChange =>
    new CellFormatChange({ alignment: focused.alignment === alignment ? 'general' : alignment });

// A vertical alignment item's change (ADR-0873): the alignment, or Bottom, the default, where the Focus cell has it, as
// the horizontal ones go back to General.
const alignVertically = (verticalAlignment: VerticalAlignment) => (focused: CellFormat): CellFormatChange =>
    new CellFormatChange({ verticalAlignment: focused.placement.verticalAlignment === verticalAlignment ? 'bottom' : verticalAlignment });

// The Merge & Centre list, in Excel's order (ADR-0877 section 2).
const mergeChoices: readonly SheetMergeChoice[] = ['mergeCenter', 'mergeAcross', 'mergeCells', 'unmergeCells'];

/** Paints the toolbar's rows, and answers a press of an item. */
export class ToolbarItems {
    readonly #sheet: ToolbarItemsHost;
    // What each colour control's face sets: the colour chosen last from its list, red for the Font and yellow for the
    // Fill until one is, as Excel's start (ADR-0100). Taking the colour away is not kept.
    #faceFontColour: CellColour = colourFromRgb(0xFF0000);
    #faceFill: CellColour = colourFromRgb(0xFFFF00);
    // The Borders preset the face sets: the one chosen last, Bottom Border until one is.
    #faceBorder: SheetToolbarBorder = 'bottom';
    // The Selection a toolbar list a Chrome draws stands over: one moved from it ends the list.
    #chromeListsOver: GridSelection | undefined;
    // The typefaces the Toolbar's Font menu lists, until the next change to the Workbook or to the option.
    #fontNames: { readonly workbook: Workbook; readonly given: readonly string[] | undefined; readonly names: readonly string[] } | undefined;
    // The category the Number Format menu shows, read once for each Number Format and culture the Focus cell has.
    #shownCategory: { readonly format: NumberFormat; readonly culture: Culture; readonly category: NumberFormatCategory } | undefined;

    constructor(sheet: ToolbarItemsHost) {
        this.#sheet = sheet;
    }

    /** Paints the toolbar's rows over the Focus cell as it is now, while the options show the toolbar. */
    paint(): void {
        if (this.#sheet.options.showToolbar !== true) return;
        // What a list a Chrome draws stands over from here, whether the band's keys or a press opens it.
        this.#chromeListsOver = this.#sheet.selectionNow;
        const rows = this.#rows();
        this.#sheet.toolbar.paint({ name: this.#sheet.words.toolbarName, rowHeightPx: this.#sheet.frame.bandRowPx, rows, itemSlot: this.#sheet.options.chrome?.toolbarItem });
    }

    /** A list the Chrome draws opens, over the Selection of now. */
    chromeListOpening(): void {
        this.#chromeListsOver = this.#sheet.selectionNow;
    }

    /** A Chrome's toolbar list reads the Selection it opened over, as the built-in one does: a Selection moved
     * since ends it. The notice of the Selection it opened over, given after the grid's paint, is no move. */
    endChromeListsMovedFrom(selection: GridSelection): void {
        if (this.#chromeListsOver?.equals(selection) !== false) return;
        this.#chromeListsOver = selection;
        this.#sheet.toolbar.endLists();
    }

    // The rows the options give, the default one Excel's Home tab's commands in its order (ADR-0100), each item's state
    // the Focus cell's as the grid holds it now. While an edit is open every item is unavailable, the Consumer's
    // included, and says why.
    #rows(): SheetToolbarPaint['rows'] {
        const focus = this.#sheet.focusCell;
        const format = focus === undefined ? undefined : this.#sheet.source.sheet.getCellFormat(focus);
        const words = this.#sheet.words;
        const item = (key: SheetToolbarCommand, icon: SheetToolbarIcon | undefined, act: ((focused: CellFormat) => CellFormatChange) | 'formatCells' | 'filter' | 'merge' | undefined,
            { pressed, shortcut, disabledReason, list, text, swatch }: {
                readonly pressed?: boolean; readonly shortcut?: string; readonly disabledReason?: string | undefined;
                // A split control's list, or a menu's, which has no `act`.
                readonly list?: () => readonly SheetToolbarChoice[]; readonly text?: string; readonly swatch?: CellColour;
            } = {}): SheetToolbarItem => {
            const name = words.toolbarItem(key);
            const kind = list === undefined ? (pressed === undefined ? 'button' : 'toggle') : (act === undefined ? 'menu' : 'split');
            return {
                key, command: key, kind, name, icon, pressed: pressed === true, text, content: undefined,
                tooltip: shortcut === undefined ? name : words.toolbarItemWithShortcut(name, shortcut),
                swatch: swatch === undefined ? undefined : paintOf(swatch),
                moreName: kind === 'split' ? words.toolbarMore(name) : undefined,
                // An open edit is the reason over any other, as the C# Sheet's.
                disabledReason: this.#sheet.isEditing ? words.toolbarWhileEditing : disabledReason,
                press: act === undefined ? undefined : () => { this.#pressed(act); },
                open: list === undefined ? undefined : (keyTipRow: number | undefined) => { this.#sheet.panels.openChoices(name, list(), keyTipRow); },
                list,
                keyTip: toolbarKeyTips[key],
            };
        };
        const key = (kind: SheetFormatKey) => (focused: CellFormat): CellFormatChange => sheetFormatChangeFor(kind, focused, this.#sheet.source.sheet.culture);
        const culture = this.#sheet.source.sheet.culture;
        const shown = format === undefined ? 'general' : this.#categoryOf(format.numberFormat, culture);
        const fontColour = this.#faceFontColour;
        const fill = this.#faceFill;
        const border = this.#faceBorder;
        const { normalFont } = this.#sheet.workbook;
        const commands: Readonly<Record<SheetToolbarCommand, SheetToolbarItem>> = {
            // The Font and its size (ADR-0875 section 5): not in the default row. Each face shows the Focus cell's.
            fontName: item('fontName', undefined, undefined, {
                text: format?.font.name ?? words.normalFontName(normalFont.name),
                list: () => this.#fontNameChoices(format?.font.name),
            }),
            fontSize: item('fontSize', undefined, undefined, {
                text: fontSizeShown(format?.font.size ?? normalFont.size, culture),
                list: () => formatCellsOffer.fontSizes.map(size => choiceOf(String(size), () => {
                    this.#sheet.formatting.formatByUser(() => new CellFormatChange({ fontSize: size }), widensAsAHomeTabButtonDoes);
                }, { selected: size === (format?.font.size ?? normalFont.size) })),
            }),
            // Each cell steps from its own size, along the sizes the list has.
            increaseFontSize: item('increaseFontSize', 'increaseFontSize', () => new CellFormatChange({ fontSizeBy: 1 })),
            decreaseFontSize: item('decreaseFontSize', 'decreaseFontSize', () => new CellFormatChange({ fontSizeBy: -1 })),
            bold: item('bold', 'bold', key('bold'), { pressed: format?.font.bold === true, shortcut: 'Ctrl+B' }),
            italic: item('italic', 'italic', key('italic'), { pressed: format?.font.italic === true, shortcut: 'Ctrl+I' }),
            underline: item('underline', 'underline', key('underline'), { pressed: format?.font.underline === true, shortcut: 'Ctrl+U' }),
            strikethrough: item('strikethrough', 'strikethrough', key('strikethrough'), { pressed: format?.font.strikethrough === true, shortcut: 'Ctrl+5' }),
            fontColour: item('fontColour', 'fontColour', () => new CellFormatChange({ fontColour }), {
                swatch: fontColour,
                list: () => this.#colourChoices(words.toolbarAutomatic,
                    format === undefined || format.font.colour.isAutomatic ? undefined : format.font.colour,
                    chosen => {
                        // Taking the colour away is not kept: the face goes on setting the last colour chosen.
                        if (!chosen.isAutomatic) this.#faceFontColour = chosen;
                        return new CellFormatChange({ fontColour: chosen });
                    }),
            }),
            fill: item('fill', 'fill', () => new CellFormatChange({ fill: CellFill.solid(fill) }), {
                swatch: fill,
                list: () => this.#colourChoices(words.toolbarNoFill, format?.fill.colour, chosen => {
                    if (chosen.isAutomatic) return new CellFormatChange({ fill: CellFill.none });
                    this.#faceFill = chosen;
                    return new CellFormatChange({ fill: CellFill.solid(chosen) });
                }),
            }),
            borders: item('borders', 'borders', () => new CellFormatChange({ borders: borderPresets[border] }), {
                list: () => toolbarBorders.map(preset => choiceOf(words.toolbarBorder(preset), () => {
                    this.#faceBorder = preset;
                    this.#sheet.formatting.formatByUser(() => new CellFormatChange({ borders: borderPresets[preset] }), widensAsAHomeTabButtonDoes);
                })),
            }),
            alignTop: item('alignTop', 'alignTop', alignVertically('top'), { pressed: format?.placement.verticalAlignment === 'top' }),
            alignMiddle: item('alignMiddle', 'alignMiddle', alignVertically('center'), { pressed: format?.placement.verticalAlignment === 'center' }),
            alignBottom: item('alignBottom', 'alignBottom', alignVertically('bottom'), { pressed: format?.placement.verticalAlignment === 'bottom' }),
            alignLeft: item('alignLeft', 'alignLeft', align('left'), { pressed: format?.alignment === 'left' }),
            alignCenter: item('alignCenter', 'alignCenter', align('center'), { pressed: format?.alignment === 'center' }),
            alignRight: item('alignRight', 'alignRight', align('right'), { pressed: format?.alignment === 'right' }),
            // Each cell steps from its own indent (ADR-0873), and a step up sets Left where neither Left nor Right is.
            decreaseIndent: item('decreaseIndent', 'decreaseIndent', () => new CellFormatChange({ indentBy: -1 })),
            increaseIndent: item('increaseIndent', 'increaseIndent', () => new CellFormatChange({ indentBy: 1 })),
            wrapText: item('wrapText', 'wrapText', focused => new CellFormatChange({ wrap: !focused.placement.wrap }), { pressed: format?.placement.wrap === true }),
            // Merge & Centre, a press of which on a Merged Cell unmerges it, and Excel's four choices (ADR-0877 section 2). Any of
            // them may ask first, in the list's place.
            mergeCells: item('mergeCells', 'mergeCells', 'merge', {
                list: () => mergeChoices.map(kind => choiceOf(words.mergeChoice(kind), () => { this.#sheet.merging.mergeByUser(kind); }, { opensPopover: true })),
            }),
            numberFormat: item('numberFormat', undefined, undefined, {
                text: words.categoryName(shown),
                list: () => this.#numberFormatChoices(shown),
            }),
            percent: item('percent', 'percent', key('percent'), { shortcut: 'Ctrl+Shift+%' }),
            // Excel's Comma Style: Accounting's code with no symbol (ADR-0100, ADR-0830).
            comma: item('comma', 'comma', () => new CellFormatChange({ numberFormat: NumberFormat.parse(commaStyleCode(culture)) })),
            formatCells: item('formatCells', 'formatCells', 'formatCells', { shortcut: 'Ctrl+1' }),
            // Excel's View tab's menu (ADR-0730 section 4): not in the default row, unavailable where the Consumer's
            // counts fix the panes.
            freezePanes: item('freezePanes', undefined, undefined, {
                text: words.toolbarItem('freezePanes'),
                disabledReason: this.#sheet.panes.fixed ? words.panesFixed : undefined,
                list: () => this.#sheet.panes.choices(),
            }),
            // Excel's Home tab's Sort & Filter less its filter (ADR-0732 section 5): not in the default row.
            sort: item('sort', undefined, undefined, {
                text: words.toolbarItem('sort'),
                list: () => [
                    choiceOf(words.sortChoice('ascending'), () => { this.#sheet.sorting.sortByUser('ascending'); }, { opensPopover: true }),
                    choiceOf(words.sortChoice('descending'), () => { this.#sheet.sorting.sortByUser('descending'); }, { opensPopover: true }),
                    choiceOf(words.sortChoice('custom'), () => { this.#sheet.sorting.sortByUser('custom'); }, { opensPopover: true }),
                ],
            }),
            // Excel's Data tab's Filter (ADR-0733 section 4), a split control: a press turns the AutoFilter on or off, and
            // its list holds Clear and Reapply; not in the default row.
            filter: item('filter', undefined, 'filter', {
                text: words.toolbarItem('filter'), shortcut: 'Ctrl+Shift+L', list: () => this.#sheet.filtering.choices(),
            }),
            // Excel's Home tab's Conditional Formatting (ADR-0770 section 5): not in the default row.
            conditionalFormat: item('conditionalFormat', undefined, undefined, {
                text: words.toolbarItem('conditionalFormat'), list: () => this.#sheet.rules.choices(),
            }),
            // Excel's Data tab's Data Validation (ADR-0773 section 7): not in the default row.
            dataValidation: item('dataValidation', undefined, undefined, {
                text: words.toolbarItem('dataValidation'), list: () => this.#sheet.validation.menu(),
            }),
            // Excel's Review tab's Comments and Notes (ADR-0776 section 4): not in the default row.
            comments: item('comments', undefined, undefined, {
                text: words.toolbarItem('comments'), list: () => this.#sheet.annotations.menu(),
            }),
        };
        return toolbarRowsOf(this.#sheet.options).map((row, r) => {
            const { label, keyTip, items }: SheetToolbarRowOptions = row === 'default' ? { label: words.toolbarHomeRow, keyTip: 'H', items: defaultToolbarRow } : row;
            return {
                label,
                keyTip: keyTip?.toUpperCase(),
                // Each item's key is its place, so the item the keyboard is on stays named while the rows stay as they are.
                items: items.map((entry, i): SheetToolbarItem | 'separator' => {
                    if (entry === 'separator') return entry;
                    if (typeof entry === 'string') return { ...commands[entry], key: `${String(r)}-${entry}` };
                    return this.#consumerItem(entry, `${String(r)}-${String(i)}`);
                }),
            };
        });
    }

    // A Consumer's own button (ADR-0100): pressed as ExSheet's items are, and unavailable while an edit is open.
    #consumerItem(button: SheetToolbarButton, key: string): SheetToolbarItem {
        return {
            key, command: undefined, kind: 'button', name: button.text, tooltip: button.text, icon: undefined,
            text: button.content === undefined ? button.text : undefined, content: button.content, swatch: undefined,
            moreName: undefined, pressed: false,
            disabledReason: this.#sheet.isEditing ? this.#sheet.words.toolbarWhileEditing : button.disabledReason,
            // An edit opened since the last pass refuses the press, as ExSheet's own items do, whatever that pass showed.
            press: () => {
                if (!this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.toolbarWhileEditing)) button.onPress();
            },
            open: undefined,
            list: undefined,
            keyTip: button.keyTip?.toUpperCase(),
        };
    }

    // The Font menu (ADR-0875 section 5): the Normal Font, then the typefaces offered, the Focus cell's marked.
    #fontNameChoices(focused: string | undefined): SheetToolbarChoice[] {
        const { normalFont } = this.#sheet.workbook;
        const { fontNames: given } = this.#sheet.options;
        // Read anew after each change, and not at each paint: a Chrome that draws the item is handed its list with every view.
        if (this.#fontNames?.workbook !== this.#sheet.workbook || this.#fontNames.given !== given) {
            this.#fontNames = { workbook: this.#sheet.workbook, given, names: offeredFontNames(this.#sheet.workbook, this.#sheet.source.sheet.culture, given) };
        }
        return [normalFont.name, ...this.#fontNames.names].map((name, at) => choiceOf(at === 0 ? this.#sheet.words.normalFontName(name) : name, () => {
            this.#sheet.formatting.formatByUser(() => new CellFormatChange({ fontName: name }), widensAsAHomeTabButtonDoes);
        }, { selected: focused === undefined ? at === 0 : sameFontName(focused, name) }));
    }

    /** The Workbook's own typefaces may be others. */
    forgetFontNames(): void {
        this.#fontNames = undefined;
    }

    #categoryOf(format: NumberFormat, culture: Culture): NumberFormatCategory {
        const known = this.#shownCategory;
        if (known?.format === format && known.culture === culture) return known.category;
        const category = recogniseNumberFormat(format, culture).category;
        this.#shownCategory = { format, culture, category };
        return category;
    }

    // A colour control's list: the choice that takes the colour away, then the Office theme's colours and the ten
    // standard ones, as Format Cells offers them, the Focus cell's own marked (`undefined` where it has none). Each
    // sets through the Home tab buttons' widening.
    #colourChoices(takenAway: string, focus: CellColour | undefined, changeOf: (chosen: CellColour) => CellFormatChange): SheetToolbarChoice[] {
        const set = (chosen: CellColour) => (): void => { this.#sheet.formatting.formatByUser(() => changeOf(chosen), widensAsAHomeTabButtonDoes); };
        const swatches = [...formatCellsOffer.themeColours.flat(), ...formatCellsOffer.standardColours];
        return [
            // Automatic, which the Fill's change reads as No Fill.
            choiceOf(takenAway, set(automaticColour()), { selected: focus === undefined }),
            ...swatches.map(swatch => choiceOf(this.#sheet.words.swatchName(swatch), set(swatch.colour), {
                swatch: swatch.colour, selected: focus?.equals(swatch.colour) === true,
            })),
        ];
    }

    // The Number Format list: Excel's categories in Excel's order, each setting what Format Cells' Number tab sets when
    // the category is chosen with its defaults. Special is not on Excel's ribbon list, and More Number Formats… opens Format Cells.
    #numberFormatChoices(shown: NumberFormatCategory): SheetToolbarChoice[] {
        const culture = this.#sheet.source.sheet.culture;
        const choices: SheetToolbarChoice[] = [];
        for (const { category } of formatCellsOffer.categories) {
            if (category === 'special') continue;
            if (category === 'custom') {
                choices.push(choiceOf(this.#sheet.words.toolbarMoreNumberFormats, () => { this.#sheet.formatCells.open(); }, { opensPopover: true }));
                continue;
            }
            const label = this.#sheet.words.categoryName(category);
            const numberFormat = NumberFormat.parse(defaultCodeOf(category, culture));
            choices.push(choiceOf(label, () => {
                this.#sheet.formatting.formatByUser(() => new CellFormatChange({ numberFormat }), widensAsAHomeTabButtonDoes);
            }, { selected: category === shown }));
        }
        return choices;
    }

    // A Toolbar Item pressed: its change of the Focus cell's format on the Selection, widening as Excel's Home tab
    // buttons do, or Format Cells… opened. An edit open at the press, whatever the last pass showed, changes nothing,
    // and the notice says why.
    #pressed(act: ((focused: CellFormat) => CellFormatChange) | 'formatCells' | 'filter' | 'merge'): void {
        if (this.#sheet.refusals.refusedByOpenEdit(this.#sheet.words.toolbarWhileEditing)) return;
        if (act === 'formatCells') this.#sheet.formatCells.open();
        else if (act === 'filter') this.#sheet.filtering.toggleByUser();
        else if (act === 'merge') this.#sheet.merging.mergeByUser(this.#sheet.merging.focusIsMerged() ? 'unmergeCells' : 'mergeCenter');
        else this.#sheet.formatting.formatByUser(act, widensAsAHomeTabButtonDoes);
    }
}
