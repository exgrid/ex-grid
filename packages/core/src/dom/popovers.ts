// What stands over the grid (ADR-0039, ADR-0040): the Context Menu, a column's menu, the find panel, or contents in a frame, the
// Consumer's or the grid's own. One stands at a time, placed from the geometry the grid already holds; it takes the keyboard as
// it opens, and gives it back however it closes.

import { isA } from './any-window';
import { itemAt, unreachable } from '../must';
import { isThenable } from '../thenable';
import type { GridCommand } from './grid-command';
import {
    contextMenuRoomPx, contextMenuStyle, framedContextMenuStyle, MenuItems, popoverAcross, popoverMinWidthPx, besideCellStyle,
    underCellStyle, type CellBoxPx, type MenuKeyTable, type MenuPlace,
} from './menu-popover';
import { SlottedMenu, type GridChromeSlot, type GridMenuSlotContext } from './grid-chrome';
import type { FilterPlace } from './filter-panel';
import type { FindPlace } from './find-panel';
import { ConsumerPopoverFrame, type GridPopoverContext } from './consumer-popover';
import { writeAttribute } from './own-styles';
import type { GridHost } from './grid-host';
import { hasColumnMenu } from './taken-options';
import type { ClientPoint } from './open-edit';
import type { OrderTaken } from './order-taken';

/** What what stands over the grid asks of the grid. */
export type PopoversHost<Row> = Pick<GridHost<Row>,
    'bandHeightPx' | 'buttons' | 'columnMenu' | 'destroyed' | 'editor' | 'find' | 'inputOrder' | 'invalidate'
    | 'keyboard' | 'keyField' | 'labelOf' | 'options' | 'places' | 'root' | 'scroll' | 'scroller' | 'stillUnder'
    | 'underBar' | 'visualViewport' | 'works'>;

/** The popover standing (ADR-0039, ADR-0040): its element and the commands it shows, and where it stands. The Context Menu
 * is held where it was opened in the Viewport's readable box and against what: an order, columns or a source that moved
 * take the Selection its commands act on, and the menu with it (ADR-0011, ADR-0036). A column's menu stands under its
 * column's header, followed by the column's name (ADR-0010). The find panel stands in the grid's top right under the
 * header, and holds no commands (ADR-0055). Contents in a frame stand as `stands` says. */
export type OpenPopover = MenuPopover | { readonly kind: 'find'; readonly element: HTMLElement; readonly panel: FindPlace }
    | {
        readonly kind: 'consumer'; readonly element: HTMLElement; readonly frame: ConsumerPopoverFrame; readonly opening: object;
        readonly stands: FrameStands;
    };

/** How contents stand in the popover's frame: the grid's own, under the header, unless this says otherwise. */
export interface FrameStands {
    /** The contents are the Consumer's, whose closePopover closes them; the grid's own it leaves alone. */
    readonly consumers?: boolean;
    /** What the Consumer hears as its contents go, however the frame closes, before the frame leaves the page. */
    readonly closed?: (() => void) | undefined;
    /** The cell a Cell Button's press opened it under, and that cell's box as it stood then (ADR-0734 section 5). */
    readonly under?: { readonly row: unknown; readonly column: string; readonly box: CellBoxPx } | undefined;
    /** The Focus's cell's box as it stood when it was opened beside it (ADR-0776). */
    readonly beside?: CellBoxPx | undefined;
    /** The order and the source the grid's own contents name a row under (ADR-0871): one that moved takes them away. */
    readonly against?: OrderTaken | undefined;
}

// A menu's popover, the Context Menu's or a column's.
type MenuPopover = {
    readonly element: HTMLElement;
    readonly commands: readonly GridCommand[];
    readonly items: MenuPlace;
} & ({
    readonly kind: 'context';
    readonly leftPx: number;
    readonly topPx: number;
    readonly against: OrderTaken;
    /** Opened by touch: the menu stands in a frame placed against the visual viewport at this point, not in the
     * grid's box, which on a phone may be wider than the screen (ADR-0045 Q11, ADR-0262, ADR-0700 section 8). */
    readonly client?: ClientPoint | undefined;
} | {
    readonly kind: 'column';
    readonly column: string;
    /** The column's filter, below its commands, where the column can be filtered (ADR-0044). */
    readonly panel: FilterPlace | undefined;
});

// A menu about to stand: everything but the items standMenu makes.
type StandingPopover = MenuPopover extends infer P ? (P extends unknown ? Omit<P, 'items'> : never) : never;

/** Stands, places and closes what stands over the grid, one at a time: a menu, the find panel, or contents in a frame. */
export class Popovers<Row> {
    readonly #grid: PopoversHost<Row>;
    #standing: OpenPopover | undefined;

    constructor(grid: PopoversHost<Row>) {
        this.#grid = grid;
    }

    /** What stands, if anything does. */
    get standing(): OpenPopover | undefined {
        return this.#standing;
    }

    /** Which kind of popover stands. */
    get kind(): OpenPopover['kind'] | undefined {
        return this.#standing?.kind;
    }

    /** The find panel, while it is the popover that stands. */
    get findPlace(): FindPlace | undefined {
        return this.#standing?.kind === 'find' ? this.#standing.panel : undefined;
    }

    /** Whether what stands is placed against the visual viewport, as a touch's Context Menu is (ADR-0262). */
    get framed(): boolean {
        return this.#standing?.kind === 'context' && this.#standing.client !== undefined;
    }

    /** Whether a column menu's filter is still being answered its values. */
    get fetching(): boolean {
        return this.#standing?.kind === 'column' && this.#standing.panel?.fetching === true;
    }

    /** Whether what stands has a popup of its own open, whose Escape the key is. */
    get innerPopupOpen(): boolean {
        const popover = this.#standing;
        if (popover?.kind === 'consumer') return popover.frame.innerPopupOpen;
        if (popover?.kind === 'find') return popover.panel.innerPopupOpen;
        return popover !== undefined && (popover.items.innerPopupOpen || (popover.kind === 'column' && popover.panel?.innerPopupOpen === true));
    }

    /** Whether the popover a Cell Button opened stands under this cell now (ADR-0734 section 5). */
    standsUnder(row: Row, column: string): boolean {
        const popover = this.#standing;
        return popover?.kind === 'consumer' && popover.stands.under !== undefined && popover.stands.under.row === row && popover.stands.under.column === column;
    }

    /** Stands a menu's popover: its items in `container`, inside the popover's element, placed under the root
     * after the scroller, and its first enabled item taking the keyboard (ADR-0039). `lettered` marks Excel's
     * letters, the column menu's (ADR-0044). Where a Chrome slot is filled, its contents draw the items in
     * `container` instead, mounted once the popover stands, and answer through the same table (ADR-0390). */
    standMenu<Extra extends object>(popover: StandingPopover, container: HTMLElement, table: MenuKeyTable, lettered: boolean,
        slot?: { readonly name: string; readonly mount: GridChromeSlot<GridMenuSlotContext & Extra>; readonly extra: Extra }): void {
        const label = (id: string): string => this.#grid.labelOf(id);
        const answers = {
            run: (index: number) => { this.run(index); },
            cancel: () => { this.close(true); },
            answered: this.#grid.inputOrder.answer,
            toFilter: (where: 'filterFirst' | 'filterLast' | 'filterSearch') => { this.#grid.columnMenu.toFilter(where); },
        };
        const items: MenuPlace = slot === undefined
            ? new MenuItems(container, popover.commands, label, table, answers, lettered)
            : new SlottedMenu(container, slot.name, slot.mount, slot.extra, popover.commands, label, table,
                { ...answers, answered: this.#grid.inputOrder.answerInput },
                (control, preventScroll, owed) => { this.#grid.keyboard.giveToChrome(control, preventScroll, owed); });
        this.#standing = { ...popover, items };
        // A frame placed against the visual viewport follows it while it stands, and only then (ADR-0262).
        if (popover.kind === 'context' && popover.client !== undefined) this.#grid.visualViewport.hear();
        this.place();
        this.#grid.scroller.after(popover.element);
        try {
            items.focus();
        } catch (error) {
            // A slot whose contents could not be drawn leaves no empty menu standing.
            this.close(true);
            throw error;
        }
        // Contents a Framework Adapter draws later, a round trip away on a circuit, owe the keyboard the opening
        // asked for: meanwhile the grid holds it, wherever it stood, so a key typed before they are drawn is the
        // menu's (ADR-0410 section 5) and never lands on the page.
        if (items.focusOwed && this.#grid.root.ownerDocument.activeElement !== this.#grid.keyField) this.#grid.keyboard.take();
        this.#grid.invalidate();
    }

    /** A command chosen: the menu closes and the keyboard is back on the grid before it runs, so a command may
     * move the keyboard on itself, and the keys typed after it are the grid's (ADR-0039, ADR-0044's note of
     * 2026-10-12). */
    run(index: number): void {
        const popover = this.#standing;
        if (popover === undefined || popover.kind === 'find' || popover.kind === 'consumer') return;
        const shown = itemAt(popover.commands, index);
        if (!shown.enabled) return;
        // A column's commands are asked again as the grid stands now: the column may have moved, or the pinned
        // count changed, since the menu opened, and a command runs against what is, never what was (principle
        // 6). One no longer enabled runs nothing, and the menu is drawn again as the commands now stand, so the
        // user sees why.
        let command = shown;
        if (popover.kind === 'column') {
            const column = this.#grid.options.columns.findIndex(({ column: declared }) => declared.name === popover.column);
            const now = column < 0 ? undefined : this.#grid.columnMenu.commands(column).find(found => found.id === shown.id);
            if (now?.enabled !== true) {
                if (column < 0) this.close(true);
                else this.#grid.columnMenu.open(column);
                return;
            }
            command = now;
        }
        this.close(true);
        // A command still running takes its place in the Input Order: every input made after the press is held until
        // it settles (ADR-0421), as behind a declared key's answer. A failure its promise rejects with reaches the page
        // as that rejection, unheard.
        const ran = command.invoke();
        if (isThenable(ran)) this.#grid.works.place(() => ran);
        this.#grid.invalidate();
    }

    /** Stands a find panel as the popover, where none stands. */
    standFindPlace(panel: FindPlace): void {
        this.#standing = { kind: 'find', element: panel.element, panel };
        this.place();
        this.#grid.scroller.after(panel.element);
    }

    /** Stands a Consumer's own contents, checked as a script may hand them, whatever their types say; false while an edit
     * is open. `where` answers where they stand, asked once nothing refuses them. */
    openConsumers(content: (context: GridPopoverContext) => HTMLElement, label: string, closed: (() => void) | undefined,
        where: () => Pick<FrameStands, 'under' | 'beside'>): boolean {
        if (this.#grid.destroyed) throw new Error('This grid was destroyed.');
        if (typeof content !== 'function') throw new TypeError("A Consumer's popover's content is a function that makes its element (ADR-0050, item 16).");
        if (typeof label !== 'string' || label.trim() === '') throw new TypeError("A Consumer's popover is named in the Consumer's words: its label is not empty (ADR-0033).");
        const hears: unknown = closed;
        if (hears !== undefined && typeof hears !== 'function') throw new TypeError("A Consumer's popover's closed is the function that hears it close.");
        if (this.#grid.editor.open !== undefined) return false;
        this.standFrame(content, label, { consumers: true, closed, ...where() });
        return true;
    }

    /** Closes the Consumer's own contents, and none of the grid's. Whether they stood. */
    closeConsumers(): boolean {
        if (this.#standing?.kind !== 'consumer' || this.#standing.stands.consumers !== true) return false;
        this.close(true);
        return true;
    }

    /** Stands contents in the popover frame, the Consumer's or the grid's own, in place of any popover that stands. */
    standFrame(content: (context: GridPopoverContext) => HTMLElement, label: string, stands: FrameStands = {}): void {
        // The context speaks for this opening only: once another popover stands, its close closes nothing.
        const opening = {};
        const standing = (): ConsumerPopoverFrame | undefined => {
            const popover = this.#standing;
            return popover?.kind === 'consumer' && popover.opening === opening ? popover.frame : undefined;
        };
        const context: GridPopoverContext = Object.freeze({
            close: () => { if (standing() !== undefined) this.close(true); },
            innerPopupChanged: (open: boolean) => {
                const frame = standing();
                if (frame !== undefined) frame.innerPopupOpen = open;
            },
        });
        const contents: unknown = content(context);
        if (!isA(contents, 'HTMLElement')) throw new TypeError("A Consumer's popover's content function answers the element to show (ADR-0050, item 16).");
        // The contents may have opened another popover as they were made: this one takes its place.
        this.close(false);
        const frame = new ConsumerPopoverFrame(this.#grid.root.ownerDocument, label, contents, this.#grid.inputOrder.answer);
        this.#standing = { kind: 'consumer', element: frame.element, frame, opening, stands };
        this.place();
        if (stands.under !== undefined) this.#grid.buttons.showOpen();
        this.#grid.scroller.after(frame.element);
        frame.focusFirst();
        this.#grid.inputOrder.answer();
    }

    /** Closes the popover standing. However the core closes it, the keyboard comes back to the grid
     * (`giveBack`, ADR-0039); a press that dismisses it keeps its own meaning, and where it lands decides.
     * Taken back only while it is still this grid's, or on nothing, as the C# core's reclaimFocus takes it:
     * a menu an order or a shrink closes after the user has put the keyboard on another grid or a field of
     * the page's must not take it from there mid-typing (ADR-0018). */
    close(giveBack: boolean): void {
        const popover = this.#standing;
        if (popover === undefined) return;
        this.#standing = undefined;
        const doc = this.#grid.root.ownerDocument;
        // Read before the contents go: a slot's cleanup that empties it moves DOM focus off what it held.
        const held = popover.element.contains(doc.activeElement);
        // A Chrome slot's contents are taken away before their slot goes (ADR-0390). A cleanup of the Consumer's that
        // throws still leaves no part of the popover standing, and the failure is said once it is gone.
        try {
            if (popover.kind === 'column') popover.panel?.close();
        } finally {
            try {
                if (popover.kind === 'column' || popover.kind === 'context') popover.items.dispose();
                else if (popover.kind === 'find') popover.panel.dispose();
                else popover.stands.closed?.();
            } finally {
                this.#gone(popover, held, giveBack);
            }
        }
    }

    // The rest of a popover's closing, once its contents are gone.
    #gone(popover: OpenPopover, held: boolean, giveBack: boolean): void {
        const doc = this.#grid.root.ownerDocument;
        if (popover.kind === 'consumer' && popover.stands.under !== undefined) this.#grid.buttons.showOpen();
        if (popover.kind === 'find') this.#grid.find.panelGone();
        const active = doc.activeElement;
        const ours = active === null || active === doc.body || active === doc.documentElement || this.#grid.root.contains(active);
        popover.element.remove();
        this.#grid.visualViewport.release();
        if (held || (giveBack && ours)) this.#grid.keyboard.take();
        this.#grid.invalidate();
    }

    /** Closes the frame that holds an element, as Escape does, where that is what stands. */
    closeFrameAround(element: HTMLElement): void {
        const popover = this.#standing;
        if (popover?.kind === 'consumer' && popover.element.contains(element)) this.close(true);
    }

    /** A box that shrinks until the popover has less than a row of room would leave it showing no item, and still holding
     * the keyboard: it closes as a Cancel. Only a shrink does: one opened in a box that small is the Consumer's box, not a
     * change (ADR-0040). */
    boxShrunk(visibleHeightPx: number): void {
        const popover = this.#standing;
        if (popover !== undefined && this.#roomPx(popover, visibleHeightPx) < this.#grid.options.metrics.rowHeightPx) this.close(true);
    }

    /** The Context Menu's commands act on the Selection it was opened over; an order, columns or a source that moved took
     * that Selection, and the menu goes with it, as a Cancel (ADR-0011, ADR-0036). A column's menu follows its column
     * wherever it moved, and goes with it, or with its ▾ when the column menu is hidden, on the grid or on the column.
     * The find panel stands through both: a step's answer is judged against the order it was asked under. So does a
     * Consumer's popover: what it acts on is the Consumer's to judge (ADR-0050, item 16). The grid's own Row height form
     * names its row by position, and goes with the order it was opened under (ADR-0871). */
    reconcile(columnsMoved: boolean): void {
        const popover = this.#standing;
        if (popover === undefined || popover.kind === 'find') return;
        const goes = popover.kind === 'consumer' ? popover.stands.against !== undefined && !this.#grid.stillUnder(popover.stands.against)
            : popover.kind === 'context' ? columnsMoved || !this.#grid.stillUnder(popover.against)
                : !this.#grid.options.columns.some(shown => shown.column.name === popover.column && hasColumnMenu(this.#grid.options, shown));
        if (goes) this.close(true);
    }

    /** Writes the popover's place and bounds, from the geometry the grid already holds (ADR-0040): again as the box
     * changes, never measured. */
    place(): void {
        const popover = this.#standing;
        if (popover === undefined) return;
        if (popover.kind === 'context' && popover.client !== undefined) {
            const rect = this.#grid.visualViewport.rect;
            if (rect !== undefined) writeAttribute(popover.element, 'style', framedContextMenuStyle(popover.client, rect));
            // A frame stands on the page's frame layer, above its own fixed bars (ADR-0700 section 9).
            writeAttribute(popover.element, 'data-ex-framed', '');
            return;
        }
        const style = this.#styleOf(popover);
        if (style !== undefined) writeAttribute(popover.element, 'style', this.#grid.underBar(style));
    }

    // Where the popover stands in the grid's box, under its bands, and how large it may be; none for the menu of a
    // column that is gone.
    #styleOf(popover: OpenPopover): string | undefined {
        const { bandHeightPx } = this.#grid;
        const { visibleWidthPx, visibleHeightPx } = this.#grid.scroll;
        const maxHeight = `max-height: ${this.#roomPx(popover, visibleHeightPx)}px`;
        switch (popover.kind) {
            case 'context':
                return contextMenuStyle(popover.leftPx, bandHeightPx + popover.topPx, visibleWidthPx, visibleHeightPx);
            case 'consumer': {
                const { under, beside } = popover.stands;
                if (under !== undefined) return underCellStyle(under.box, visibleWidthPx, visibleHeightPx);
                const besideCell = beside === undefined ? undefined : besideCellStyle(beside, bandHeightPx, visibleWidthPx, visibleHeightPx);
                if (besideCell !== undefined) return besideCell;
                // Under the header, centred across the grid, as wide as its contents within the grid's width (ADR-0050,
                // item 16).
                const widest = Math.max(0, visibleWidthPx);
                return `left: ${widest / 2}px; top: ${bandHeightPx}px; transform: translateX(-50%); `
                    + `width: max-content; min-width: ${Math.min(popoverMinWidthPx, widest)}px; max-width: ${widest}px; ${maxHeight}`;
            }
            // In the grid's top right, under the header, anchored by its right edge at the Viewport's with the width
            // bounds every popover is clamped with, so it never reaches past the grid's left edge either (ADR-0040).
            case 'find':
                return `left: ${Math.max(0, visibleWidthPx)}px; top: ${bandHeightPx}px; transform: translateX(-100%); `
                    + `${popoverAcross(0, visibleWidthPx).widths}; ${maxHeight}`;
            // Under its column's header, from the band's foot to the box's (ADR-0040).
            case 'column': {
                const column = this.#grid.options.columns.findIndex(({ column: { name } }) => name === popover.column);
                if (column < 0) return undefined;
                const { leftPx, widths } = popoverAcross(this.#grid.places.leftPxOf(column), visibleWidthPx);
                return `left: ${leftPx}px; top: ${bandHeightPx}px; ${widths}; ${maxHeight}`;
            }
            default: return unreachable(popover);
        }
    }

    // How tall the popover may be in a box `visibleHeightPx` tall: the Context Menu's side of the pointer, a
    // column menu's room below the header band (ADR-0040).
    #roomPx(popover: OpenPopover, visibleHeightPx: number): number {
        return popover.kind === 'context'
            ? contextMenuRoomPx(this.#grid.bandHeightPx + popover.topPx, visibleHeightPx)
            : Math.max(0, visibleHeightPx - this.#grid.bandHeightPx);
    }

    /** Takes what stands away with the grid, a Chrome slot's contents as a Template cell's are, and answers what the
     * opener's closed threw, which the grid throws once the rest of it has gone. */
    dispose(): { readonly error: unknown } | undefined {
        const popover = this.#standing;
        this.#standing = undefined;
        if (popover?.kind === 'find') popover.panel.dispose();
        else if (popover?.kind === 'consumer') {
            try {
                popover.stands.closed?.();
            } catch (error: unknown) { // oxlint-disable-line ex-grid/no-catch -- destroy rethrows it, once it has run the rest
                return { error };
            }
        } else popover?.items.dispose();
        return undefined;
    }
}
