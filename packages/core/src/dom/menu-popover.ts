// The built-in Chrome's menu (ADR-0010, ADR-0036, ADR-0039): an item per command, and the keys inside it,
// answered by `MenuKeys`' table against the menu's place. The grid's key listener takes Escape alone from
// inside a popover (ADR-0012); every other key is the item's, and what it means is the table's, so another
// Chrome answers it the same way. Where the menu stands, and what closing it does, are the grid's.

import { firstEnabled, letterOf, splitAtLetter, type MenuItem, type MenuKey } from '../chrome/menu-keys';
import { itemAt } from '../must';
import type { GridCommand } from './grid-command';

/** A popover is no narrower than this, unless the grid is (ADR-0040). Emitted inline, never a stylesheet
 * value beside it (ADR-0027). */
export const popoverMinWidthPx = 200;
/** And no wider than this, nor than the grid. */
const popoverMaxWidthPx = 320;

/**
 * Where a popover stands across the grid and how wide it may grow (ADR-0027, ADR-0040): no narrower than
 * {@link popoverMinWidthPx}, no wider than {@link popoverMaxWidthPx} or the grid, and its left edge clamped
 * by that widest, so however wide its contents make it, its right edge stays inside the grid's box.
 */
export function popoverAcross(wantedLeftPx: number, visibleWidthPx: number): { readonly leftPx: number; readonly widths: string } {
    const widest = Math.min(popoverMaxWidthPx, Math.max(0, visibleWidthPx));
    const narrowest = Math.min(popoverMinWidthPx, widest);
    const leftPx = Math.min(Math.max(wantedLeftPx, 0), Math.max(0, visibleWidthPx - widest));
    return { leftPx, widths: `min-width: ${narrowest}px; max-width: ${widest}px` };
}

/**
 * Where the Context Menu stands (ADR-0040): at the pointer, `atPx` down the grid's box and clamped inside
 * it, on whichever side of the pointer the grid has more room, and bounded by that room. Above, it hangs from
 * the pointer by its own height, a translate of its own box: nothing is measured.
 */
export function contextMenuStyle(leftPx: number, atPx: number, visibleWidthPx: number, visibleHeightPx: number): string {
    const at = Math.min(Math.max(atPx, 0), Math.max(0, visibleHeightPx));
    const below = visibleHeightPx - at;
    const { leftPx: left, widths } = popoverAcross(leftPx, visibleWidthPx);
    const hangs = below >= at ? '' : 'transform: translateY(-100%); ';
    return `left: ${left}px; top: ${at}px; ${hangs}${widths}; max-height: ${Math.max(below, at)}px`;
}

/** A cell's box in the grid's box, below the header band's top: what a Cell Button's popover stands against. */
export interface CellBoxPx {
    readonly leftPx: number;
    readonly rightPx: number;
    readonly topPx: number;
    readonly bottomPx: number;
}

/**
 * Where the popover a Cell Button opens stands (ADR-0734 section 5): under the cell, from its left edge when the room to
 * the right of that edge is at least the room to the left of its right edge, else hung from its right edge; below the
 * cell when there is at least as much room below as above, else above it. Hanging is a translate of its own box, and
 * every bound comes from the cell's box and the grid's: nothing is measured.
 */
export function underCellStyle(cell: CellBoxPx, visibleWidthPx: number, visibleHeightPx: number): string {
    const width = Math.max(0, visibleWidthPx);
    const height = Math.max(0, visibleHeightPx);
    const left = Math.min(Math.max(cell.leftPx, 0), width);
    const right = Math.min(Math.max(cell.rightPx, 0), width);
    const top = Math.min(Math.max(cell.topPx, 0), height);
    const bottom = Math.min(Math.max(cell.bottomPx, 0), height);
    const rightward = width - left >= right;
    const below = height - bottom >= top;
    const room = rightward ? width - left : right;
    const x = rightward ? left : right;
    const y = below ? bottom : top;
    const hangs = rightward && below ? '' : `transform: translate(${rightward ? '0' : '-100%'}, ${below ? '0' : '-100%'}); `;
    return `left: ${x}px; top: ${y}px; ${hangs}width: max-content; min-width: ${Math.min(popoverMinWidthPx, room)}px; max-width: ${room}px; `
        + `max-height: ${below ? height - bottom : top}px`;
}

// The room a popover beside a cell asks for: a line of a sentence or so of text.
const besideCellMinPx = 260;

// The height a popover under or over a cell asks for: some lines of text, a field and a row of buttons.
const nearCellMinPx = 160;

/**
 * Where a popover beside a cell stands, so that the cell is seen while it is written about (ADR-0776 section 4): right of the cell where
 * there is as much room as left of it, else left; level with the cell's top edge and down, or with its bottom edge and up, whichever has
 * the more room. Where neither side has the width, as on a phone, it stands under the cell or over it, whichever has the more room,
 * centred across the grid. `undefined` where the cell is out of view under the header band, `bandPx`, or past the box, or where
 * none of the four has the room: the popover then stands where it does without a cell. Every bound comes from the cell's box and
 * the grid's.
 */
export function besideCellStyle(cell: CellBoxPx, bandPx: number, visibleWidthPx: number, visibleHeightPx: number): string | undefined {
    if (cell.bottomPx <= bandPx || cell.topPx >= visibleHeightPx || cell.rightPx <= 0 || cell.leftPx >= visibleWidthPx) return undefined;
    const rightward = visibleWidthPx - cell.rightPx >= cell.leftPx;
    const room = rightward ? visibleWidthPx - cell.rightPx : cell.leftPx;
    const top = Math.max(cell.topPx, bandPx);
    const bottom = Math.min(cell.bottomPx, visibleHeightPx);
    if (room < besideCellMinPx) {
        const [over, under] = [top - bandPx, visibleHeightPx - bottom];
        if (Math.max(over, under) < nearCellMinPx) return undefined;
        const below = under >= over;
        return `left: ${visibleWidthPx / 2}px; top: ${below ? bottom : top}px; transform: translate(-50%, ${below ? '0' : '-100%'}); width: max-content; `
            + `min-width: ${Math.min(popoverMinWidthPx, visibleWidthPx)}px; max-width: ${visibleWidthPx}px; max-height: ${below ? under : over}px`;
    }
    const down = visibleHeightPx - top >= bottom - bandPx;
    const hangs = rightward && down ? '' : `transform: translate(${rightward ? '0' : '-100%'}, ${down ? '0' : '-100%'}); `;
    return `left: ${rightward ? cell.rightPx : cell.leftPx}px; top: ${down ? top : bottom}px; ${hangs}width: max-content; min-width: ${popoverMinWidthPx}px; `
        + `max-width: ${room}px; max-height: ${down ? visibleHeightPx - top : bottom - bandPx}px`;
}

/** The visual viewport's rectangle in the layout viewport's coordinates, as the browser reports it (ADR-0262). */
export interface VisualRect {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

/** How far a frame placed against the visual viewport keeps from its edges. */
export const visualMarginPx = 8;

/**
 * Where a Context Menu opened by touch stands (ADR-0045 Q11, ADR-0262, ADR-0700 section 8): fixed in the layout
 * viewport at the finger, held inside the visual viewport, the part of the page the user sees, rather than inside the
 * grid's box, which on a phone may reach past the screen. It opens to the right of the finger where the menu's least
 * width fits there, else to its left, hanging from the finger by its own width, as wide as the room on that side
 * allows; down, on the side with more room, bounded by that room, hanging by its own height above. Nothing is
 * measured: the finger's point and the rectangle are the browser's reports.
 */
export function framedContextMenuStyle(client: { readonly x: number; readonly y: number }, rect: VisualRect): string {
    const left = rect.left + visualMarginPx;
    const top = rect.top + visualMarginPx;
    const width = Math.max(0, rect.width - (2 * visualMarginPx));
    const height = Math.max(0, rect.height - (2 * visualMarginPx));
    const x = Math.min(Math.max(client.x - left, 0), width);
    const at = Math.min(Math.max(client.y - top, 0), height);
    const right = width - x;
    const toRight = right >= Math.min(popoverMinWidthPx, width) || right >= x;
    const room = toRight ? right : x;
    const widest = Math.min(popoverMaxWidthPx, room);
    const below = height - at;
    const above = below < at;
    const transform = toRight && !above ? '' : `transform: translate(${toRight ? '0' : '-100%'}, ${above ? '-100%' : '0'}); `;
    return `position: fixed; left: ${String(left + x)}px; top: ${String(top + at)}px; ${transform}`
        + `min-width: ${String(Math.min(popoverMinWidthPx, widest))}px; max-width: ${String(widest)}px; max-height: ${String(Math.max(below, at))}px`;
}

/** The editing dialog's place (ADR-0700 section 9): across the top of the visual viewport, inside its margin, and no
 * taller than it, so a software keyboard rising from the bottom leaves the field and its buttons in view. */
export function editDialogStyle(rect: VisualRect): string {
    return `position: fixed; left: ${String(rect.left + visualMarginPx)}px; top: ${String(rect.top + visualMarginPx)}px; `
        + `width: ${String(Math.max(0, rect.width - (2 * visualMarginPx)))}px; max-height: ${String(Math.max(0, rect.height - (2 * visualMarginPx)))}px`;
}

/** The Fill bar's place (ADR-0700 section 11): across the bottom of the visual viewport, its bottom edge one margin above
 * the viewport's, so it stands clear of the cells a finger drags over above it, and of the browser's own bars. */
export function fillBarStyle(rect: VisualRect): string {
    return `position: fixed; left: ${String(rect.left + visualMarginPx)}px; top: ${String(rect.top + rect.height - visualMarginPx)}px; `
        + `transform: translateY(-100%); width: ${String(Math.max(0, rect.width - (2 * visualMarginPx)))}px`;
}

/** The room the Context Menu has, opened `atPx` down a box `visibleHeightPx` tall: the side it opened on. */
export function contextMenuRoomPx(atPx: number, visibleHeightPx: number): number {
    const at = Math.min(Math.max(atPx, 0), Math.max(0, visibleHeightPx));
    return Math.max(visibleHeightPx - at, at);
}

/** What a menu's keys mean, as `MenuKeys` answers them: the Context Menu's table, or the column menu's. */
export type MenuKeyTable = (pressed: string, shift: boolean, controlAltOrMeta: boolean, commands: readonly MenuItem[],
    current: number) => MenuKey;

/** What the grid does for its menu. */
export interface MenuAnswers {
    /** The command at `index`, enabled, was chosen: by a press, Enter or Space. */
    readonly run: (index: number) => void;
    /** The menu closes as a Cancel (Tab). */
    readonly cancel: () => void;
    /** An input reached the menu and was answered (ADR-0220). */
    readonly answered: () => void;
    /** Tab, Shift+Tab or E on a command of a column menu with its filter below (ADR-0044): the keyboard goes
     * to that filter's first control, its last, or the field a search is typed into. */
    readonly toFilter?: (where: 'filterFirst' | 'filterLast' | 'filterSearch') => void;
}

/**
 * A menu's place and what its keys mean (ADR-0039), shared by every Chrome's menu: the built-in items and a Chrome
 * slot's. The place is held here, not read from DOM focus: it starts on the first enabled item, every key moves it
 * or reads it, and an item focused by another way moves it there.
 */
export class MenuState {
    readonly #shown: readonly MenuItem[];
    readonly #keys: MenuKeyTable;
    readonly #answering: MenuAnswers;
    #at: number;

    constructor(commands: readonly MenuItem[], table: MenuKeyTable, answers: MenuAnswers) {
        this.#shown = commands;
        this.#keys = table;
        this.#answering = answers;
        this.#at = firstEnabled(commands);
    }

    /** The item the menu stands on, or -1 where none is enabled. */
    get place(): number {
        return this.#at;
    }

    /** The place goes back to the first enabled item (ADR-0044). */
    toFirst(): void {
        this.#at = firstEnabled(this.#shown);
    }

    /** An item took DOM focus by another way than the keys: the place follows it. */
    focused(index: number): void {
        this.#at = index;
    }

    /** A key on an item, answered (ADR-0220) by the table against the place: a move moves the place, and a move
     * into the column's filter is sent. What else it means is the caller's to do. */
    key(pressed: string, shift: boolean, controlAltOrMeta: boolean): MenuKey {
        this.#answering.answered();
        const meaning = this.#keys(pressed, shift, controlAltOrMeta, this.#shown, this.#at);
        if (meaning.kind === 'move') this.#at = meaning.item;
        else if (meaning.kind === 'filterFirst' || meaning.kind === 'filterLast' || meaning.kind === 'filterSearch') this.#answering.toFilter?.(meaning.kind);
        return meaning;
    }
}

/** A menu as the grid holds it while it stands: the built-in items, or a Chrome slot's (ADR-0390). */
export interface MenuPlace {
    /** Puts the keyboard on the menu's place, at its opening. */
    focus(): void;
    /** Puts the menu's place back on its first enabled item, and the keyboard with it (ADR-0044). */
    focusFirst(): void;
    /** The menu is going. */
    dispose(): void;
    /** Whether a popup of the contents' own is open: Escape is then the popup's (ADR-0039). */
    readonly innerPopupOpen: boolean;
    /**
     * A key typed on the grid while the menu stands: the menu's while its contents still owe the opening focus,
     * as a Chrome slot's do until a Framework Adapter draws them (ADR-0410 section 5), answered against the place
     * as a key on an item is. Answers whether the key was the menu's.
     */
    keyOnGrid(key: string, shift: boolean, controlAltOrMeta: boolean): boolean;
    /** Whether the contents still owe the keyboard the opening asked for: a Chrome slot's not yet drawn. */
    readonly focusOwed: boolean;
}

/**
 * The items of a menu, in `container`: a button per command, a disabled one shown and never focusable. The
 * menu's place is held here, not read from DOM focus: it starts on the first enabled item, every key moves
 * it or reads it, and focus follows it, for the eye and for assistive technology (ADR-0039).
 */
export class MenuItems implements MenuPlace {
    readonly #items: readonly HTMLButtonElement[];
    readonly #commands: readonly GridCommand[];
    readonly #answers: MenuAnswers;
    readonly #state: MenuState;
    /** The built-in items open no popup of their own. */
    readonly innerPopupOpen = false;
    /** The built-in items take the keyboard as they are drawn, so a key on the grid is never theirs. */
    readonly keyOnGrid = (): boolean => false;

    /** `lettered` marks each command's letter the way Excel shows it (ADR-0044): the column menu's, whose sort
     * and clear-filter commands answer S, O and C; the Context Menu answers no letter and marks none. */
    constructor(container: HTMLElement, commands: readonly GridCommand[], labelOf: (id: string) => string, table: MenuKeyTable,
        answers: MenuAnswers, lettered = false) {
        const doc = container.ownerDocument;
        this.#commands = commands;
        this.#answers = answers;
        this.#state = new MenuState(commands, table, answers);
        this.#items = commands.map(command => {
            const item = doc.createElement('button');
            item.type = 'button';
            item.setAttribute('role', 'menuitem');
            if (command.enabled) item.setAttribute('data-ex-claims', 'click keydown');
            else item.disabled = true;
            const label = labelOf(command.id);
            const letter = lettered ? letterOf(command.id) : undefined;
            if (letter === undefined) {
                item.textContent = label;
            } else {
                // Underlined where the label has the letter, appended as "(S)" where it does not; the underline
                // is the markup's own, so a theme that restyles u restyles it.
                const [before, key, after] = splitAtLetter(label, letter);
                const mark = doc.createElement('u');
                mark.textContent = key;
                item.append(before, mark, after);
            }
            return item;
        });
        container.append(...this.#items);
        container.addEventListener('keydown', this.#onKey);
        container.addEventListener('click', this.#onClick);
        container.addEventListener('focusin', this.#onFocusIn);
    }

    /** Puts DOM focus on the menu's place, the first enabled item at the opening, without scrolling the menu:
     * one already scrolled is not pulled back to its top (ADR-0039). With nothing enabled, focus stays. */
    focus(): void {
        const place = this.#state.place;
        if (place >= 0) itemAt(this.#items, place).focus({ preventScroll: true });
    }

    /** Puts the menu's place back on its first enabled item, and DOM focus with it: Tab off either end of a
     * filter below the commands comes back here (ADR-0044). */
    focusFirst(): void {
        this.#state.toFirst();
        this.focus();
    }

    /** The items are drawn as the menu opens, and take the keyboard then. */
    get focusOwed(): boolean {
        return false;
    }

    /** Nothing to take away: the items go with the popover's element. */
    dispose(): void {
        // The listeners are on the container, which goes with the popover.
    }

    // Every key on an item is the menu's, and its default is prevented: an arrow, Home or End would otherwise
    // scroll the page under the menu, and Enter and Space run the item here rather than through the button's
    // own click.
    readonly #onKey = (event: KeyboardEvent): void => {
        const index = this.#indexOf(event.target);
        if (index < 0) return;
        event.preventDefault();
        const meaning = this.#state.key(event.key, event.shiftKey, event.ctrlKey || event.altKey || event.metaKey);
        switch (meaning.kind) {
            case 'move':
                itemAt(this.#items, meaning.item).focus();
                return;
            case 'run':
                this.#answers.run(meaning.item);
                return;
            case 'close':
                this.#answers.cancel();
                return;
            case 'filterFirst':
            case 'filterLast':
            case 'filterSearch':
            case 'none':
                return;
        }
    };

    // Focus an item took by another way than the menu's keys — a press on it that did not end in a click on
    // it, assistive technology — is where the user now is: the place follows it, so the next arrow moves from
    // there and Enter runs the item the focus shows, never one the user left (ADR-0039). A move's own focus
    // lands here too, on the place it has already set.
    readonly #onFocusIn = (event: FocusEvent): void => {
        const index = this.#indexOf(event.target);
        if (index >= 0) this.#state.focused(index);
    };

    readonly #onClick = (event: MouseEvent): void => {
        const index = this.#indexOf(event.target);
        if (index < 0 || !itemAt(this.#commands, index).enabled) return;
        this.#answers.answered();
        this.#answers.run(index);
    };

    #indexOf(target: EventTarget | null): number {
        return this.#items.findIndex(item => item === target);
    }
}
