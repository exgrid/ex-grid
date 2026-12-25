// What a header carries of the Consumer's (ADR-0911, ADR-0400). A Header Button is pressed with its place and its box, and a Header Group's toggle asks
// for the opposite of what the group shows; the grid only tells, and shows what it is handed back.

import type { HeaderGroup } from '../columns/header-groups';
import { defined, itemAt } from '../must';
import { checkedHeaderButton, type GridHeaderBox, type GridHeaderButton, type GridHeaderPlace } from './header-button';
import type { GridHost } from './grid-host';

/** What a header's controls ask of the grid. */
export type HeaderControlsHost<Row> = Pick<GridHost<Row>,
    'columnWidths' | 'headerPx' | 'kept' | 'options' | 'places' | 'pointed' | 'toggledFocus'>;

/** What the Consumer puts in a header: its Header Button and a Header Group's toggle, by a press or by a key. */
export class HeaderControls<Row> {
    readonly #grid: HeaderControlsHost<Row>;

    constructor(grid: HeaderControlsHost<Row>) {
        this.#grid = grid;
    }

    /** A Header Group's toggle pressed, or its key typed, in its turn (ADR-0400 sections 1 and 5): the opposite of what
     * the group shows now is notified, and the Focus remembered for the push that answers it. Nothing on screen changes. */
    toggleGroup(group: HeaderGroup): void {
        const heard = defined(this.#grid.options.onHeaderGroupToggled, 'the toggle\'s onHeaderGroupToggled');
        this.#grid.kept.reconcile();
        const { focus } = this.#grid.kept.selection;
        const toggle = group.toggled(focus === undefined ? undefined : itemAt(this.#grid.options.columns, focus.column).column.name);
        this.#grid.toggledFocus.keepForColumns(toggle);
        heard(toggle);
    }

    /** The Header Button at a place, as the Consumer declares it now (ADR-0911). */
    buttonAt(place: GridHeaderPlace): GridHeaderButton | undefined {
        return checkedHeaderButton(this.#grid.options.headerButton?.(Object.freeze(place)));
    }

    /** The header of the Focus's column, where it carries a Header Button; none while the header is hidden. */
    placeAtFocus(): GridHeaderPlace | undefined {
        this.#grid.kept.reconcile();
        const focus = this.#grid.kept.selection.focus;
        if (this.#grid.options.hideHeader || focus === undefined || focus.column >= this.#grid.options.columns.length) return undefined;
        const place = { column: itemAt(this.#grid.options.columns, focus.column).column.name };
        return this.buttonAt(place) === undefined ? undefined : place;
    }

    /** A Header Button pressed (ADR-0911): heard for the header as it stands now, or nothing once it has gone or carries none. */
    press(place: GridHeaderPlace): void {
        if (this.#grid.pointed.now()) return;
        const box = this.#boxPx(place);
        if (box === undefined || this.buttonAt(place) === undefined) return;
        this.#grid.options.onHeaderButtonPress?.(Object.freeze({ place: Object.freeze(place), box: Object.freeze(box) }));
    }

    // A header's box in the grid's box, from the column offsets, the tiers and the scroll the grid holds: nothing is measured.
    #boxPx(place: GridHeaderPlace): GridHeaderBox | undefined {
        const geometry = this.#grid.columnWidths.styles.geometry;
        if (geometry.count !== this.#grid.options.columns.length) return undefined;
        const tierPx = this.#grid.options.metrics.headerHeightPx;
        const layout = this.#grid.options.headerLayout;
        if (place.group !== undefined) {
            const group = layout.groups.find(candidate => candidate.group.id === place.group);
            if (group === undefined) return undefined;
            const last = group.firstColumn + group.memberCount - 1;
            const topPx = (layout.tierCount - group.topTier) * tierPx;
            return {
                leftPx: this.#grid.places.leftPxOf(group.firstColumn), rightPx: this.#grid.places.leftPxOf(last) + geometry.widthPxOf(last), topPx, bottomPx: topPx + (group.tierSpan * tierPx),
            };
        }
        const at = this.#grid.options.columns.findIndex(({ column }) => column.name === place.column);
        if (at < 0) return undefined;
        const leftPx = this.#grid.places.leftPxOf(at);
        // The Filter Row stands under the headers, and is no part of one (ADR-0853).
        const bottomPx = this.#grid.headerPx;
        return { leftPx, rightPx: leftPx + geometry.widthPxOf(at), topPx: bottomPx - (layout.tierCount > 0 ? layout.leafTierSpanOf(at) * tierPx : bottomPx), bottomPx };
    }
}
