// A column's menu (ADR-0010, ADR-0039, ADR-0044): its commands, which the core decides, and below them, where the column can be
// filtered, its filter. Every command moves View State, so each ends in the source or in a Consumer's callback.

import { columnWidthLabelIds } from '../chrome/column-width-words';
import { computedColumnLabelIds } from '../chrome/computed-column-words';
import { gridCommandIds } from '../chrome/command-ids';
import { letterOf, menuLetter, resolveColumnMenuKey } from '../chrome/menu-keys';
import { canApply } from '../chrome/filter-panel-choices';
import { FilterPanelModel } from '../chrome/filter-panel-model';
import { filterOperatorsFor, type FilterSpec } from '../query/filter';
import { reorderColumns } from '../columns/header-reorder';
import { textFor } from '../cells/display-text';
import { itemAt } from '../must';
import { filterWith, filterWithout, filterOf } from '../source/filters';
import { columnsResizedWith, dropBoundaries } from './column-gestures';
import { coreCommand, type GridCommand } from './grid-command';
import { columnMenuExtra, SlottedFilterPanel } from './grid-chrome';
import { FilterPanel, type FilterPlace, type FilterUi } from './filter-panel';
import type { GridColumn } from './grid-column';
import { hasColumnMenu } from './taken-options';
import { formulaReads, type ComputedColumnDefinition } from '../columns/computed-columns';
import { SizeForm } from './size-form';
import { ComputedColumnForm, type ComputedFormColumn } from './computed-column-form';
import type { GridHost } from './grid-host';

/** What a column's menu asks of the grid. */
export type ColumnMenuHost<Row> = Pick<GridHost<Row>,
    'columnDrag' | 'columnNamed' | 'columnWidths' | 'commits' | 'extent' | 'grouping' | 'ids' | 'inputOrder'
    | 'invalidate' | 'kept' | 'keyboard' | 'labelOf' | 'live' | 'openColumnPanel' | 'options' | 'places' | 'pointed'
    | 'popovers' | 'root' | 'source' | 'state' | 'toggledFocus' | 'touch'>;

// The widest a typed width may be where a column's MaxWidth is less (ADR-0581): MaxWidth bounds what the grid
// computes, not the user's width, so the form's bound is its own. 4,096 px is wider than any display the grid is
// drawn on at 100%; Excel's own Column Width stops at 255 characters, about 1,790 px.
const typedWidthCeilingPx = 4096;

/** Opens a column's menu, decides which commands it holds and what each does, and applies its filter. */
export class ColumnMenu<Row> {
    readonly #grid: ColumnMenuHost<Row>;

    constructor(grid: ColumnMenuHost<Row>) {
        this.#grid = grid;
    }

    /** The ▾ is a toggle: pressed on the column whose menu stands, it closes it, as a Cancel; on another column,
     * that column's menu takes the place of whatever popover stood. A press past an open editor commits it
     * first, and one the edit holds opens nothing (ADR-0010, ADR-0034). */
    toggle(name: string): void {
        this.#grid.inputOrder.answer();
        // Pointed at from outside, no column menu opens (ADR-0058), as no row's checkbox is pressed.
        if (this.#grid.pointed.now()) return;
        if (!this.#grid.commits.commit()) return;
        const popover = this.#grid.popovers.standing;
        if (popover?.kind === 'column' && popover.column === name) {
            this.#grid.popovers.close(true);
            return;
        }
        const column = this.#grid.columnNamed(name);
        if (column !== undefined && this.#offered(column)) this.open(column);
    }

    // Whether the column has a menu now: a press on a ▾ painted before its column left the menu out opens nothing.
    #offered(column: number): boolean {
        return hasColumnMenu(this.#grid.options, itemAt(this.#grid.options.columns, column));
    }

    /** Alt+↓ (ADR-0039): the Focus's column's menu, opened, never toggled shut. With no Focus it does nothing, nor on a
     * column that has no menu (ADR-1030). */
    openAtFocus(): void {
        this.#grid.kept.reconcile();
        const focus = this.#grid.kept.selection.focus;
        if (focus === undefined || focus.column >= this.#grid.options.columns.length || !this.#offered(focus.column)) return;
        const popover = this.#grid.popovers.standing;
        if (popover?.kind === 'column' && popover.column === itemAt(this.#grid.options.columns, focus.column).column.name) return;
        this.open(focus.column);
    }

    /** The column's popover (ADR-0044), as Excel's drop-down: its commands, which the core decides (ADR-0010),
     * and below them, where the column can be filtered, its filter (ADR-0009), Tab wrapping through both by a
     * sentinel either side of the filter. Named by the column's own header, the Consumer's words, so the core
     * holds no sentence (ADR-0039): a dialog holding the menu and the filter, the menu alone where there is no
     * filter. Its first enabled command takes the keyboard. */
    open(column: number): void {
        const { column: declared, header, filterUi } = itemAt(this.#grid.options.columns, column);
        const commands = this.commands(column);
        this.#grid.popovers.close(false);
        const doc = this.#grid.root.ownerDocument;
        const filterable = declared.queryable !== false;
        const element = doc.createElement('div');
        element.className = 'ex-popover';
        element.setAttribute('role', filterable ? 'dialog' : 'none');
        if (filterable) element.setAttribute('aria-label', header);
        const menu = doc.createElement('div');
        menu.className = 'ex-popover-commands';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', header);
        // The letters that run a command here, enabled ones only, as the C# core writes them for its key
        // listener (ADR-0010, ADR-0044).
        menu.setAttribute('data-ex-letters', commands.filter(command => command.enabled).map(command => letterOf(command.id) ?? '').join('')); // oxlint-disable-line ex-grid/no-stand-in-default -- a command Excel gives no letter adds none
        element.append(menu);
        const name = declared.name;
        const panel = filterable ? this.#filterPanel(doc, declared, filterUi) : undefined;
        if (panel !== undefined) element.append(panel.lead, panel.body, panel.trail);
        const slot = this.#grid.options.chrome?.columnMenu;
        this.#grid.popovers.standMenu({ kind: 'column', element, commands, column: name, panel }, menu,
            (pressed, shift, chord, held, current) => resolveColumnMenuKey(pressed, shift, chord, held, current, filterable), true,
            slot === undefined ? undefined : { name: 'columnMenu', mount: slot, extra: columnMenuExtra(name, declared.type) });
        if (panel === undefined || this.#grid.popovers.standing?.kind !== 'column' || this.#grid.popovers.standing.panel !== panel) return;
        try {
            panel.open();
        } catch (error) {
            // A slot whose contents could not be drawn leaves no empty panel standing.
            this.#grid.popovers.close(true);
            throw error;
        }
    }

    // A column's filter for one opening (ADR-0009): its state and what each choice means, drawn by the built-in panel
    // or by the Chrome's filterPanel slot (ADR-0390).
    #filterPanel(doc: Document, declared: GridColumn<Row>, filterUi: FilterUi): FilterPlace {
        const name = declared.name;
        const model = new FilterPanelModel({
            name, type: declared.type, dateType: declared.dateType ?? 'dateTime', filterUi, // oxlint-disable-line ex-grid/no-stand-in-default -- a Date column's dates are dateTime unless declared
            textOf: value => textFor(declared, value),
        }, filterOf(this.#grid.state.filter, name), this.#grid.options.culture, this.#grid.options.temporal, signal => this.#grid.source.distinctValues(name, signal), () => { this.#grid.invalidate(); },
        id => this.#grid.labelOf(id));
        const answers = {
            apply: (spec: FilterSpec | undefined) => { this.#applyFilter(name, spec); },
            cancel: () => { this.#grid.popovers.close(true); },
            letter: (key: string) => this.#letter(key),
            returnToCommands: () => {
                const standing = this.#grid.popovers.standing;
                if (standing?.kind === 'column') standing.items.focusFirst();
            },
            answered: this.#grid.inputOrder.answer,
        };
        const slot = this.#grid.options.chrome?.filterPanel;
        if (slot === undefined) return new FilterPanel(doc, model, answers);
        return new SlottedFilterPanel(doc, slot, model, { ...answers, answered: this.#grid.inputOrder.answerInput },
            (control, preventScroll, owed) => { this.#grid.keyboard.giveToChrome(control, preventScroll, owed); });
    }

    /** Tab, Shift+Tab and E on a command (ADR-0044): the keyboard goes into the filter below. */
    toFilter(where: 'filterFirst' | 'filterLast' | 'filterSearch'): void {
        const popover = this.#grid.popovers.standing;
        const panel = popover?.kind === 'column' ? popover.panel : undefined;
        if (panel === undefined) return;
        if (where === 'filterFirst') panel.focusFirst();
        else if (where === 'filterLast') panel.focusLast();
        else panel.focusSearch();
    }

    // A key on the value list (ADR-0044): Excel's letters act there as on the commands, S, O and C running their
    // command and E going back to the search box. Whether it was one.
    #letter(key: string): boolean {
        const popover = this.#grid.popovers.standing;
        if (popover?.kind !== 'column') return false;
        const meaning = menuLetter(key, false, popover.commands, true);
        if (meaning.kind === 'run') {
            this.#grid.popovers.run(meaning.item);
            return true;
        }
        if (meaning.kind === 'filterSearch') {
            popover.panel?.focusSearch();
            return true;
        }
        return false;
    }

    // The one way a panel's answer reaches the Filter (ADR-0009): the column's spec replaced, or removed, in the
    // whole Filter, every other column's and the Opaque Filter kept; the popover closes and the keyboard comes
    // back to the grid, and the source applies it. An in with no values is refused, and the panel stands: the
    // engine would refuse it (ADR-0023, ticket 76). So is a clause whose operator the column was not offered: a
    // Chrome lays out the operators, it cannot add one (ADR-0010, FN-18).
    #applyFilter(name: string, spec: FilterSpec | undefined): void {
        const column = this.#grid.options.columns.find(({ column: declared }) => declared.name === name);
        if (column === undefined || !canApply(spec)) return;
        const allowed = filterOperatorsFor(column.column.type);
        if (spec !== undefined && !spec.clauses.every(clause => allowed.includes(clause.operator))) return;
        const next = filterWith(this.#grid.state.filter, name, spec);
        this.#grid.popovers.close(true);
        this.#grid.source.setFilter(next);
        this.#grid.invalidate();
    }

    /** The column's commands (ADR-0010, ADR-0044): every one moves View State, so each ends in the source or in
     * a Consumer's callback. A command nobody hears is shown disabled rather than left out, so every Chrome lays
     * out the same list. The Sort and the Filter are the source's to apply. */
    commands(column: number): readonly GridCommand[] {
        const { column: declared } = itemAt(this.#grid.options.columns, column);
        const name = declared.name;
        const queryable = declared.queryable !== false;
        const geometry = this.#grid.columnWidths.styles.geometry;
        const hidden = this.#grid.options.onColumnHidden;
        const pinned = this.#grid.options.onPinnedCountChanged;
        const pinnedTrailing = this.#grid.options.onPinnedTrailingCountChanged;
        const { requestedPinnedCount: leading, requestedPinnedTrailingCount: trailing } = geometry;
        const last = this.#grid.options.columns.length - column;
        const widths = this.#grid.options.onColumnWidthChanged;
        const filtered = filterOf(this.#grid.state.filter, name) !== undefined;
        return Object.freeze([
            coreCommand(gridCommandIds.sortAscending, queryable, () => { this.#grid.source.setSorts([{ column: name, direction: 'ascending' }]); }),
            coreCommand(gridCommandIds.sortDescending, queryable, () => { this.#grid.source.setSorts([{ column: name, direction: 'descending' }]); }),
            coreCommand(gridCommandIds.clearFilter, queryable && filtered, () => { this.#clearFilterOf(name); }),
            coreCommand(gridCommandIds.hide, hidden !== undefined, () => { hidden?.(name); }),
            // Never a pin the grid would refuse: a boundary through a Header Group cannot be drawn honestly
            // (ADR-0032).
            coreCommand(gridCommandIds.pin, pinned !== undefined && leading !== column + 1 && column < this.#grid.options.columns.length - trailing
                && this.#grid.options.headerLayout.allowsPinnedCount(column + 1), () => { pinned?.(column + 1); }),
            // The columns from this one on, at the right edge (ADR-0857): the boundary before it is the one asked about.
            ...(pinnedTrailing === undefined ? [] : [coreCommand(gridCommandIds.pinTrailing,
                trailing !== last && column >= leading && this.#grid.options.headerLayout.allowsPinnedCount(column), () => { pinnedTrailing(last); })]),
            coreCommand(gridCommandIds.unpin, (pinned !== undefined && leading > 0) || (pinnedTrailing !== undefined && trailing > 0), () => {
                if (leading > 0) pinned?.(0);
                if (trailing > 0) pinnedTrailing?.(0);
            }),
            coreCommand(gridCommandIds.sizeToFit, widths !== undefined && itemAt(this.#grid.options.columns, column).paintsValue, () => {
                widths?.({ column: name, widthPx: this.#grid.columnWidths.fittedPx(column) });
            }),
            // A path to the header's drags that needs no drag (ADR-0581, WCAG 2.1.1 and 2.5.7): one place left or
            // right among the places a drag could drop the column, and a width typed in a form.
            coreCommand(gridCommandIds.moveLeft, this.#moveBoundary(column, -1) !== undefined, () => { this.#moveColumn(name, -1); }),
            coreCommand(gridCommandIds.moveRight, this.#moveBoundary(column, 1) !== undefined, () => { this.#moveColumn(name, 1); }),
            coreCommand(gridCommandIds.columnWidth, widths !== undefined, () => { this.#openWidth(name); }),
            // The Group Panel's drags without one (ADR-0862), on a grid that hears a grouping.
            ...(this.#grid.options.grouping === undefined ? [] : [this.#grid.options.grouping.by.includes(name)
                ? coreCommand(gridCommandIds.ungroup, true, () => { this.#grid.grouping.ask(this.#grid.options.grouping?.by.filter(each => each !== name)); })
                : coreCommand(gridCommandIds.groupBy, this.#grid.grouping.groupable(column), () => {
                    const by = this.#grid.options.grouping?.by;
                    this.#grid.grouping.ask(by === undefined || by.includes(name) ? undefined : [...by, name]);
                })]),
            ...this.#computedCommands(name, declared.computed),
            // Every column the Consumer could show, where it names them (ADR-0856).
            ...(this.#grid.options.columnPanel === undefined ? [] : [coreCommand(gridCommandIds.columns, true, () => { this.#grid.openColumnPanel(); })]),
            // ExGrid's explicit column selection, for an input with no Shift+click (ADR-0045 Q16, ADR-0700 section 10).
            coreCommand(gridCommandIds.selectColumn, true, () => { this.#selectWholeColumn(name); }),
            // While touch is the input, the header's drags start here, from a handle the menu stands (ADR-0700 section 10).
            ...(this.#grid.touch.handles ? [
                coreCommand(gridCommandIds.resizeColumn, widths !== undefined, () => { this.#grid.columnDrag.standHandle('resize', name); }),
                coreCommand(gridCommandIds.moveColumn,
                    this.#moveBoundary(column, -1) !== undefined || this.#moveBoundary(column, 1) !== undefined,
                    () => { this.#grid.columnDrag.standHandle('move', name); }),
            ] : []),
        ]);
    }

    // The boundary Move left (-1) or Move right (1) drops a column at (ADR-0581): the nearest one a drag could drop
    // it at on that side, past its own edges; none where no reorder is heard or the column can go no further.
    #moveBoundary(column: number, step: -1 | 1): number | undefined {
        if (this.#grid.options.onColumnOrderChanged === undefined) return undefined;
        const boundaries = dropBoundaries(this.#grid.columnWidths.styles.geometry, this.#grid.options.headerLayout, column, 1);
        return step < 0 ? boundaries.findLast(boundary => boundary < column) : boundaries.find(boundary => boundary > column + 1);
    }

    // Move left or Move right run: the move is taken against the columns as they stand when it runs, by the column's
    // name, and reported as a drag's drop is, the whole order (ADR-0011).
    #moveColumn(name: string, step: -1 | 1): void {
        const heard = this.#grid.options.onColumnOrderChanged;
        const column = this.#grid.columnNamed(name);
        if (heard === undefined || column === undefined) return;
        const boundary = this.#moveBoundary(column, step);
        if (boundary === undefined) return;
        // The Focus comes back on the moved column, on its row, once the order that answers the move is pushed, so a
        // second move, or anything else, starts where the user is (ADR-0581, as a toggle's does, ADR-0400 section 9).
        this.#grid.kept.reconcile();
        this.#grid.toggledFocus.keepForColumns({ moved: name });
        heard(reorderColumns({ names: this.#grid.options.columns.map(({ column: { name: named } }) => named), unitFirst: column, unitCount: 1, insertAt: boundary }));
    }

    // Select column (ADR-0700 section 10): the whole column, as a click on a header that selects makes it, the Focus on
    // the first row on screen.
    #selectWholeColumn(name: string): void {
        const column = this.#grid.columnNamed(name);
        const extent = this.#grid.extent;
        if (column === undefined || extent.rowCount <= 0) return;
        this.#grid.kept.reconcile();
        if (this.#grid.kept.apply(this.#grid.kept.selection.selectColumn(column, extent, this.#grid.places.firstRow))) this.#grid.invalidate();
    }

    // Column width… (ADR-0581): the grid's own form in the popover frame, its field holding the declared width,
    // selected. A width it accepts is reported as a grip's drag would report it.
    #openWidth(name: string): void {
        const column = this.#grid.columnNamed(name);
        if (column === undefined) return;
        const { header, spec } = itemAt(this.#grid.options.columns, column);
        const form = new SizeForm(this.#grid.root.ownerDocument, {
            id: `${this.#grid.ids}width`, labels: columnWidthLabelIds, size: this.#grid.columnWidths.styles.geometry.declaredWidthPxOf(column),
            min: Math.ceil(spec.minWidthPx), max: Math.floor(Math.max(spec.maxWidthPx, typedWidthCeilingPx)), fractional: false,
            words: id => this.#grid.labelOf(id),
            apply: widthPx => {
                this.#grid.popovers.close(true);
                this.#applyTypedWidth(name, widthPx);
            },
            cancel: () => { this.#grid.popovers.close(true); },
            refused: words => { this.#grid.live.sayRefusal(words); },
        });
        this.#grid.popovers.standFrame(() => form.element, this.#grid.labelOf(columnWidthLabelIds.title).replaceAll('{column}', header));
        form.field.select();
    }

    // The Computed Columns' commands (ADR-0894), which stand only where their answer is heard: most grids have none, and a
    // menu that names one promises it.
    #computedCommands(name: string, computed: ComputedColumnDefinition | undefined): readonly GridCommand[] {
        if (this.#grid.options.onComputedColumnChanged === undefined) return [];
        const add = coreCommand(gridCommandIds.addComputedColumn, true, () => { this.#openComputedColumn(name, undefined); });
        if (computed === undefined) return [add];
        const read = this.#grid.options.columns.some(({ column: { computed: other } }) => other !== undefined && formulaReads(other.formula).includes(name));
        return [
            add,
            coreCommand(gridCommandIds.editComputedColumn, true, () => { this.#openComputedColumn(name, computed); }),
            coreCommand(gridCommandIds.removeComputedColumn, !read, () => { this.#grid.options.onComputedColumnChanged?.(Object.freeze({ kind: 'remove', name })); }),
        ];
    }

    // The form of a Computed Column (ADR-0894): of a new one, after the column `name`, or of that column itself, `computed`.
    #openComputedColumn(name: string, computed: ComputedColumnDefinition | undefined): void {
        const columns = this.#grid.options.columns.map(({ column, header }): ComputedFormColumn => ({
            name: column.name, header, number: column.type === 'number', reads: column.computed === undefined ? [] : formulaReads(column.computed.formula),
        }));
        const form = new ComputedColumnForm(this.#grid.root.ownerDocument, {
            id: `${this.#grid.ids}computed`, columns, computed, locale: this.#grid.options.culture.name,
            words: id => this.#grid.labelOf(id),
            apply: made => {
                this.#grid.popovers.close(true);
                this.#grid.options.onComputedColumnChanged?.(Object.freeze(computed === undefined ? { kind: 'add', ...made, after: name } : { kind: 'change', name, ...made }));
            },
            cancel: () => { this.#grid.popovers.close(true); },
            refused: words => { this.#grid.live.sayRefusal(words); },
        });
        const title = computed === undefined ? this.#grid.labelOf(computedColumnLabelIds.addTitle)
            : this.#grid.labelOf(computedColumnLabelIds.editTitle).replaceAll('{column}', computed.header);
        this.#grid.popovers.standFrame(() => form.element, title);
        form.field.select();
    }

    // A typed width lands as a grip's drag does (ADR-0016, FN-12c): on every whole column the Selection covers
    // where the column is one of them, each bounded below by its own MinWidth, and decided before the first is heard.
    #applyTypedWidth(name: string, widthPx: number): void {
        const heard = this.#grid.options.onColumnWidthChanged;
        const column = this.#grid.columnNamed(name);
        if (heard === undefined || column === undefined) return;
        this.#grid.kept.reconcile();
        const changes = columnsResizedWith(this.#grid.kept.selection.wholeColumns(this.#grid.extent), column).map(each => {
            const { column: { name: named }, spec } = itemAt(this.#grid.options.columns, each);
            return { column: named, widthPx: Math.max(spec.minWidthPx, widthPx) };
        });
        for (const change of changes) heard(change);
    }

    // Clear filter (ADR-0044): the column's own spec goes, every other column's and the Opaque Filter stay.
    #clearFilterOf(name: string): void {
        if (this.#grid.state.filter !== undefined) this.#grid.source.setFilter(filterWithout(this.#grid.state.filter, name));
    }
}
