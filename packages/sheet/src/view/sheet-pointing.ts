// Pointing from a Formula of this Sheet at the grids beside it (ADR-0058): the Pointing Scope the Sheet joined, and
// what it is told, which is whether the Sheet points now and which columns its Formula names.

import type { GridPointArrow, GridPointState } from '@ex-grid/core';
import type { LinkedTable } from '@ex-grid/sheet-engine';
import type { PointingScope, LinkedColumnColour, PointingSheet } from '../pointing-scope';
import type { SheetHost } from './sheet-host';

/** What the pointing across Sheets asks of the Sheet. */
export type SheetPointingHost = Pick<SheetHost,
    'destroyed' | 'element' | 'formula' | 'grid' | 'options' | 'source'>;

// A Sheet as its Pointing Scope reads it (ADR-0058): its declared tables, read as they stand when asked.
function pointingSheet(
    linkedTables: () => readonly LinkedTable[], edit: Pick<PointingSheet, 'writePointedText' | 'takeBackPointedText' | 'tellPointingRefused'>,
): PointingSheet {
    return {
        get linkedTables() { return linkedTables(); },
        rootId: undefined,
        writePointedText: edit.writePointedText,
        takeBackPointedText: edit.takeBackPointedText,
        tellPointingRefused: edit.tellPointingRefused,
    };
}

/** The Pointing Scope the Sheet joined, and what the Sheet tells it. */
export class SheetPointing {
    readonly #sheet: SheetPointingHost;
    // The Pointing Scope this Sheet joined (ADR-0058), where the grid last said its edit stands with respect to Point,
    // whether DOM focus is inside the Sheet as the browser last said, and whether the Scope last heard it points.
    #scope: PointingScope | undefined;
    #state: GridPointState = 'none';
    #holdsKeyboard = false;
    #scopeHeardPoints = false;
    // What the Scope asks of this Sheet: its declared tables, and its edit to write into. The TS grid keeps a press
    // on another grid in its place among this Sheet's keys by the browser's own event order, so no root is named.
    readonly #pointingSheet: PointingSheet = pointingSheet(() => this.#sheet.source.sheet.linkedTables, {
        writePointedText: async text => this.#sheet.grid !== undefined && this.#sheet.grid.writePointedText(text),
        takeBackPointedText: async () => this.#sheet.grid !== undefined && this.#sheet.grid.takeBackPointedText(),
        tellPointingRefused: async refusal => { this.#sheet.options.onPointingRefused?.(refusal); },
    });

    constructor(sheet: SheetPointingHost) {
        this.#sheet = sheet;
    }

    /** Hears whether the keyboard is inside the Sheet, from where it is now. */
    followKeyboard(): void {
        const element = this.#sheet.element;
        element.addEventListener('focusin', this.#onKeyboardIn);
        element.addEventListener('focusout', this.#onKeyboardOut);
        this.#holdsKeyboard = element.contains(element.ownerDocument.activeElement);
    }

    /** A destroyed Sheet points at nothing. */
    stop(): void {
        this.#scope?.leave(this.#pointingSheet);
        this.#scope = undefined;
        this.#sheet.element.removeEventListener('focusin', this.#onKeyboardIn);
        this.#sheet.element.removeEventListener('focusout', this.#onKeyboardOut);
    }

    /** Joins the Scope given, leaving one no longer given. */
    bindScope(): void {
        const scope = this.#sheet.options.pointingScope;
        if (scope === this.#scope) return;
        this.#scope?.leave(this.#pointingSheet);
        this.#scopeHeardPoints = false;
        this.#scope = scope;
        if (scope === undefined) return;
        scope.join(this.#pointingSheet);
        // The columns an edit already open reads are outlined in the new Scope's grids.
        scope.outlineLinkedColumns(this.#pointingSheet, this.#sheet.formula.linkedColumns);
        this.#tellScope();
    }

    /** Outlines the columns this Sheet's Formula reads in the grids of the Scope. */
    outline(columns: readonly LinkedColumnColour[]): void {
        this.#scope?.outlineLinkedColumns(this.#pointingSheet, columns);
    }

    // Tells the Scope whether this Sheet points, when that changed: it holds the keyboard and its edit is in Point.
    #tellScope(): void {
        const scope = this.#scope;
        if (scope === undefined) return;
        const points = this.#holdsKeyboard && this.#state !== 'none';
        if (points === this.#scopeHeardPoints) return;
        this.#scopeHeardPoints = points;
        scope.points(this.#pointingSheet, points);
    }

    /** The grid tells where its open edit stands with respect to Point. */
    readonly onPointStateChanged = (state: GridPointState): void => {
        this.#state = state;
        if (this.#sheet.destroyed) return;
        this.#tellScope();
        // Whether or not this Sheet holds the keyboard: the dashes go once Point over what a press wrote has ended.
        this.#scope?.pointStateChanged(this.#pointingSheet, state);
    };

    /** The arrows point inside the grid the press landed on (ADR-0058, "The keyboard"). */
    readonly onPointArrow = (arrow: GridPointArrow): void => {
        void this.#scope?.pointArrow(this.#pointingSheet, arrow);
    };

    // The keyboard coming into the Sheet, or leaving it: a move inside it, the grid's root to the editor as `=`
    // opens it, leaves it inside.
    readonly #onKeyboardIn = (): void => {
        this.#holdsKeyboard = true;
        this.#tellScope();
    };

    readonly #onKeyboardOut = (event: FocusEvent): void => {
        const to = event.relatedTarget;
        this.#holdsKeyboard = to instanceof Node && this.#sheet.element.contains(to);
        this.#tellScope();
    };
}
