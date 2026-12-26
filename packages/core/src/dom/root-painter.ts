// Paints a pass (ADR-0027, ADR-0028, ADR-0033). The root carries the Geometry Tokens the stylesheet draws by, from the metrics the arithmetic reads, and the names
// assistive technology reads; then the header, the rows and every other part are painted, in one order.

import { gridLabelIds } from '../chrome/command-ids';
import { measuredTextStyle } from '../columns/measured-font';
import { emptyLabelIds } from '../chrome/empty-words';
import { ShownSlot, type GridLoadingIndicatorSlotContext } from './grid-chrome';
import { EmptyMessage } from './empty-message';
import type { ViewportSize } from './grid-options';
import type { GridHost } from './grid-host';
import type { ChosenAction } from './row-buttons';

/** What a pass's painting asks of the grid. */
export type RootPainterHost<Row> = Pick<GridHost<Row>,
    'aims' | 'attributes' | 'bandHeightPx' | 'barEditing' | 'barPx' | 'buttons' | 'columnDrag' | 'columnWidths'
    | 'copies' | 'editor' | 'entries' | 'extent' | 'filterBands' | 'find' | 'grouping' | 'header' | 'headerRowCount'
    | 'headings' | 'help' | 'inHand' | 'inputOrder' | 'invalidate' | 'kept' | 'keyboard' | 'keyField' | 'labelOf'
    | 'layoutTold' | 'live' | 'message' | 'options' | 'pager' | 'painted' | 'places' | 'pointed' | 'popovers'
    | 'reveals' | 'root' | 'rowHeadings' | 'rowResize' | 'scroll' | 'scroller' | 'source' | 'spacer' | 'stamp' | 'state'
    | 'statusLine' | 'table' | 'textFit' | 'totalRows' | 'underBar' | 'viewportPainter' | 'works'>;

/** The stretch half of the root's style (ADR-0028, "Which element takes the box"). */
function stretchRootStyle(width: ViewportSize, height: ViewportSize): string {
    if (height !== 'stretch') return width === 'stretch' ? '; min-width: 0' : '';
    return width === 'stretch'
        ? '; display: flex; flex-direction: column; height: 100%; flex: 1 1 auto; min-height: 0; min-width: 0'
        : '; display: flex; flex-direction: column; height: 100%; flex: 1 1 auto; min-height: 0';
}

/** Paints a pass: the root's class, tokens and names, then the header, the rows, and each part of the grid in its turn. */
export class RootPainter<Row> {
    readonly #grid: RootPainterHost<Row>;
    // The Chrome's loadingIndicator slot, at the root's foot while the Chrome has one (ADR-0390).
    readonly #loadingSlot: ShownSlot<GridLoadingIndicatorSlotContext>;
    readonly #empty = new EmptyMessage();

    constructor(grid: RootPainterHost<Row>) {
        this.#grid = grid;
        const box = grid.root.ownerDocument.createElement('div');
        box.className = 'ex-loading-indicator';
        this.#loadingSlot = new ShownSlot('loadingIndicator', box);
    }

    // The grid's accessible name: the Consumer's, else the Chrome's words for `grid` (ADR-0620). A blank one is refused,
    // since a name of nothing is the defect the name is there to close.
    #gridName(): string {
        const name = this.#grid.options.ariaLabel ?? this.#grid.labelOf(gridLabelIds.grid);
        if (name.trim() === '') {
            throw new TypeError(`commandLabel answered a blank name for '${gridLabelIds.grid}': the grid's name is never blank (ADR-0620).`);
        }
        return name;
    }

    /** Paints what a pass resolved: every attribute and part in the one order they always had. */
    paint(): void {
        this.#grid.aims.painted();
        const choice = this.#grid.buttons.choice();
        this.#paintRoot();
        this.#paintTable();
        this.#paintFocus(choice);
        this.#paintStamp(choice);
        this.#paintScroller();
        this.#paintParts();
    }

    /** The grid goes: the Chrome's loading indicator goes with it. */
    dispose(): void {
        this.#loadingSlot.hide();
    }

    // The root's class, and the Geometry Tokens inline on it from the same resolved metrics the arithmetic reads (ADR-0027,
    // ADR-0028), with the Device Pixel once told (ADR-0090).
    #paintRoot(): void {
        const { attributes, barPx, options, root } = this.#grid;
        const { metrics } = options;
        const { fitting } = this.#grid.textFit;
        const { devicePixelRatio } = this.#grid.scroll;
        // ex-loading while rows are on their way, and ex-editing while the Cell Editor stands (ADR-0029).
        attributes.write(root, 'root', 'class',
            `ex-grid${this.#grid.state.loading ? ' ex-loading' : ''}${this.#grid.editor.open === undefined ? '' : ' ex-editing'}${this.#grid.pointed.now() ? ' ex-pointed-at' : ''}`
            + (this.#grid.inputOrder.underWay ? ' ex-pasting' : '') + (this.#grid.copies.underWay ? ' ex-copying' : ''));
        attributes.write(root, 'root', 'style', `--ex-row-height: ${metrics.rowHeightPx}px; --ex-header-height: ${metrics.headerHeightPx}px; `
            + `--ex-font-size: ${metrics.fontSizePx}px; --ex-cell-padding-x: ${metrics.cellPaddingXPx}px; `
            // A grid given a font paints its text as the font was read, whatever the page around it sets: a spacing, a
            // stretch, a feature or a case the reading did not have would paint wider than it charges (ADR-0630).
            + (metrics.fontFamily === undefined ? '' : `--ex-font-family: ${metrics.fontFamily}; ${measuredTextStyle}; `)
            + `--ex-action-padding-x: ${metrics.actionPaddingXPx}px; --ex-action-border-width: ${metrics.actionBorderPx}px; `
            + `--ex-action-gap: ${metrics.actionGapPx}px; --ex-menu-button-width: ${metrics.menuButtonWidthPx}px; `
            + `--ex-menu-button-inset: ${metrics.menuButtonInsetPx}px; --ex-sort-mark-width: ${metrics.sortMarkWidthPx}px; `
            + `--ex-resize-grip-width: ${metrics.resizeGripWidthPx}px; --ex-column-guide-width: ${metrics.columnGuideWidthPx}px; `
            + `--ex-header-group-toggle-width: ${metrics.headerGroupToggleWidthPx}px; `
            + `--ex-cell-icon-size: ${metrics.cellIconSizePx}px; --ex-cell-icon-room: ${metrics.cellIconRoomPx}px`
            // Wrapped lines stand this far apart (ADR-0872).
            + (fitting === undefined ? '' : `; --ex-line-pitch: ${fitting.linePitchPx}px`)
            + stretchRootStyle(options.width, options.height)
            // The room at the root's top the bands stand in: the scroller starts below it (ADR-0051).
            + (barPx === 0 ? '' : `; padding-top: ${barPx}px; box-sizing: border-box`)
            + (devicePixelRatio === undefined ? '' : `; --ex-dp: ${1 / devicePixelRatio}px`));
    }

    // What the grid element is: rows that say how deep they stand are a tree grid's, the one role whose rows have a level
    // (ADR-0860).
    #paintTable(): void {
        const { attributes, options, table } = this.#grid;
        attributes.write(table, 'table', 'role', options.rowToggle?.depth === undefined ? 'grid' : 'treegrid');
        attributes.write(table, 'table', 'aria-rowcount', String(this.#grid.totalRows + this.#grid.headerRowCount));
        attributes.write(table, 'table', 'aria-colcount', String(options.columns.length));
    }

    // The numbers a reveal and a page follow are known by (ADR-0012, ADR-0204), the Focus a follow was taken for, painted or
    // not, and the Focus cell for assistive technology only while it is in the DOM, so the attribute never names a missing id
    // (ADR-0033).
    #paintFocus(choice: ChosenAction | undefined): void {
        const { attributes, keyField, painted, root, table } = this.#grid;
        const { counts } = this.#grid.reveals;
        const { focus } = this.#grid.kept.selection;
        attributes.write(root, 'root', 'data-ex-reveal', String(counts.revealed));
        attributes.write(root, 'root', 'data-ex-follow', String(counts.followed));
        attributes.write(root, 'root', 'data-ex-follow-focus', focus === undefined ? undefined : painted.idOf(focus));
        // The element holding the keyboard carries it: the Keyboard Field on a grid that edits, which is then
        // the one tab stop, and the grid element otherwise (ADR-0080, ADR-0610).
        const keyFieldShown = this.#grid.entries.canEdit;
        // Interactive over several actions, it names the chosen button, which assistive technology reads by the
        // label every action carries, as it would under real focus (ADR-0037).
        const named = focus === undefined ? undefined : painted.naming(focus);
        const active = named === undefined ? undefined : choice === undefined ? painted.idOf(named) : `${painted.idOf(named)}a${choice.action}`;
        // The grid's name, on the grid element and on the field that holds the keyboard, from one value (ADR-0620;
        // on the grid element, not the root, since ADR-0610).
        const name = this.#gridName();
        attributes.write(table, 'table', 'aria-label', name);
        attributes.write(keyField, 'keyField', 'aria-label', name);
        attributes.write(table, 'table', 'tabindex', keyFieldShown ? '-1' : '0');
        attributes.write(table, 'table', 'aria-activedescendant', keyFieldShown ? undefined : active);
        attributes.write(keyField, 'keyField', 'aria-activedescendant', keyFieldShown ? active : undefined);
    }

    // The core's half of the Settled Mark: the inputs answered (ADR-0220), and whether an Escape on the root would leave the
    // grid now: not while it would leave an Interactive cell, cancel a copy, take away what is said of one or peel the Copied
    // Range (ADR-0230 section 1, ADR-0037, ADR-0170, ADR-0980). Cancellable work placed is what an Escape cancels, named by the
    // latest placed (ADR-0240 section 12); under way, the root is busy and painted as a paste under way is.
    #paintStamp(choice: ChosenAction | undefined): void {
        const { attributes, copies, editor, inputOrder, popovers, root, stamp } = this.#grid;
        const { cancellable, underWay } = this.#grid.works;
        attributes.write(stamp, 'stamp', 'data-ex-answered', String(inputOrder.answered));
        attributes.write(stamp, 'stamp', 'data-ex-work-placed', cancellable === undefined ? undefined : String(cancellable.id));
        attributes.write(root, 'root', 'data-ex-work', underWay === undefined ? undefined : String(underWay.id));
        attributes.write(root, 'root', 'aria-busy', underWay === undefined && !inputOrder.underWay && !copies.underWay ? undefined : 'true');
        attributes.write(stamp, 'stamp', 'data-ex-escape-leaves',
            choice === undefined && !copies.takesEscape && editor.open === undefined && popovers.kind === undefined && cancellable === undefined ? '' : undefined);
    }

    // The scroller's box and its content's.
    #paintScroller(): void {
        const { attributes, scroller, spacer } = this.#grid;
        const scrollHeightPx = this.#grid.scroll.geometry?.scrollHeightPx ?? 0; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0013: a Viewport with no room for a row scrolls nothing
        attributes.write(scroller, 'scroller', 'style', this.#grid.layoutTold.scrollerStyle + this.#grid.places.padding());
        // The height through a custom property, whose value the CSSOM keeps as written: a length declared outright reads
        // back to six significant figures (22369362px as 2.23694e+07px), and the harness reads the height declared
        // against the Layout Ceiling (ADR-0053, ADR-0590).
        attributes.write(spacer, 'spacer', 'style',
            `width: ${this.#grid.columnWidths.styles.geometry.totalWidthPx}px; --ex-spacer-height: ${this.#grid.bandHeightPx + scrollHeightPx}px; height: var(--ex-spacer-height)`);
    }

    // Each part of the grid in its turn.
    #paintParts(): void {
        this.#grid.find.followFocus();
        this.#paintHeader();
        this.#grid.filterBands.paintRow();
        this.#grid.viewportPainter.paint();
        this.#grid.pager.paint();
        this.#grid.statusLine.paint();
        this.#grid.message.paint();
        this.#grid.rowResize.paint();
        this.#grid.headings.paintTip();
        this.#paintLoading();
        this.#paintEmpty();
        this.#grid.barEditing.paint();
        this.#grid.grouping.paint();
        this.#grid.filterBands.paint();
        this.#grid.help.paint();
        // Under the header, over the first rows (ADR-0980).
        this.#grid.copies.notice.place(this.#grid.barPx + this.#grid.bandHeightPx);
        this.#grid.popovers.place();
        this.#grid.columnDrag.placeHandle();
    }

    // The Chrome's loading indicator (ADR-0010), at the root's foot before the pager and the status line, as the C#
    // core renders it: handed whether rows are on their way and how many painted rows are Placeholders, which stay
    // the core's (ADR-0004).
    #paintLoading(): void {
        const mount = this.#grid.options.chrome?.loadingIndicator;
        const box = this.#loadingSlot.element;
        if (mount === undefined) {
            this.#loadingSlot.hide();
            box.remove();
            return;
        }
        const loading = this.#grid.state.loading;
        const placeholderRows = this.#placeholderCount();
        this.#loadingSlot.show(mount, `${loading} ${placeholderRows}`, () => Object.freeze({ loading, placeholderRows }));
        this.standAtFoot(box);
    }

    /** Stands a band in its place at the root's foot, where it is not: the Chrome's loading indicator, the pager and the
     * status line, and the live region after them all (ADR-0010, ADR-0014, ADR-0015). */
    standAtFoot(band: HTMLElement): void {
        const bands: readonly HTMLElement[] = [this.#loadingSlot.element, this.#grid.pager.element, this.#grid.statusLine.element];
        const before = bands.slice(bands.indexOf(band) + 1).find(other => other.parentNode === this.#grid.root) ?? this.#grid.live.element;
        if (band.nextSibling !== before) this.#grid.root.insertBefore(band, before);
    }

    // How many of the painted rows are Placeholders: every one while a fling paints them, and otherwise those the
    // Window does not hold.
    #placeholderCount(): number {
        const visible = this.#grid.scroll.visible;
        if (visible === undefined) return 0;
        if (this.#grid.scroll.placeholderMode) return visible.count;
        let count = 0;
        for (let row = visible.start; row < visible.start + visible.count; row++) {
            if (this.#grid.inHand.at(row) === undefined) count += 1;
        }
        return count;
    }

    #paintHeader(): void {
        if (this.#grid.options.hideHeader) {
            this.#grid.header.hide();
            return;
        }
        if (this.#grid.header.element.parentNode !== this.#grid.spacer) this.#grid.spacer.prepend(this.#grid.header.element);
        this.#grid.header.paint({
            options: this.#grid.options, styles: this.#grid.columnWidths.styles, scrollable: this.#grid.scroll.scrollable, sorts: this.#grid.state.sorts, filtered: this.#grid.columnWidths.filteredColumns(),
            cornerStyle: this.#grid.rowHeadings.style, selection: this.#grid.kept.selection, extent: this.#grid.extent, matches: this.#grid.find.headerMatches(),
        });
    }

    // Says that no row is there (ADR-0859), in the middle of where they would stand, and once aloud. Nothing is said while an
    // answer is on its way or one failed, since whether there are rows is not known then.
    #paintEmpty(): void {
        const { loading, lastError, filter } = this.#grid.state;
        const nothing = this.#grid.options.showEmptyMessage && this.#grid.totalRows === 0 && !loading && lastError === undefined && this.#grid.options.columns.length > 0;
        if (!nothing) {
            this.#empty.hide();
            return;
        }
        const filtered = filter !== undefined && (filter.where !== undefined || filter.search !== undefined || Object.keys(filter.columns).length > 0);
        const said = this.#grid.labelOf(filtered ? emptyLabelIds.noMatch : emptyLabelIds.noRows);
        const appeared = this.#empty.show(this.#grid.root, this.#grid.scroller, {
            style: this.#grid.underBar(`left: 0; top: ${this.#grid.bandHeightPx}px; width: ${this.#grid.scroll.visibleWidthPx}px; height: ${Math.max(0, this.#grid.scroll.visibleHeightPx - this.#grid.bandHeightPx)}px`),
            said, clear: filtered ? this.#grid.labelOf(emptyLabelIds.clear) : undefined,
            onClear: () => {
                const { filter: now } = this.#grid.state;
                this.#grid.source.setFilter(now?.opaque === undefined ? undefined : { columns: {}, opaque: now.opaque });
                this.#grid.keyboard.take();
                this.#grid.invalidate();
            },
        });
        if (appeared) this.#grid.live.say(said);
    }
}
