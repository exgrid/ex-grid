// The header band (ADR-0032, ADR-0033): the column headers, the tiers of Header Groups over them, the corner where the two
// Headings meet (ADR-0050), the Heading Mark along them (ADR-0008), and what stands in a header: its ▾ or its Header
// Button, a Filter's mark, a Header Group's toggle and the grip a width is dragged by. It is painted from what the grid
// hands it, and again only where one of those changed. It decides nothing: a press on the band is the grid's to answer,
// and the band says only what was pressed (ADR-0240).

import { gridLabelIds } from '../chrome/command-ids';
import { filledWords } from '../chrome/filled-words';
import { sameColumnRange, type ColumnBand, type ColumnRange } from '../columns/column-geometry';
import type { HeaderGroup, HeaderGroupLayout, ResolvedHeaderGroup } from '../columns/header-groups';
import { groupHeaderId } from '../finding/header-find';
import { defined, itemAt } from '../must';
import type { MatchMark } from '../paint/cell-classes';
import { columnMarkStyles } from '../paint/heading-mark-styles';
import { sortsEqual, type SortSpec } from '../query/sort';
import { sameItems } from '../same-items';
import type { GridExtent } from '../selection/cell';
import { markedColumns, runsHold, wholeColumnRuns } from '../selection/heading-marks';
import type { Selection } from '../selection/selection';
import { isA } from './any-window';
import { trailingEdge, layLine, type ColumnStyles } from './column-styles';
import type { GridColumn, HeadingGap, ResolvedColumn } from './grid-column';
import type { GridHeaderButton, GridHeaderPlace } from './header-button';
import { writeAttribute, writeStyle } from './own-styles';
import { bandHeightPxOf, hasColumnMenu, type TakenOptions } from './taken-options';

/** What the band asks of the grid while it paints. */
export interface HeaderBandHooks {
    /** The words the Consumer or the grid has for a label. */
    readonly labelOf: (id: string) => string;
    /** The Header Button the Consumer declares at a place now (ADR-0911). */
    readonly buttonAt: (place: GridHeaderPlace) => GridHeaderButton | undefined;
    /** The checkbox of every row, which stands in the mark column's header (ADR-0043). */
    readonly markBox: HTMLElement;
}

/** The headers a Find matches (ADR-0333): each leaf's mark, by its column, and each Header Group's, by its id. */
export interface HeaderMatches {
    readonly leaves: readonly MatchMark[];
    readonly groups: ReadonlyMap<string, MatchMark>;
}

/** What the band is painted from. */
export interface HeaderBandPaint<Row> {
    readonly options: TakenOptions<Row>;
    readonly styles: ColumnStyles;
    /** The scrollable columns on screen, `undefined` while none is. */
    readonly scrollable: ColumnRange | undefined;
    /** The Sort in force, said by each header (ADR-0033). */
    readonly sorts: readonly SortSpec[];
    /** The columns the Filter holds a condition for, marked under either display (ADR-0500, ADR-0501). */
    readonly filtered: readonly string[];
    /** The corner's style, `undefined` while no Row Headings stand beside the header. */
    readonly cornerStyle: string | undefined;
    readonly selection: Selection;
    readonly extent: GridExtent;
    /** The Match Marks of an open Find, by identity; `undefined` while it marks no header. */
    readonly matches: HeaderMatches | undefined;
}

/** What stands in the band and takes a press of its own: a column's ▾, its grip, by the column's index, a Header Button, or
 * a Header Group's toggle. */
export type HeaderPart =
    | { readonly kind: 'menu'; readonly column: string }
    | { readonly kind: 'grip'; readonly index: number }
    | { readonly kind: 'button'; readonly place: GridHeaderPlace }
    | { readonly kind: 'toggle'; readonly group: string };

/** A header cell as painted, with what its classes are composed from. */
interface HeaderCell {
    readonly element: HTMLElement;
    readonly column: number;
    readonly align: GridColumn<unknown>['align'];
    readonly pinned: boolean;
    readonly gap: HeadingGap | undefined;
}

/** The tiers of Header Groups as painted: what they were painted from, the row the leaves stand in, and each group's element. */
interface PaintedTiers<Row> {
    readonly styles: ColumnStyles;
    readonly columns: readonly ResolvedColumn<Row>[];
    readonly layout: HeaderGroupLayout;
    readonly tierPx: number;
    readonly headerButton: TakenOptions<Row>['headerButton'];
    readonly labels: TakenOptions<Row>['commandLabel'];
    readonly leaves: HTMLElement;
    readonly groups: readonly { readonly element: HTMLElement; readonly id: string }[];
}

/** The Heading Mark's runs, made once per Selection and extent (ADR-0008, 2026-10-13). */
interface HeadingMarkRuns {
    readonly selection: Selection;
    readonly extent: GridExtent;
    readonly columns: readonly ColumnRange[];
    readonly whole: readonly ColumnRange[];
}

/** The Heading Mark as painted over the header: the runs and the geometry it was painted from, its
 * rectangles' styles and their elements, so a pass that changes none of them touches nothing (PF-3). */
interface PaintedHeadingMarks {
    readonly runs: HeadingMarkRuns;
    /** The Match Marks it was painted with (ADR-0333), by identity. */
    readonly matches: HeaderMatches | undefined;
    readonly styles: ColumnStyles;
    readonly topPx: number;
    readonly heightPx: number;
    readonly pinnedStyles: readonly string[];
    readonly scrollableStyles: readonly string[];
    readonly elements: { readonly pinned: HTMLElement | undefined; readonly scrollable: readonly HTMLElement[] };
}

/** How the Heading Mark marks a column's header (ADR-0008): not, as holding part of the Selection, or as
 * covered whole by it (D1). */
type HeadingMark = 'none' | 'marked' | 'whole';

const headingMarkClasses: Readonly<Record<HeadingMark, string>> = {
    none: '', marked: ' ex-heading-marked', whole: ' ex-heading-marked ex-heading-whole',
};

/** A header's Match Mark (ADR-0333 §1), after its other classes. */
const matchMarkClasses: Readonly<Record<MatchMark, string>> = {
    none: '', match: ' ex-match-mark', current: ' ex-match-mark ex-match-mark-current',
};

/** A heading's mark of what is left out beside it (ADR-0731), a column's or a row's. */
export const headingGapClasses: Readonly<Record<HeadingGap, string>> = {
    before: ' ex-heading-gap-before', after: ' ex-heading-gap-after', both: ' ex-heading-gap-before ex-heading-gap-after',
};

/** A header cell's classes: pinned or not, its alignment, its Heading Mark and what is left out beside it. */
function headerClass(align: GridColumn<unknown>['align'], pinned: boolean, mark: HeadingMark, gap: HeadingGap | undefined): string {
    const base = pinned ? 'ex-header-cell ex-pinned' : 'ex-header-cell';
    return (align === undefined || align === 'auto' ? base : `${base} ex-align-${align}`) + headingMarkClasses[mark]
        + (gap === undefined ? '' : headingGapClasses[gap]);
}

/** A column's `aria-sort` under the Sort in force (ADR-0033). */
function ariaSortOf(name: string, sorts: readonly SortSpec[]): string {
    const sort = sorts.find(s => s.column === name);
    if (sort === undefined) return 'none';
    return sort.direction === 'ascending' ? 'ascending' : 'descending';
}

/** Whether a band painted from `was` shows what `now` asks for, the marks along it apart. */
function sameHeaders<Row>(was: HeaderBandPaint<Row>, now: HeaderBandPaint<Row>): boolean {
    const a = was.options;
    const b = now.options;
    return was.styles === now.styles && a.columns === b.columns && sameColumnRange(was.scrollable, now.scrollable)
        && sortsEqual(was.sorts, now.sorts) && a.headerLayout === b.headerLayout && a.metrics.headerHeightPx === b.metrics.headerHeightPx
        && gripped(a) === gripped(b) && a.hideColumnMenu === b.hideColumnMenu && was.cornerStyle === now.cornerStyle
        && a.headerDisplay === b.headerDisplay && sameItems(was.filtered, now.filtered) && a.commandLabel === b.commandLabel
        && a.headerButton === b.headerButton;
}

/** Whether a column has a grip at its header's right edge: while a resize is heard (ADR-0016). */
function gripped<Row>(options: TakenOptions<Row>): boolean {
    return options.onColumnWidthChanged !== undefined;
}

/** The header band's elements, and what they were painted from. */
export class HeaderBand<Row> {
    /** The band, which the grid hears the presses of. */
    readonly element: HTMLElement;
    readonly #doc: Document;
    readonly #hooks: HeaderBandHooks;
    // Where the two Headings meet (ADR-0050, item 1): one element for the grid's life, in the band while the Row Headings
    // stand, so a band rebuilt by a scroll takes the corner it had back with the Heading Mark's class on it. Paint only;
    // the header's own press reads the offsets to know it was pressed.
    readonly #corner: HTMLElement;
    // What the band was last painted from; none while it is hidden, so it is built again when it comes back.
    #painted: HeaderBandPaint<Row> | undefined;
    #tiers: PaintedTiers<Row> | undefined;
    #cells: readonly HeaderCell[] = [];
    // What takes a press of its own, by its element (ADR-0010, ADR-0016, ADR-0400, ADR-0911), so a press tells this
    // grid's from anything else in the band: the columns', made with their header cells, and the Header Groups', made
    // with the tiers.
    #leafParts = new Map<Element, HeaderPart>();
    #groupParts = new Map<Element, HeaderPart>();
    #runs: HeadingMarkRuns | undefined;
    #marks: PaintedHeadingMarks | undefined;

    /** A band of that `id`, which the grid element owns by it (ADR-0610). */
    constructor(doc: Document, id: string, hooks: HeaderBandHooks) {
        this.#doc = doc;
        this.#hooks = hooks;
        // Its role and place in the tree come with its paint: a row, or a group of tiers (ADR-0032, ADR-0033).
        this.element = doc.createElement('div');
        this.element.className = 'ex-header';
        this.element.id = id;
        this.element.setAttribute('data-ex-claims', 'mousedown click');
        this.#corner = doc.createElement('div');
        this.#corner.className = 'ex-headings-corner';
        this.#corner.setAttribute('aria-hidden', 'true');
    }

    /** What was pressed at `target`; `undefined` for anything in the band with no press of its own, and anything outside it. */
    partAt(target: EventTarget | null): HeaderPart | undefined {
        if (!isA(target, 'Element')) return undefined;
        const part = this.#leafParts.get(target);
        return part === undefined ? this.#groupParts.get(target) : part;
    }

    /** Takes the band out of the flow: a hidden header is no band at all (ADR-0050, item 1). */
    hide(): void {
        this.element.remove();
        this.#painted = undefined;
    }

    /** Paints the band, or only the marks along it where nothing else changed. */
    paint(paint: HeaderBandPaint<Row>): void {
        const painted = this.#painted;
        this.#painted = paint;
        if (painted !== undefined && sameHeaders(painted, paint)) {
            this.#paintMarks(paint, false);
            return;
        }
        const { options, styles, scrollable, cornerStyle } = paint;
        const layout = options.headerLayout;
        const tierPx = options.metrics.headerHeightPx;
        if (cornerStyle !== undefined) writeStyle(this.#corner, cornerStyle);
        const tiered = layout.tierCount > 0;
        // Untiered, the header is the one row it always was. Tiered, it holds a row per tier of Header Groups,
        // top first, and the leaf row below them; each is display: contents, so the band lays out, paints and
        // stacks as one element of cells and rectangles would, and only the tree says rows (ADR-0032/0033).
        writeAttribute(this.element, 'role', tiered ? 'rowgroup' : 'row');
        // The stylesheet lays a compact header out from this mark, and a standard one wears none (ADR-0500).
        writeAttribute(this.element, 'data-ex-header-display', options.headerDisplay === 'compact' ? 'compact' : undefined);
        writeAttribute(this.element, 'aria-rowindex', tiered ? undefined : '1');
        writeStyle(this.element, tiered ? `height: ${bandHeightPxOf(layout, options.metrics)}px; line-height: ${tierPx}px` : undefined);

        this.#leafParts = new Map();
        const cells: HeaderCell[] = [];
        const leaves: HTMLElement[] = [];
        const leaf = (c: number, pinned: boolean): HTMLElement => {
            const cell = this.#leaf(c, pinned, paint);
            cells.push(cell);
            return cell.element;
        };
        layLine(this.#doc, styles, scrollable, leaf, element => { leaves.push(element); });

        if (tiered) {
            this.#tierLeaves(paint).replaceChildren(...leaves);
        } else {
            this.#tiers = undefined;
            this.#groupParts = new Map();
            this.element.replaceChildren(...this.#cornerOf(paint), ...leaves);
        }
        this.#cells = cells;
        this.#paintMarks(paint, true);
    }

    // The corner, held at the left edge as the Row Headings are, and a click there selects all.
    #cornerOf({ cornerStyle }: HeaderBandPaint<Row>): readonly HTMLElement[] {
        return cornerStyle === undefined ? [] : [this.#corner];
    }

    // One column's header: its label, what stands at its right, and its grip.
    #leaf(c: number, pinned: boolean, { options, styles, sorts, filtered }: HeaderBandPaint<Row>): HeaderCell {
        const resolved = itemAt(options.columns, c);
        const { column, header: label, mark } = resolved;
        const align = column.headerAlign ?? column.align;
        const cell = this.#doc.createElement('div');
        cell.className = headerClass(align, pinned, 'none', column.headingGap);
        const style = pinned ? styles.pinnedCell(c) : styles.cell(c);
        if (options.headerLayout.tierCount > 0) {
            // While tiers stand, a leaf is anchored to the band's bottom edge, as tall as the tiers no
            // rectangle covers above it (ADR-0032).
            const heightPx = options.headerLayout.leafTierSpanOf(c) * options.metrics.headerHeightPx;
            writeStyle(cell, `${style}; align-self: flex-end; height: ${heightPx}px; line-height: ${heightPx}px`);
        } else {
            writeStyle(cell, style);
        }
        cell.setAttribute('role', 'columnheader');
        cell.setAttribute('aria-colindex', String(c + 1));
        // Sorted or not, a column that can be sorted says so (ADR-0033).
        if (column.queryable !== false) cell.setAttribute('aria-sort', ariaSortOf(column.name, sorts));
        // A filtered column's header says so, and the stylesheet paints the funnel from it: on the ▾ under
        // either display, and on the box that stands in its place where there is no ▾ (ADR-0500, ADR-0501,
        // ADR-0502).
        const marksFilter = filtered.includes(column.name);
        if (marksFilter) cell.setAttribute('data-ex-filtered', '');
        cell.append(this.#label(label, mark));
        // The header's checkbox is one element for the grid's life, moved into the cell built anew (ADR-0043).
        if (mark) cell.append(this.#hooks.markBox);
        const place: GridHeaderPlace = { column: column.name };
        const declared = this.#hooks.buttonAt(place);
        if (declared !== undefined) {
            const button = this.#headerButton(declared);
            cell.append(button);
            // The header's name stays its label, whatever the Consumer calls its button (ADR-0911).
            cell.setAttribute('aria-label', label);
            this.#leafParts.set(button, { kind: 'button', place });
        } else if (hasColumnMenu(options, resolved)) {
            const button = this.#menuButton(marksFilter);
            cell.append(button);
            this.#leafParts.set(button, { kind: 'menu', column: column.name });
        } else if (marksFilter || (options.headerDisplay === 'compact' && column.queryable !== false)) {
            cell.append(this.#stateBox(marksFilter));
        }
        if (gripped(options)) {
            const grip = this.#doc.createElement('div');
            grip.className = 'ex-resize-grip';
            // A press and a double click on it are the grip's own, as the C# core marks them (ADR-0240).
            grip.setAttribute('data-ex-claims', 'mousedown dblclick');
            cell.append(grip);
            this.#leafParts.set(grip, { kind: 'grip', index: c });
        }
        return { element: cell, column: c, align, pinned, gap: column.headingGap };
    }

    // A header's label, in a box of its own (ADR-1030): the browser paints an ellipsis whole beside the first letter
    // however little room there is, so a label cut in the cell itself was painted over the box at the cell's right, and
    // the cell cannot clip the one without the other. The Mark Column's checkbox stands on its label's own line.
    #label(label: string, mark: boolean): Node {
        if (mark) return this.#doc.createTextNode(label);
        const box = this.#doc.createElement('div');
        box.className = 'ex-header-label';
        box.textContent = label;
        return box;
    }

    // A column's ▾, at every header's right unless the Consumer hides the column menu (ADR-0044), or this column's
    // (ADR-1030). Pressed, never reached by Tab (ADR-0080): a Tab into the grid would otherwise go through every
    // column's ▾ before the first cell. Alt+↓ opens it by key.
    #menuButton(marksFilter: boolean): HTMLElement {
        const button = this.#doc.createElement('button');
        button.type = 'button';
        button.className = 'ex-menu-button';
        button.tabIndex = -1;
        // The sort is the header's own aria-sort; a filter has no attribute of ARIA's, so the button that
        // shows its mark says it, under either display (ADR-0500, ADR-0501).
        button.setAttribute('aria-label', this.#hooks.labelOf(marksFilter ? gridLabelIds.columnMenuFiltered : gridLabelIds.columnMenu));
        button.setAttribute('data-ex-claims', 'click');
        return button;
    }

    // With no ▾, the Header Box still shows what the column holds (ADR-0500): a mark and nothing to
    // press, named only while it says something the header's aria-sort does not. A header that has no
    // such box, a standard one or a compact one whose column cannot be sorted, takes it while its
    // column is filtered and only then, so that no filtered column's header is silent (ADR-0502).
    #stateBox(marksFilter: boolean): HTMLElement {
        const state = this.#doc.createElement('span');
        state.className = 'ex-header-state';
        if (marksFilter) {
            state.setAttribute('role', 'img');
            state.setAttribute('aria-label', this.#hooks.labelOf(gridLabelIds.columnFiltered));
        } else {
            state.setAttribute('aria-hidden', 'true');
        }
        return state;
    }

    // A Header Button (ADR-0911): the Cell Button's look (ADR-0734), at a header's right, pressed and never reached by Tab.
    #headerButton({ label, filtered, sorted, expanded }: GridHeaderButton): HTMLElement {
        const button = this.#doc.createElement('button');
        button.type = 'button';
        button.className = 'ex-cell-button ex-header-button';
        button.tabIndex = -1;
        button.setAttribute('aria-label', label);
        button.setAttribute('aria-expanded', String(expanded === true));
        if (filtered === true) button.setAttribute('data-ex-filtered', '');
        if (sorted !== undefined) button.setAttribute('data-ex-sorted', sorted);
        button.setAttribute('data-ex-claims', 'click');
        return button;
    }

    // The row the leaves stand in below the tiers of Header Groups. The tiers are built only where they are new: a
    // horizontal scroll paints the leaves alone, and detaching the tier rows every step would move the band's whole
    // structure (PF-3). The corner comes and goes with the lead width, which is a new ColumnStyles, so the tiers are new
    // with it.
    #tierLeaves(paint: HeaderBandPaint<Row>): HTMLElement {
        const { styles, options: { columns, headerLayout: layout, metrics, headerButton, commandLabel: labels } } = paint;
        const tierPx = metrics.headerHeightPx;
        const tiers = this.#tiers;
        if (tiers !== undefined && tiers.styles === styles && tiers.columns === columns && tiers.layout === layout && tiers.tierPx === tierPx
            && tiers.headerButton === headerButton) {
            if (tiers.labels !== labels) {
                // The toggles' names are worded through commandLabel, which can change while the tiers stand: they are
                // worded again in place, and the tiers stay (ADR-0400 section 8).
                for (const [toggle, part] of this.#groupParts) {
                    if (part.kind !== 'toggle') continue;
                    const shown = defined(layout.groups.find(({ group }) => group.id === part.group), `the Header Group '${part.group}' a toggle names`);
                    toggle.setAttribute('aria-label', this.#toggleLabel(shown.group));
                }
                this.#tiers = { ...tiers, labels };
            }
            return tiers.leaves;
        }
        const groups: { readonly element: HTMLElement; readonly id: string }[] = [];
        this.#groupParts = new Map();
        const rows = Array.from({ length: layout.tierCount }, (_, headerRow) => this.#tierRow(headerRow, groups, paint));
        const leaves = this.#doc.createElement('div');
        leaves.setAttribute('role', 'row');
        leaves.setAttribute('aria-rowindex', String(layout.tierCount + 1));
        writeStyle(leaves, 'display: contents');
        this.#tiers = { styles, columns, layout, tierPx, headerButton, labels, leaves, groups };
        this.element.replaceChildren(...this.#cornerOf(paint), ...rows, leaves);
        return leaves;
    }

    // One tier's row of Header Groups, the top tier first (ADR-0032). A rectangle stands from the geometry,
    // absolutely, so it is correct whether or not its leaves are in the DOM; one inside the pinned block
    // rides a zero-size sticky anchor held at the band's left edge, as the pinned header cells are.
    #tierRow(headerRow: number, painted: { readonly element: HTMLElement; readonly id: string }[], paint: HeaderBandPaint<Row>): HTMLElement {
        const layout = paint.options.headerLayout;
        const tier = layout.tierCount - headerRow;
        const row = this.#doc.createElement('div');
        row.setAttribute('role', 'row');
        row.setAttribute('aria-rowindex', String(headerRow + 1));
        writeStyle(row, 'display: contents');
        const { geometry } = paint.styles;
        // Until the column geometry stands for these columns, as under a stretched axis not yet reported,
        // the band paints no rectangles, as the rows paint nothing (ADR-0028).
        if (geometry.count !== paint.options.columns.length) return row;
        const held = (group: ResolvedHeaderGroup): boolean => geometry.isHeld(group.firstColumn);
        const groupElement = (group: ResolvedHeaderGroup): HTMLElement => {
            const element = this.#group(group, paint);
            painted.push({ element, id: groupHeaderId(group) });
            return element;
        };
        const inTier = layout.groups.filter(group => group.topTier === tier);
        const pinned = inTier.filter(held);
        if (pinned.length > 0) {
            const anchor = this.#doc.createElement('div');
            anchor.className = 'ex-header-groups-pinned';
            anchor.append(...pinned.map(groupElement));
            row.append(anchor);
        }
        row.append(...inTier.filter(group => !held(group)).map(groupElement));
        return row;
    }

    // A Header Group's toggle's name, "Expand {label}" or "Collapse {label}" as the word tables say it (ADR-0400 section 8).
    #toggleLabel(group: HeaderGroup): string {
        const id = group.expanded === true ? gridLabelIds.headerGroupCollapse : gridLabelIds.headerGroupExpand;
        return filledWords(this.#hooks.labelOf(id), { label: group.label });
    }

    #group(group: ResolvedHeaderGroup, { options, styles: { geometry } }: HeaderBandPaint<Row>): HTMLElement {
        const tierPx = options.metrics.headerHeightPx;
        const last = group.firstColumn + group.memberCount - 1;
        const contentLeftPx = geometry.offsetPxOf(group.firstColumn);
        const leftPx = contentLeftPx + geometry.heldOriginPx(geometry.bandOf(group.firstColumn));
        const widthPx = geometry.offsetPxOf(last) + geometry.widthPxOf(last) - contentLeftPx;
        const topPx = (options.headerLayout.tierCount - group.topTier) * tierPx;
        const heightPx = group.tierSpan * tierPx;
        const element = this.#doc.createElement('div');
        element.className = 'ex-header-group';
        writeStyle(element, `left: ${leftPx}px; top: ${topPx}px; width: ${widthPx}px; height: ${heightPx}px; line-height: ${heightPx}px`
            + (geometry.pinnedTrailingCount > 0 && group.firstColumn === geometry.firstTrailing ? `; ${trailingEdge}` : ''));
        element.setAttribute('role', 'columnheader');
        element.setAttribute('aria-colindex', String(group.firstColumn + 1));
        element.setAttribute('aria-colspan', String(group.memberCount));
        // A cell spans one row unless it says otherwise (ADR-0033).
        if (group.tierSpan > 1) element.setAttribute('aria-rowspan', String(group.tierSpan));
        element.textContent = group.label;
        const { id, expanded, hiddenMark } = group.group;
        if (id !== undefined && expanded !== undefined) {
            // The toggle (ADR-0400 sections 3, 7 and 8): a button of the grid's own at the rectangle's left, pressed and
            // never reached by Tab, named from the word tables; its look is the stylesheet's, by aria-expanded.
            const toggle = this.#doc.createElement('button');
            toggle.type = 'button';
            toggle.className = 'ex-header-group-toggle';
            toggle.tabIndex = -1;
            toggle.setAttribute('aria-expanded', String(expanded));
            toggle.setAttribute('aria-label', this.#toggleLabel(group.group));
            toggle.setAttribute('data-ex-claims', 'mousedown click');
            element.prepend(toggle);
            this.#groupParts.set(toggle, { kind: 'toggle', group: id });
            // The group's own name is its label: named from its contents it would take the toggle's words in too,
            // "Collapse Leg 1 Leg 1" (ADR-0400 section 8).
            element.setAttribute('aria-label', group.label);
        }
        const place = id === undefined ? undefined : { group: id };
        const declared = place === undefined ? undefined : this.#hooks.buttonAt(place);
        if (place !== undefined && declared !== undefined) {
            const button = this.#headerButton(declared);
            element.append(button);
            this.#groupParts.set(button, { kind: 'button', place });
            element.setAttribute('aria-label', group.label);
        }
        if (hiddenMark !== undefined) {
            // The Hidden Mark (ADR-0400 section 6): its state's look, and its reason as the group's description.
            const mark = this.#doc.createElement('span');
            mark.className = `ex-hidden-mark ex-hidden-mark-${hiddenMark.state}`;
            mark.title = hiddenMark.reason;
            mark.setAttribute('aria-hidden', 'true');
            element.append(mark);
            element.setAttribute('aria-description', hiddenMark.reason);
        }
        return element;
    }

    // The Heading Mark over the header (ADR-0008, 2026-10-13): every column holding part of the Selection
    // is marked, and one covered whole is marked so (D1), on the header cell's class; and a rectangle per
    // run of marked columns, over the band's last tier, on whose bottom edge the stylesheet draws the line.
    // Its Pinned Columns' part rides a layer first in the band, emitted only while it holds a mark; the rest
    // follows the header cells and passes beneath the pinned ones, as the columns do (ADR-0004). It is
    // painted over the header, so no row learns the Selection (ADR-0003).
    #paintMarks({ options, styles, cornerStyle, selection, extent, matches }: HeaderBandPaint<Row>, rebuilt: boolean): void {
        let runs = this.#runs;
        if (runs === undefined || runs.selection !== selection
            || runs.extent.rowCount !== extent.rowCount || runs.extent.columnCount !== extent.columnCount) {
            runs = { selection, extent, columns: markedColumns(selection), whole: wholeColumnRuns(selection, extent) };
            this.#runs = runs;
        }
        // The corner is marked while every cell is selected, as Excel marks it (ADR-0008, 2026-10-13).
        if (cornerStyle !== undefined) {
            const [run] = runs.whole;
            const everyCell = runs.whole.length === 1 && run?.start === 0 && run.count === extent.columnCount;
            const className = everyCell ? 'ex-headings-corner ex-headings-corner-marked' : 'ex-headings-corner';
            if (this.#corner.className !== className) this.#corner.className = className;
        }
        const heightPx = options.metrics.headerHeightPx;
        const topPx = bandHeightPxOf(options.headerLayout, options.metrics) - heightPx;
        const painted = this.#marks;
        if (!rebuilt && painted !== undefined && painted.runs === runs && painted.matches === matches && painted.styles === styles
            && painted.topPx === topPx && painted.heightPx === heightPx) {
            return;
        }

        // The Match Mark rides the same class, and the current header says so to assistive technology as its
        // mark says it to the eye (ADR-0333 §1).
        for (const { element, column, align, pinned, gap } of this.#cells) {
            const mark = runsHold(runs.whole, column) ? 'whole' : runsHold(runs.columns, column) ? 'marked' : 'none';
            const match = matches === undefined ? 'none' : itemAt(matches.leaves, column);
            const className = headerClass(align, pinned, mark, gap) + matchMarkClasses[match];
            if (element.className !== className) element.className = className;
            writeAttribute(element, 'aria-current', match === 'current' ? 'true' : undefined);
        }
        for (const { element, id } of this.#tiers?.groups ?? []) { // oxlint-disable-line ex-grid/no-stand-in-default -- an untiered header has no group to mark
            const match = matches?.groups.get(id) ?? 'none'; // oxlint-disable-line ex-grid/no-stand-in-default -- a group the marks were not judged for wears none
            const className = `ex-header-group${matchMarkClasses[match]}`;
            if (element.className !== className) element.className = className;
            writeAttribute(element, 'aria-current', match === 'current' ? 'true' : undefined);
        }

        const { geometry } = styles;
        const stylesIn = (band: ColumnBand): readonly string[] => columnMarkStyles(runs.columns, geometry, band, topPx, heightPx);
        const pinnedStyles = geometry.pinnedTrailingCount === 0 ? stylesIn('leading') : [...stylesIn('leading'), ...stylesIn('trailing')];
        const scrollableStyles = stylesIn('scrollable');
        let elements: PaintedHeadingMarks['elements'];
        if (painted !== undefined && sameItems(painted.pinnedStyles, pinnedStyles) && sameItems(painted.scrollableStyles, scrollableStyles)) {
            // The same rectangles: a header rebuilt by a scroll or a Sort takes the marks it had back,
            // rather than making them again (PF-3).
            if (!rebuilt) {
                this.#marks = { ...painted, runs, matches, styles, topPx, heightPx };
                return;
            }
            elements = painted.elements;
        } else {
            if (painted !== undefined) {
                painted.elements.pinned?.remove();
                for (const element of painted.elements.scrollable) element.remove();
            }
            elements = this.#markElements(pinnedStyles, scrollableStyles);
        }
        if (elements.pinned !== undefined) this.element.prepend(elements.pinned);
        this.element.append(...elements.scrollable);
        this.#marks = { runs, matches, styles, topPx, heightPx, pinnedStyles, scrollableStyles, elements };
    }

    #markElements(pinnedStyles: readonly string[], scrollableStyles: readonly string[]): PaintedHeadingMarks['elements'] {
        const mark = (style: string): HTMLElement => {
            const element = this.#doc.createElement('div');
            element.className = 'ex-heading-mark ex-heading-mark-column';
            writeStyle(element, style);
            return element;
        };
        let pinned: HTMLElement | undefined;
        if (pinnedStyles.length > 0) {
            pinned = this.#doc.createElement('div');
            pinned.className = 'ex-heading-marks-pinned';
            pinned.setAttribute('aria-hidden', 'true');
            pinned.append(...pinnedStyles.map(mark));
        }
        const scrollable = scrollableStyles.map(style => {
            const element = mark(style);
            element.setAttribute('aria-hidden', 'true');
            return element;
        });
        return { pinned, scrollable };
    }
}
