// The keys a Sheet takes beside its grid's: Ctrl+PageUp and Ctrl+PageDown for its tabs (ADR-0331 section 4), the
// toolbar's KeyTips (ADR-0100), and those it declares to the grid, which the grid hands it in their turn (ADR-0240).

import type { GridDeclaredKeyPress } from '@ex-grid/core';
import { sheetFilterKeyOf } from '../sheet-filter-keys';
import { sheetAnnotationKeyOf } from '../sheet-annotation-keys';
import { sheetTabKeys, sheetTabStepOf } from '../sheet-tab-keys';
import { sheetFormatKeyOf } from '../sheet-format-keys';
import { sheetStructureKeyOf } from '../sheet-structure-keys';
import { sheetHidingKeyOf } from '../sheet-hiding-keys';
import { isImeKey } from '../ime-key';
import type { SheetHost } from './sheet-host';

/** What the keys ask of the Sheet. */
export type SheetKeysHost = Pick<SheetHost,
    'annotations' | 'commands' | 'filtering' | 'formatting' | 'formula' | 'goTo' | 'grid' | 'gridElement' | 'hiding' | 'isEditing'
    | 'notice' | 'options' | 'panels' | 'source' | 'states' | 'tabGestures' | 'tabs' | 'toolbar'>;

// Excel's key for the ribbon, which hides and shows the Sheet Toolbar (ADR-0100).
const toolbarToggleKey = 'Control+F1';

/** Hears the Sheet's own keys, and says which part each is for. */
export class SheetKeys {
    readonly #sheet: SheetKeysHost;
    // The Alt key went down alone where the toolbar's keys are heard, and its release has not been heard: the release
    // starts the KeyTips, unless another key went down first, a chord, which is not a KeyTip.
    #altAlone = false;

    constructor(sheet: SheetKeysHost) {
        this.#sheet = sheet;
    }

    /** Ctrl+PageUp and Ctrl+PageDown show the Sheet before or after the one shown, never past the first or the last;
     * Shift+F11 adds a Sheet before it. Claimed from the browser wherever in the Sheet the keyboard is. */
    readonly onKey = (event: KeyboardEvent): void => {
        const grid = this.#sheet.grid;
        if (isImeKey(event) || grid === undefined) return;
        if (this.#toolbarKey(event)) return;
        const key = grid.keyName(event);
        const step = sheetTabStepOf(key);
        if (step === undefined && key !== sheetTabKeys.insert) {
            this.#onCellKey(event, key);
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (step === undefined) {
            this.#sheet.tabGestures.add(true);
            return;
        }
        if (this.#sheet.formula.refusedSwitch(true)) return;
        // A hidden Sheet is passed over (ADR-0735 section 4).
        const sheets = this.#sheet.states.shownSheets;
        const sheet = sheets[sheets.indexOf(this.#sheet.source.sheet) + step];
        if (sheet === undefined) return;
        this.#sheet.notice.clear();
        const onTabs = this.#sheet.tabs.holdsKeyboard;
        this.#sheet.goTo(sheet);
        if (onTabs) this.#sheet.tabs.focus(sheet);
    };

    // The Sheet Toolbar's keys (ADR-0100), while it is shown: the Alt key alone and F10 start the KeyTips where the grid
    // takes keys; while an edit is open they start nothing, and the browser's menu does not open from them either, which
    // would take the keyboard from the edit (ADR-0450's run, 2026-11-02: Chrome's did). Escape in a list a KeyTip opened
    // goes back to its row's KeyTips, as Excel's does (R2 (b)). Answers whether the key was one of them.
    #toolbarKey(event: KeyboardEvent): boolean {
        if (this.#sheet.options.showToolbar !== true) return false;
        const target = event.target;
        // While the KeyTips stand every key typed on the band is theirs, a key the Sheet would claim among them.
        if (this.#sheet.toolbar.showsKeyTips && target === this.#sheet.toolbar.band) return true;
        const choices = this.#sheet.panels.choices.kept;
        const keyTipRow = choices?.keyTipRow;
        if (event.key === 'Escape' && keyTipRow !== undefined && target instanceof Node && choices?.panel.element.contains(target) === true) {
            event.preventDefault();
            event.stopPropagation();
            this.#sheet.panels.endLists();
            this.#sheet.toolbar.backToKeyTips(keyTipRow);
            return true;
        }
        const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (event.key === 'Alt') {
            this.#altAlone = plain && this.#takesGridKeys(target);
            return this.#altAlone;
        }
        // Any other key between an Alt's press and its release: that Alt is not alone.
        this.#altAlone = false;
        if (event.key !== 'F10' || !plain || event.altKey || !this.#takesGridKeys(target)) return false;
        if (this.#sheet.isEditing) {
            event.preventDefault();
            return true;
        }
        if (!this.#sheet.toolbar.startKeyTips()) return false;
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    /** The Alt key's release, when it went down alone, starts the KeyTips; its default, which would take the keyboard
     * to the browser's menu, is the KeyTips' too. While an edit is open it starts nothing, and its default is still
     * held. */
    readonly onKeyUp = (event: KeyboardEvent): void => {
        if (event.key !== 'Alt' || !this.#altAlone) return;
        this.#altAlone = false;
        if (this.#sheet.options.showToolbar !== true || !this.#takesGridKeys(event.target)) return;
        if (this.#sheet.isEditing || this.#sheet.toolbar.startKeyTips()) event.preventDefault();
    };

    /** The keyboard leaving where it was between an Alt's press and its release, as Alt+Tab takes it from the page: no
     * release comes, and a later one is not that Alt's. */
    readonly onFocusOut = (): void => { this.#altAlone = false; };

    /** A press or a wheel between an Alt's press and its release, as Alt+click and Alt+wheel are: that Alt is not
     * alone. */
    readonly forgetAlt = (): void => { this.#altAlone = false; };

    // Where the Sheet's own keys are heard: in the grid, outside a panel it opened and the Name Box, whose fields keep
    // their own keys, as the C# Sheet's declared keys are.
    #takesGridKeys(target: EventTarget | null): boolean {
        return target instanceof Element && this.#sheet.gridElement.contains(target) && target.closest('.ex-popover, .ex-name-box') === null;
    }

    // Excel's formatting keys and its insert and delete keys on the Sheet Toolbar's band (ADR-0071, "Keys"; ADR-0100),
    // whose tooltips name them. Where the grid takes keys they are its declared keys, taken by the grid in their place
    // in the Input Order and heard by onDeclaredKey (ADR-0050 item 14); the Name Box and a panel the grid opened keep
    // their own. Ctrl+1 waits on Format Cells.
    #onCellKey(event: KeyboardEvent, key: string): void {
        if (key === toolbarToggleKey) {
            this.#toolbarToggleKey(event);
            return;
        }
        const format = sheetFormatKeyOf(key);
        const structure = format === undefined ? sheetStructureKeyOf(key) : undefined;
        if (format === undefined && structure === undefined) return;
        const target = event.target;
        // Ctrl+1 inside Format Cells opens nothing more, and is not the browser's, whose Ctrl+1 leaves the page.
        if (format === 'formatCells' && target instanceof Element && target.closest('.ex-format-cells, .ex-format-cells-slot') !== null) {
            event.preventDefault();
            return;
        }
        // The band leaves Ctrl's keys to the Sheet.
        if (target !== this.#sheet.toolbar.band) return;
        event.preventDefault();
        event.stopPropagation();
        if (format !== undefined) this.#sheet.formatting.onKey(format);
        else if (structure !== undefined) this.#sheet.commands.onStructureKey(structure);
    }

    /** A formatting key or an insert or delete key, taken by the grid where it holds the keyboard, on the Selection it
     * held at the key (ADR-0050 item 14). */
    readonly onDeclaredKey = (press: GridDeclaredKeyPress): void => {
        const format = sheetFormatKeyOf(press.key);
        if (format !== undefined) {
            this.#sheet.formatting.onKey(format);
            return;
        }
        const hiding = sheetHidingKeyOf(press.key);
        if (hiding !== undefined) {
            this.#sheet.hiding.onKey(hiding);
            return;
        }
        const filtering = sheetFilterKeyOf(press.key);
        if (filtering !== undefined) {
            this.#sheet.filtering.toggleByUser();
            return;
        }
        const annotation = sheetAnnotationKeyOf(press.key);
        if (annotation !== undefined) {
            this.#sheet.annotations.open(annotation);
            return;
        }
        const structure = sheetStructureKeyOf(press.key);
        if (structure === undefined) throw new Error(`Internal: '${press.key}' is not one of the keys the Sheet declares.`);
        this.#sheet.commands.onStructureKey(structure);
    };

    // Ctrl+F1, claimed only where the Consumer hears it: the toolbar's other state is told, and the Consumer shows it.
    #toolbarToggleKey(event: KeyboardEvent): void {
        const changed = this.#sheet.options.onShowToolbarChanged;
        const target = event.target;
        if (changed === undefined || (target !== this.#sheet.toolbar.band && !this.#takesGridKeys(target))) return;
        event.preventDefault();
        event.stopPropagation();
        changed(this.#sheet.options.showToolbar !== true);
    }
}
