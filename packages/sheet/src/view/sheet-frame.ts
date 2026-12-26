// What stands around the Sheet's grid: the toolbar above it, the Sheet Tabs and the notice beneath it, and how tall
// that leaves the grid (ADR-0331, ADR-0100). The heights are told to the grid from the options and the metrics: nothing
// is measured.

import { builtInCommandLabel, reloadNoticeLabelIds, type ViewportSize } from '@ex-grid/core';
import { stylesheetName, stylesheetStamp } from '../shipped-stylesheet';
import { SheetToolbar } from '../sheet-toolbar';
import type { SheetHost } from './sheet-host';
import { bandRowPxOf, tabsHeightOf } from './option-metrics';
import type { SheetOptions } from '../sheet-options';
import { toolbarRowsOf } from '../sheet-toolbar-rows';

/** What the frame asks of the Sheet. */
export type SheetFrameHost = Pick<SheetHost,
    'commands' | 'element' | 'grid' | 'gridElement' | 'options' | 'panels' | 'source' | 'states' | 'tabGestures' | 'tabs' | 'toolbar'
    | 'toolbarItems' | 'words'>;

// ExSheet's stylesheet's notice (ADR-0123, ERR-11), last in the root, as the Razor component drew it: shown by a stylesheet of another version,
// hidden by its own, with no script. The Sheet's grid draws ExGrid's, and the Chrome's beside it.
function stylesheetNoticeElement(): HTMLElement {
    const element = document.createElement('div');
    element.setAttribute('data-ex-notice', 'stylesheet');
    element.setAttribute('data-ex-stylesheet', stylesheetName);
    element.setAttribute('data-ex-stamp', stylesheetStamp);
    element.style.display = 'none';
    return element;
}

/** The Sheet's bands around its grid, and the height they leave it. */
export class SheetFrame {
    readonly #sheet: SheetFrameHost;
    /** What says to reload a page whose ExSheet stylesheet is another version's (ADR-0123). */
    readonly stylesheetNotice: HTMLElement = stylesheetNoticeElement();
    // The style properties the Sheet set on its element (setStyle), each with the value the Consumer had given it.
    readonly #framed = new Map<string, { readonly value: string; readonly priority: string }>();

    constructor(sheet: SheetFrameHost) {
        this.#sheet = sheet;
    }

    /** A band of the Sheet's own, a Toolbar Row or the tabs: the Formula Bar's height, so they read as bands of one
     * frame, as the C# Sheet draws them. */
    get bandRowPx(): number {
        return bandRowPxOf(this.#sheet.options);
    }

    get #tabsHeightPx(): number {
        return tabsHeightOf(this.#sheet.options);
    }

    /** The Sheet's box, its toolbar and its tabs. With neither band the element lays out as if they were not there.
     * With either, it holds the grid and its bands: at the declared width, or under a stretched height as a column as
     * tall as its parent, in which the grid takes what the bands leave. */
    paint(): void {
        const tabs = this.#sheet.options.showSheetTabs !== false;
        const toolbar = this.#sheet.options.showToolbar === true;
        if (!tabs && this.#sheet.tabs.area.isConnected) {
            // The faces a Chrome drew go with the band, and are drawn again when it is shown.
            this.#sheet.tabs.dispose();
            this.#sheet.tabs.area.remove();
        }
        if (!toolbar && this.#sheet.toolbar.band.isConnected) {
            // A band taken away takes its KeyTips and an item's list with it, and while it holds the keyboard hands it
            // back first, so the next key is not the page's.
            this.#sheet.toolbar.dropKeyTips();
            this.#sheet.panels.endLists();
            const holds = this.#sheet.toolbar.holdsKeyboard;
            this.#sheet.toolbar.band.remove();
            if (holds) this.#sheet.grid?.focus();
        }
        if (!tabs && !toolbar) {
            this.setStyle({});
            return;
        }
        const { viewportWidth, viewportHeight } = this.#sheet.options;
        const width = typeof viewportWidth === 'number' ? { width: `${String(viewportWidth)}px` } : { 'min-width': '0' };
        this.setStyle(viewportHeight === 'stretch'
            ? { display: 'flex', 'flex-direction': 'column', height: '100%', flex: '1 1 auto', 'min-height': '0', ...width }
            : { display: 'block', ...width });
        if (toolbar) {
            if (!this.#sheet.toolbar.band.isConnected) this.#sheet.gridElement.before(this.#sheet.toolbar.band);
            this.#sheet.toolbarItems.paint();
        }
        if (tabs) {
            if (!this.#sheet.tabs.area.isConnected) this.#sheet.gridElement.after(this.#sheet.tabs.area);
            this.#sheet.tabGestures.forgetGone();
            this.#sheet.tabs.paint({
                sheets: this.#sheet.states.shownSheets, shown: this.#sheet.source.sheet, heightPx: this.#tabsHeightPx,
                listName: this.#sheet.words.sheetTabsName, addName: this.#sheet.words.newSheetName,
                protectedName: name => this.#sheet.words.protectedSheetTabName(name),
                tabFace: this.#sheet.options.chrome?.sheetTab, addFace: this.#sheet.options.chrome?.sheetTabAdd,
            });
        }
    }

    /** The properties of the element's style the Sheet sets, and only those: one it stops setting gets back the value
     * the Consumer had given it, so what the Consumer set there stays theirs. */
    setStyle(properties: Readonly<Record<string, string>>): void {
        const style = this.#sheet.element.style;
        for (const [name, given] of this.#framed) {
            if (name in properties) continue;
            this.#framed.delete(name);
            if (given.value === '') style.removeProperty(name);
            else style.setProperty(name, given.value, given.priority);
        }
        for (const [name, value] of Object.entries(properties)) {
            if (!this.#framed.has(name)) this.#framed.set(name, { value: style.getPropertyValue(name), priority: style.getPropertyPriority(name) });
            if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
        }
    }

    /** The grid's height under `options`: the Sheet's, less its bands. A Sheet too short to hold them is refused by
     * name. */
    gridHeight(options: SheetOptions): ViewportSize | undefined {
        const height = options.viewportHeight;
        if (typeof height !== 'number') return height;
        const tabs = tabsHeightOf(options);
        const toolbar = options.showToolbar === true ? SheetToolbar.heightPx(toolbarRowsOf(options).length, bandRowPxOf(options)) : 0;
        if (height <= tabs + toolbar) {
            const bands = [
                ...(toolbar > 0 ? [`its Sheet Toolbar's ${String(toolbar)}px band (ADR-0100)`] : []),
                ...(tabs > 0 ? [`its Sheet Tabs' ${String(tabs)}px band (ADR-0331)`] : []),
            ];
            throw new RangeError(`A Sheet of ${String(height)}px cannot hold ${bands.join(', ')} and a grid.`);
        }
        return height - tabs - toolbar;
    }

    /** The stylesheet's notice says the Consumer's words where its commandLabel has some, as the grid's does. */
    wordStylesheetNotice(): void {
        const id = reloadNoticeLabelIds.stylesheet;
        const words = this.#sheet.commands.label(id) ?? builtInCommandLabel(id);
        if (this.stylesheetNotice.textContent !== words) this.stylesheetNotice.textContent = words;
    }
}
