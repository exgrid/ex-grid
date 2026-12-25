// The boxes rows stand in: the scrolling rows' own, and a band of Pinned Rows or of a group row held under the header.

/** One band of Pinned Rows (ADR-0600): a sticky element in the scroll content, outside the rows' translated layer
 * (a sticky element inside a transformed one is held as if it were not moved, measured 2026-12-14), holding the rows
 * it pins and the selection layers over them, as the Viewport holds the scrolling rows and theirs. */
export interface RowBand {
    /** The edge it stands at; `held` for a group row's, under the top one (ADR-0711). */
    readonly edge: 'top' | 'bottom' | 'held';
    readonly element: HTMLElement;
    /** The rows the band holds, apart from its layers and editor: the box the grid owns them by (ADR-0610). */
    readonly rows: HTMLElement;
    readonly shadeLayer: HTMLElement;
    readonly pinnedLayer: HTMLElement;
    readonly selectionLayer: HTMLElement;
    readonly rowMarkLayer: HTMLElement;
    readonly editorPinned: HTMLElement;
    /** The layers' rectangles as last painted, so an unchanged pass writes nothing. */
    painted: string | undefined;
    shadeHolds: boolean;
    paintedRowMarks: readonly string[];
}

// The box a set of rows stands in (ADR-0610): a `rowgroup` holding the rows and nothing else, which the grid element
// owns by reference. Laid out as a plain block, so the rows flow, paint and stack as they did as the container's own
// children.
export function rowsBoxOf(doc: Document, id: string): HTMLElement {
    const box = doc.createElement('div');
    box.className = 'ex-rows';
    box.id = id;
    box.setAttribute('role', 'rowgroup');
    return box;
}

export function rowBandOf(doc: Document, edge: RowBand['edge'], id: string): RowBand {
    const made = (className: string): HTMLElement => {
        const element = doc.createElement('div');
        element.className = className;
        element.setAttribute('aria-hidden', 'true');
        return element;
    };
    const element = doc.createElement('div');
    element.className = `ex-pinned-rows ex-pinned-rows-${edge}`;
    const editorPinned = doc.createElement('div');
    editorPinned.className = 'ex-editor-pinned';
    return {
        edge, element, rows: rowsBoxOf(doc, id), shadeLayer: made('ex-shade-pinned'), pinnedLayer: made('ex-selection-pinned'), selectionLayer: made('ex-selection'),
        rowMarkLayer: made('ex-heading-marks-rows'), editorPinned, painted: undefined, shadeHolds: false, paintedRowMarks: [],
    };
}
