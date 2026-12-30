// A column as the Consumer declares it to a grid (ADR-0350 section 16): a plain object, read once per
// `update`, and resolved here into what the paint reads. The query semantics read the same object, so
// a column has one shape for sorting, filtering and painting.

import type { EditVerdict } from '../cells/edit-intent';
import type { CellAlign, CellTone } from '../paint/cell-classes';
import { frozenList } from '../frozen-list';
import { ColumnWidth, ColumnWidthSpec } from '../columns/column-width';
import { hashesWhenOverflowing } from '../columns/overflow-rules';
import type { ComputedColumnDefinition } from '../columns/computed-columns';
import type { QueryColumn } from '../query/columns';
import { checkedColumnEditor, type ColumnEditor } from './column-editor';
import type { FilterUi } from './filter-panel';
import type { GridPopoverContext } from './consumer-popover';

/** An Auto width with its bounds (ADR-0016): computed from what is painted, between `minPx` and `maxPx`. */
export interface AutoColumnWidth {
    /** Says the width is computed from content. */
    readonly auto: true;
    /** The narrowest the column stands, and the narrowest a drag makes it; 40 unless given. */
    readonly minPx?: number;
    /** The widest the grid computes it, past which a number shows `####`; 400 unless given. */
    readonly maxPx?: number;
}

/** A Fixed width with its bounds (ADR-0016): `px` wide, and dragged no narrower than `minPx`. A MaxWidth
 * bounds only what the grid computes, Size to fit among it, so a width dragged past it stands as it came. */
export interface FixedColumnWidth {
    /** The width in CSS pixels; at least `minPx`. */
    readonly px: number;
    /** The narrowest a drag makes the column; 40 unless given. */
    readonly minPx?: number;
    /** The widest Size to fit makes it; 400 unless given. */
    readonly maxPx?: number;
}

/** A column's declared width: a Fixed number of pixels, a Fixed width with its bounds, or Auto (ADR-0016). */
export type GridColumnWidth = number | FixedColumnWidth | AutoColumnWidth;

/**
 * One action an Action Column's cells carry (ADR-0020). The Consumer gives what it looks like, a label or a
 * class naming an icon, and the core holds what pressing it means: the grid reports the press and does
 * nothing else. How many actions a cell carries is declared, never counted from what is painted, because
 * Space means something else at one action and at several.
 */
export interface GridAction {
    /** How the Consumer tells this action from the others when a press is reported back. */
    readonly name: string;
    /** The button's text, and its accessible name where `className` paints an icon instead. Required: an
     * icon-only control without a name is unreachable by anything but a mouse. */
    readonly label: string;
    /** An extra class on the button, for a theme's icon. Appearance only: with it the label is the button's
     * `aria-label` and title, and the button shows no text. */
    readonly className?: string;
}

/** A row's toggle pressed, or Space typed in its cell (ADR-0710). */
export interface GridRowToggled<Row> {
    /** The row, as the Window holds it now (ADR-0142). */
    readonly row: Row;
    /** The state asked for: the opposite of the one shown when the input was taken. */
    readonly open: boolean;
}

/** An action pressed (ADR-0020): by pointer on its button, or by Space on its cell. The grid reports it and
 * does nothing else, not even move the keyboard (ADR-0037, amended 2026-09-26): what it opens is the
 * Consumer's. */
export interface GridActionEvent<Row> {
    /** The row it was pressed on, as the Window holds that row now (ADR-0142). */
    readonly row: Row;
    /** The Action Column's `name`. */
    readonly column: string;
    /** The action's `name`. */
    readonly action: string;
}

/** A Cell Button pressed (ADR-0734): by the pointer, a script's click, a tap, or Alt+↓ on its cell. */
export interface GridCellButtonPress<Row> {
    /** The row it was pressed on, as the Window holds that row now (ADR-0142). */
    readonly row: Row;
    /** The column's `name`. */
    readonly column: string;
    /**
     * Stands the Consumer's popover under the pressed cell (ADR-0734 section 5), as `openPopover` stands one under
     * the header (ADR-0050, item 16): the same frame, closed the same ways, its first control taking the keyboard.
     * Refused (false) while an edit is open, as `openPopover` is.
     */
    readonly openPopover: (content: (context: GridPopoverContext) => HTMLElement, label: string, closed?: () => void) => boolean;
}

/**
 * What a Template cell's content is handed when it is mounted (ADR-0020, ADR-0037): the row it paints, its
 * column, and the core's request for the keyboard.
 */
export interface GridTemplateCell<Row> {
    /** The row the cell is painted for, as the Window held it when the cell was mounted. A control that writes
     * checks it against the row now before writing: the grid does not judge what such a control writes
     * (ADR-0142). */
    readonly row: Row;
    /** The column's `name`. */
    readonly column: string;
    /**
     * Non-zero on exactly one mount of exactly one cell: Space on a Template cell asks its content to take the
     * keyboard, and the content's control answers through `takeKeyboard`, acting once per number (ADR-0037).
     * Every other mount, and every later one of that cell, is handed zero, so a row recycled by
     * virtualisation never steals the keyboard.
     */
    readonly focusRequest: number;
    /**
     * Hands the keyboard to `control`, granted only while it is still the grid's: DOM focus inside its root
     * or on nothing (ADR-0204). A control that is not itself focusable names its first enabled text field,
     * with that field's text selected, or else its first enabled control. Moves neither the Focus nor the
     * Selection. A control that wants the keyboard carries `tabindex="-1"`, or the grid stops being one tab
     * stop, and `ex-interactive`, which turns its pointer events on (ADR-0020).
     */
    readonly takeKeyboard: (control: HTMLElement) => void;
}

/**
 * A Template Column's content (ADR-0020, ADR-0350 section 16): mounts what the Consumer paints into `slot`, the
 * cell's own element, empty, and answers how to take it away. The core mounts a cell's content once it is in
 * the DOM, keeps the slot while the cell stays painted, its row rebuilt or not, and mounts it again, into the
 * same slot, when a focus request is handed over or a new version of its row arrives: a Framework Adapter keyed
 * by the slot keeps its component's state across that. A new version is the same row only under a Row Key;
 * without one a new instance is another row (ADR-0140), whose cell is a new slot. The core writes the slot's own attributes, and nothing
 * inside it. Hold it on the column, never made per render: a new function is a new column, and every row
 * paints again (ADR-0003).
 */
export type GridTemplate<Row> = (slot: HTMLElement, cell: GridTemplateCell<Row>) => () => void;

/** How a column's text wraps (ADR-0872). */
export interface GridColumnWrap {
    /** The most lines a row grows for: a whole number of at least 1; as many as the text takes unless given. */
    readonly maxLines?: number;
}

/** Which side of a heading rows or columns the Consumer leaves out lie on, there and not shown (ADR-0731): the heading
 * marks that edge with a double rule, as Excel marks hidden rows and columns. */
export type HeadingGap = 'before' | 'after' | 'both';

/** A column of a grid: what the query semantics read, and what the grid paints. */
export interface GridColumn<Row> extends QueryColumn<Row> {
    /** The header's text; the column's name unless given. */
    readonly header?: string;
    /** The declared width; Auto between the default bounds unless given. */
    readonly width?: GridColumnWidth;
    /** How the column's cells align; by their type unless given (ADR-0006). */
    readonly align?: CellAlign;
    /** How the column's header aligns; by the `align` given for its cells unless given itself. With neither, and with
     * `auto`, it stands left whatever the column's type: a header is text, and Excel leaves one left over figures
     * (ADR-0016). A Sheet centres its column letters over cells that align each by its own kind (ADR-0050, item 7). */
    readonly headerAlign?: CellAlign;
    /**
     * Whether the column's text wraps onto as many lines as it takes in the column's width, and its rows grow to show them
     * (ADR-0872); one line, cut with an ellipsis, unless given. `maxLines` bounds how many a row grows for on its own; a
     * row that is taller, by another column or by its user, shows as many as it holds. The text's own line breaks are
     * shown. A column whose rows are over a source that cannot fit them (`GridSource.setRowFit`) shows the lines its rows
     * have room for. Text and Boolean columns wrap; a number or a date is shown whole or as `####` (ADR-0016). The column
     * declares its width: an Auto one is taken from the text, which leaves nothing to wrap at.
     */
    readonly wrap?: boolean | GridColumnWrap;
    /**
     * Whether rows one after another that hold the same value in the column each show it (`'everyRow'`, unless given), or are
     * painted as one, with the value in the first of them in sight and no rule between them (`'once'`, ADR-0878). Of the look
     * alone: every row still holds its value, and is selected, copied, edited, sorted and filtered by itself. The same value is
     * asked for, and not the same text; a blank joins nothing; and a run ends where one to its left does, of the columns that
     * show repeats once, and in a tree is of rows at one depth. A cell that a Find marks, that has a Cell State, a bar, an icon or
     * a mark, or whose Change Highlight is lit shows its value.
     */
    readonly repeatedValues?: 'everyRow' | 'once';
    /** Whether typing and a paste may write this column's cells (ADR-0007, ADR-0035). Off unless given: this
     * is a display-first grid, and a cell written where nobody hears the intent would be written into
     * nothing, so a grid with no `onEdit` opens no Cell Editor, and one with no `onPaste` takes a paste on no
     * column. The grid never holds the value either way: a write leaves as an intent.
     *
     * A function asks the row (ADR-0520): the column is Editable, and a cell of it takes a write where its row
     * answers `true`. Where it answers `false` no Cell Editor opens on the cell, and a paste, a fill or a Delete
     * that covers it is refused whole, naming it. It reads the row and nothing else, since a row whose answer
     * changes is a new row (ADR-0003), and it is asked of rows beyond the Window too, which a write that reaches
     * them reads from the source first. */
    readonly editable?: boolean | ((row: Row) => boolean);
    /** How the column's cells are written (ADR-0850): a list of choices under the editor, a number held to its bounds, or a
     * checkbox in place of the text. Any text unless given. Given, a commit is read and judged by it before `validate`,
     * and the Edit Intent carries the value read, `read`. For an Editable column alone; a paste, a fill
     * and a Delete write texts as they do into any column, and theirs are the Consumer's to judge (ADR-0034). */
    readonly editor?: ColumnEditor<Row>;
    /** The column's tone rule (ADR-0006): what a value means, a gain or a loss, for the theme to paint. The
     * Consumer declares when; the theme's Visual Tokens say what colour, and the bare grid paints none. A null or
     * missing value has no tone and the rule is not asked. It is asked once per painted cell, so it stays a
     * comparison. */
    readonly tone?: (value: unknown) => CellTone;
    /** The Consumer's verdict on a commit to this column, asked as it commits (ADR-0034): accept, flag or
     * reject. None means every commit is accepted. Answered at once, it runs on the commit's path, so it is cheap.
     * Answered as a promise, the commit is pending until it settles (ADR-0380): the editor stands, input made
     * meanwhile waits, and Escape cancels it, aborting `signal`. A domain may judge here the object the row would
     * become with this text, and reject one that cannot exist (ADR-0380 section 4). */
    readonly validate?: (row: Row, text: string, signal: AbortSignal) => EditVerdict | PromiseLike<EditVerdict>;
    /** What the column's filter panel lays out (ADR-0009): `condition` unless given, the safe default, which
     * never asks the source for the column's values; `valueList`, a list of its distinct values to tick,
     * degraded to the condition form where the source answers TooMany; or `both`. */
    readonly filterUi?: FilterUi;
    /** The actions its cells carry, in order, painted as the grid's own buttons (ADR-0020). Made by
     * {@link actionColumn}, which declares the column's other half: no value, so no sort, filter or copy. */
    readonly actions?: readonly GridAction[];
    /**
     * Whether a row carries one of the column's actions (ADR-0020's note of 2026-12-10); every row carries every
     * action unless given. An action a row withholds paints no button, takes no press and no Space, and is not
     * announced: a row with nothing to open has no button whose one outcome is a refusal. Asked of every row the
     * column paints, a group or a total row among them, once per declared action as the row is painted, and again
     * as a press is acted on, so it stays a comparison. It answers from the row alone: a row is painted again
     * when a new version of it arrives (ADR-0003), and a rule that reads anything else is handed over as a new
     * column. Only an Action Column declares it, through {@link actionColumn}.
     */
    readonly actionAvailable?: (row: Row, action: GridAction) => boolean;
    /** What its cells paint in place of their value's text (ADR-0020). The value is still read for sorting,
     * filtering, Find and copy, never the template; and `####` is not the template's business. */
    readonly template?: GridTemplate<Row>;
    /** Whether this is the grid's Mark Column (ADR-0043), declared through {@link markColumn}: a checkbox on
     * every Detail row, and one in the header. At most one per grid. */
    readonly mark?: boolean;
    /** Whether columns the Consumer leaves out of the column set lie beside this one, before it, after it or both:
     * its header marks that edge with a double rule, as Excel's Column Heading marks hidden columns (ADR-0731). None,
     * and the header is ruled as every other. It paints only: the grid neither knows nor counts what is left out. */
    readonly headingGap?: HeadingGap;
    /** Whether the user may group the rows by the column (ADR-0862), by dropping its header on the Group Panel or from its
     * menu. True unless given, for a column that is `queryable`. */
    readonly groupable?: boolean;
    /** Leaves the ▾ off this column's header, and Alt+↓ with nothing to do on it (ADR-1030), as the grid's own
     * `hideColumnMenu` does for every column; the other columns keep theirs. Its header needs no room for the ▾, in an Auto
     * width or in Size to fit, so a column that only shows a mark can stand as narrow as its label. Shown unless given,
     * whether or not the column is `queryable`, because hiding, pinning and sizing are in the menu too: with it, those of
     * them that have no other way on your page are not offered on the column. */
    readonly hideColumnMenu?: boolean;
    /** What a Computed Column was made from (ADR-0894), given by `withComputedColumns`: its menu edits and removes it, where
     * `onComputedColumnChanged` is heard. The grid computes nothing by it: the column's `value` does. */
    readonly computed?: ComputedColumnDefinition;
}

/** A column with what its declaration resolves to, checked once, where the Consumer handed it over. */
export interface ResolvedColumn<Row> {
    /** The column as declared. */
    readonly column: GridColumn<Row>;
    /** The header's text. */
    readonly header: string;
    /** The width and its bounds. */
    readonly spec: ColumnWidthSpec;
    /** Whether its cells are a numeric presentation, `####` when too narrow (ADR-0016). */
    readonly numeric: boolean;
    /** How its text wraps, or `undefined` for one line (ADR-0872). */
    readonly wrap: GridColumnWrap | undefined;
    /** Whether a run of rows with the same value shows it once (ADR-0878). */
    readonly repeatsOnce: boolean;
    /** Whether a write may land in the column (ADR-0035): in every cell of it, or, where {@link editableOf} asks
     * the row, in the cells whose row answers yes. */
    readonly editable: boolean;
    /** The row's answer where the column's `editable` asks the row (ADR-0520), checked to be `true` or `false`;
     * `undefined` where the column answers for every row. */
    readonly editableOf: ((row: Row) => boolean) | undefined;
    /** How its cells are written, where it declares its editor (ADR-0850). */
    readonly editor: ColumnEditor<Row> | undefined;
    /** What its filter panel lays out (ADR-0009). */
    readonly filterUi: FilterUi;
    /** The actions its cells carry; none for every column but an Action Column (ADR-0020). */
    readonly actions: readonly GridAction[];
    /** Whether its rows may withhold an action: whether it declares `actionAvailable` (ADR-0020's note of
     * 2026-12-10). */
    readonly withholds: boolean;
    /** Whether `row` carries `action`, one of `actions`: what the column's `actionAvailable` answers, checked,
     * and true where it declares none. */
    readonly offers: (row: Row, action: GridAction) => boolean;
    /** What its cells paint, for a Template Column (ADR-0020). */
    readonly template: GridTemplate<Row> | undefined;
    /** Whether it is the grid's Mark Column (ADR-0043). */
    readonly mark: boolean;
    /** Whether it leaves its own column menu out (ADR-1030). Where the grid hides every column's, none has one. */
    readonly hidesMenu: boolean;
    /** Whether its cells paint their value as text: false for an Action, Template or Mark Column, which takes
     * them out of the overflow decision, the Auto width's observation and Size to fit (ADR-0016). */
    readonly paintsValue: boolean;
}

const aligns: ReadonlySet<string> = new Set<CellAlign>(['auto', 'left', 'center', 'right']);
const filterUis: ReadonlySet<string> = new Set<FilterUi>(['condition', 'valueList', 'both']);

/** Resolves the declared columns, refusing by name what no grid could paint honestly. */
export function resolveColumns<Row>(columns: readonly GridColumn<Row>[]): readonly ResolvedColumn<Row>[] {
    const given: unknown = columns;
    if (!Array.isArray(given)) throw new TypeError('The columns are an array of columns, in display order.');
    const names = new Set<string>();
    let marking: string | undefined;
    return frozenList(columns.map((column, index) => {
        // Checked as an untyped caller may hand it, where it arrives (CONVENTIONS.md).
        const { name, value, align, headerAlign, header, type, editable, validate, filterUi, actions, actionAvailable, template, queryable, mark, tone }: {
            readonly name: unknown; readonly value: unknown; readonly align?: unknown; readonly headerAlign?: unknown; readonly header?: unknown; readonly type: unknown;
            readonly editable?: unknown; readonly validate?: unknown; readonly filterUi?: unknown; readonly actions?: unknown; readonly actionAvailable?: unknown;
            readonly template?: unknown; readonly queryable?: unknown; readonly mark?: unknown; readonly tone?: unknown;
        } = column;
        if (typeof name !== 'string' || name === '') {
            throw new TypeError(`The column at ${index} has no name: a column is named by a non-empty string.`);
        }
        if (names.has(name)) {
            throw new TypeError(`Two columns are named '${name}': a Sort, a Filter and the grid's state name a column by it.`);
        }
        names.add(name);
        if (typeof value !== 'function') {
            throw new TypeError(`Column '${name}' has no value: a column reads its value with a function of the row.`);
        }
        if (type !== 'text' && type !== 'number' && type !== 'date' && type !== 'boolean') {
            throw new TypeError(`Column '${name}': a type is text, number, date or boolean, not ${String(type)} (ADR-0002).`);
        }
        if (align !== undefined && (typeof align !== 'string' || !aligns.has(align))) {
            throw new RangeError(`Column '${name}': align is one of ${[...aligns].join(', ')}, not ${JSON.stringify(align)}.`);
        }
        if (headerAlign !== undefined && (typeof headerAlign !== 'string' || !aligns.has(headerAlign))) {
            throw new RangeError(`Column '${name}': headerAlign is one of ${[...aligns].join(', ')}, not ${JSON.stringify(headerAlign)}.`);
        }
        if (header !== undefined && typeof header !== 'string') {
            throw new TypeError(`Column '${name}': a header is a string.`);
        }
        if (editable !== undefined && typeof editable !== 'boolean' && typeof editable !== 'function') {
            throw new TypeError(`Column '${name}': editable is true or false, or a function of the row that answers one (ADR-0520).`);
        }
        // A column that asks the row is one a write may land in (ADR-0520).
        const edits = editable === true || typeof editable === 'function';
        if (validate !== undefined && typeof validate !== 'function') {
            throw new TypeError(`Column '${name}': validate is a function of the row and the text (ADR-0034).`);
        }
        if (tone !== undefined && typeof tone !== 'function') {
            throw new TypeError(`Column '${name}': tone is a function of the value, answering what it means (ADR-0006).`);
        }
        if (filterUi !== undefined && (typeof filterUi !== 'string' || !filterUis.has(filterUi))) {
            throw new RangeError(`Column '${name}': filterUi is one of ${[...filterUis].join(', ')}, not ${JSON.stringify(filterUi)} (ADR-0009).`);
        }
        if (template !== undefined && typeof template !== 'function') {
            throw new TypeError(`Column '${name}': a template is a function of the slot and the cell, answering how to take its content away (ADR-0020).`);
        }
        const declaredActions = actions === undefined ? [] : checkedActions(name, actions);
        if (actions !== undefined && (queryable !== false || template !== undefined)) {
            throw new TypeError(`Column '${name}' carries actions and ${template === undefined ? 'a value to sort and filter by' : 'a template'}: `
                + 'an Action Column carries no value and paints only its buttons, so it is made by actionColumn (ADR-0020).');
        }
        if (actionAvailable !== undefined && typeof actionAvailable !== 'function') {
            throw new TypeError(`Column '${name}': actionAvailable is a function of the row and the action, answering whether the row carries it (ADR-0020).`);
        }
        if (actionAvailable !== undefined && actions === undefined) {
            throw new TypeError(`Column '${name}' declares actionAvailable and no actions: only an Action Column has actions for a row to withhold (ADR-0020).`);
        }
        const { headingGap, groupable, hideColumnMenu, computed, wrap, repeatedValues }: {
            readonly headingGap?: unknown; readonly groupable?: unknown; readonly hideColumnMenu?: unknown; readonly computed?: unknown; readonly wrap?: unknown;
            readonly repeatedValues?: unknown;
        } = column;
        if (groupable !== undefined && typeof groupable !== 'boolean') {
            throw new TypeError(`Column '${name}': groupable is true or false (ADR-0862).`);
        }
        if (hideColumnMenu !== undefined && typeof hideColumnMenu !== 'boolean') {
            throw new TypeError(`Column '${name}': hideColumnMenu is true or false (ADR-1030).`);
        }
        if (computed !== undefined && (typeof computed !== 'object' || computed === null || type !== 'number'
            || !('name' in computed) || computed.name !== name || !('header' in computed) || typeof computed.header !== 'string'
            || !('formula' in computed) || typeof computed.formula !== 'string')) {
            throw new TypeError(`Column '${name}': computed is the definition the Number column of its name was made from, by withComputedColumns (ADR-0894).`);
        }
        if (repeatedValues !== undefined && repeatedValues !== 'everyRow' && repeatedValues !== 'once') {
            throw new TypeError(`Column '${name}': repeatedValues is 'everyRow' or 'once' (ADR-0878).`);
        }
        const paintsInstead = actions !== undefined ? 'actions' : template !== undefined ? 'a template' : mark === true || column.editor?.kind === 'checkbox' ? 'checkboxes' : undefined;
        if (repeatedValues === 'once' && paintsInstead !== undefined) {
            throw new TypeError(`Column '${name}' shows repeated values once and paints ${paintsInstead}: only a column that paints its values has any to repeat (ADR-0878).`);
        }
        if (headingGap !== undefined && headingGap !== 'before' && headingGap !== 'after' && headingGap !== 'both') {
            throw new TypeError(`Column '${name}': headingGap is 'before', 'after' or 'both' (ADR-0731).`);
        }
        if (mark !== undefined && typeof mark !== 'boolean') {
            throw new TypeError(`Column '${name}': mark is true or false (ADR-0043).`);
        }
        if (mark === true && (queryable !== false || actions !== undefined || template !== undefined || edits)) {
            throw new TypeError(`Column '${name}' is a Mark Column and also ${actions !== undefined ? 'carries actions' : template !== undefined
                ? 'paints a template' : edits ? 'edits' : 'carries a value to sort and filter by'}: a Mark Column paints only its `
                + 'checkboxes, and a Row Mark is not the row\'s data, so it is made by markColumn (ADR-0043).');
        }
        if (mark === true) {
            if (marking !== undefined) {
                throw new TypeError(`Columns '${marking}' and '${name}' are both Mark Columns. A grid has at most one: the header's "all", `
                    + 'its state and the count would not say which marks they meant (ADR-0043).');
            }
            marking = name;
        }
        if (edits && (actions !== undefined || template !== undefined)) {
            throw new TypeError(`Column '${name}' is editable and paints ${actions === undefined ? 'a template' : 'actions'}: the Cell Editor `
                + 'opens over a value painted as text, and these cells paint none (ADR-0020).');
        }
        const spec = specOf(column);
        const wraps = checkedWrap(name, wrap);
        if (wraps !== undefined && (actions !== undefined || template !== undefined || mark === true)) {
            throw new TypeError(`Column '${name}' wraps and paints ${actions !== undefined ? 'actions' : template !== undefined ? 'a template' : 'checkboxes'}: only text wraps (ADR-0872).`);
        }
        if (wraps !== undefined && hashesWhenOverflowing(type)) {
            throw new TypeError(`Column '${name}' holds ${type === 'number' ? 'numbers' : 'dates'} and wraps: a ${type} over two lines reads as two, so it is shown whole or as #### (ADR-0016, ADR-0872).`);
        }
        if (wraps !== undefined && spec.width.isAuto) {
            throw new TypeError(`Column '${name}' wraps and declares no width: an Auto width is taken from the text, which leaves nothing to wrap at. Give it a width in pixels (ADR-0872).`);
        }
        return Object.freeze({
            column,
            header: header ?? name,
            spec,
            wrap: wraps,
            repeatsOnce: repeatedValues === 'once',
            numeric: hashesWhenOverflowing(type),
            editable: edits,
            editableOf: rowAnswerOf(name, column.editable),
            editor: checkedColumnEditor(column, edits),
            filterUi: column.filterUi ?? 'condition', // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0009: the condition form is the safe default, which never enumerates
            actions: declaredActions,
            withholds: actionAvailable !== undefined,
            offers: offersOf(column),
            template: column.template,
            mark: mark === true,
            hidesMenu: hideColumnMenu === true,
            paintsValue: actions === undefined && template === undefined && mark !== true,
        });
    }));
}

/** What an Action Column declares beside its actions (ADR-0020). */
export interface ActionColumnOptions<Row> {
    /** The header's text; empty unless given. */
    readonly header?: string;
    /** The declared width; Auto, measured from the labels, unless given. */
    readonly width?: GridColumnWidth;
    /** Whether a row carries an action (ADR-0020's note of 2026-12-10): every row carries every action unless
     * given. What it is asked, and when, is {@link GridColumn.actionAvailable}'s. Hold the column in a field: a
     * new function is a new column, and every row paints again (ADR-0003). */
    readonly actionAvailable?: (row: Row, action: GridAction) => boolean;
    /** Leaves the column's menu out (ADR-1030); shown unless given. See {@link GridColumn.hideColumnMenu}. */
    readonly hideColumnMenu?: boolean;
}

// A column's `wrap` as an untyped caller may hand it (ADR-0872).
function checkedWrap(name: string, wrap: unknown): GridColumnWrap | undefined {
    if (wrap === undefined || wrap === false) return undefined;
    if (wrap === true) return Object.freeze({});
    if (typeof wrap !== 'object' || wrap === null || Object.keys(wrap).some(key => key !== 'maxLines')) {
        throw new TypeError(`Column '${name}': wrap is true, false, or an object with maxLines (ADR-0872).`);
    }
    const { maxLines }: { readonly maxLines?: unknown } = wrap;
    if (maxLines === undefined) return Object.freeze({});
    if (typeof maxLines !== 'number' || !Number.isSafeInteger(maxLines) || maxLines < 1) {
        throw new RangeError(`Column '${name}': wrap.maxLines is a whole number of at least 1 (ADR-0872).`);
    }
    return Object.freeze({ maxLines });
}

// The row's answer to a column's `editable`, where it asks the row (ADR-0520). An answer that is neither `true`
// nor `false` is refused where it is given: read as a no it would close a cell quietly, and as a yes open one.
function rowAnswerOf<Row>(name: string, editable: boolean | ((row: Row) => boolean) | undefined): ((row: Row) => boolean) | undefined {
    if (typeof editable !== 'function') return undefined;
    return (row: Row): boolean => {
        const answer: unknown = editable(row);
        if (typeof answer !== 'boolean') {
            throw new TypeError(`Column '${name}': editable answers true or false for a row, not ${typeof answer} (ADR-0520).`);
        }
        return answer;
    };
}

/**
 * An Action Column (ADR-0020): cells that carry `actions` and no value, painted as the grid's own buttons. It
 * is unsortable and unfilterable, and copies as an empty cell, rather than order every row by nothing. Its
 * header is empty unless given, and an Auto width is measured from the labels, of every action, whatever a row
 * withholds.
 */
export function actionColumn<Row>(name: string, actions: readonly GridAction[], options: ActionColumnOptions<Row> = {}): GridColumn<Row> {
    const { header = '', width, actionAvailable, hideColumnMenu } = options;
    const checked = checkedActions(name, actions);
    const available: unknown = actionAvailable;
    if (available !== undefined && typeof available !== 'function') {
        throw new TypeError(`Action Column '${name}': actionAvailable is a function of the row and the action, answering whether the row carries it (ADR-0020).`);
    }
    return Object.freeze({
        name, type: 'text', value: () => undefined, queryable: false, header, actions: checked,
        ...(width === undefined ? {} : { width }),
        ...(actionAvailable === undefined ? {} : { actionAvailable }),
        ...(hideColumnMenu === undefined ? {} : { hideColumnMenu }),
    });
}

/**
 * The Mark Column (ADR-0043): a checkbox on every Detail row, and one in the header that marks every row of the
 * current result. The marks are the Consumer's: the grid reports each gesture and asks each painted row whether
 * it is marked, so a grid declaring this column needs someone holding them, its source's marks or the `marks`
 * option. At most one per grid. Not a boolean field shown as a checkbox: a Row Mark is not the row's data and is
 * never written to it. Like an Action Column it has no value, so it is unsortable, unfilterable, and copies as
 * an empty cell. Named `Mark` and headed by nothing unless given. It has its column menu unless `hideColumnMenu`
 * leaves it out (ADR-1030).
 */
export function markColumn<Row>(options: {
    readonly name?: string; readonly header?: string; readonly width?: GridColumnWidth; readonly hideColumnMenu?: boolean;
} = {}): GridColumn<Row> {
    const { name = 'Mark', header = '', width, hideColumnMenu } = options;
    return Object.freeze({
        name, type: 'text', value: () => undefined, queryable: false, header, mark: true, align: 'center',
        ...(width === undefined ? {} : { width }),
        ...(hideColumnMenu === undefined ? {} : { hideColumnMenu }),
    });
}

// The actions a column declares, checked as an untyped caller may hand them (CONVENTIONS.md), and frozen.
function checkedActions(column: unknown, actions: unknown): readonly GridAction[] {
    if (!Array.isArray(actions) || actions.length === 0) {
        throw new TypeError(`Action Column '${String(column)}' declares no actions: it is a non-empty array of { name, label } (ADR-0020).`);
    }
    const names = new Set<string>();
    return Object.freeze((actions as readonly unknown[]).map(action => {
        if (typeof action !== 'object' || action === null) {
            throw new TypeError(`Action Column '${String(column)}' declares an action that is not { name, label } (ADR-0020).`);
        }
        const { name, label, className } = action as { readonly name?: unknown; readonly label?: unknown; readonly className?: unknown };
        if (typeof name !== 'string' || name === '') {
            throw new TypeError(`Action Column '${String(column)}' declares an action with no name: the name is how a press is reported back.`);
        }
        if (names.has(name)) {
            throw new TypeError(`Action Column '${String(column)}' declares two actions named '${name}': the name is how one is told from another when it is reported back.`);
        }
        names.add(name);
        if (typeof label !== 'string' || label === '') {
            throw new TypeError(`Action '${name}' of column '${String(column)}' has no label: it is the button's accessible name, even where an icon paints it.`);
        }
        if (className !== undefined && typeof className !== 'string') {
            throw new TypeError(`Action '${name}' of column '${String(column)}': className is a string.`);
        }
        return Object.freeze(className === undefined ? { name, label } : { name, label, className });
    }));
}

const offersEvery = (): boolean => true;

// Whether a row carries an action, as the column's rule answers it (ADR-0020's note of 2026-12-10). An answer
// that is not true or false is refused by name: read as either, it would paint a button nobody declared, or take
// one away without a word.
function offersOf<Row>(column: GridColumn<Row>): (row: Row, action: GridAction) => boolean {
    const { actionAvailable, name } = column;
    if (actionAvailable === undefined) return offersEvery;
    return (row, action) => {
        const answer: unknown = actionAvailable(row, action);
        if (typeof answer !== 'boolean') {
            throw new TypeError(`Column '${name}': actionAvailable answered ${String(answer)} for action '${action.name}'. It answers true, the row carries the action, or false (ADR-0020).`);
        }
        return answer;
    };
}

function specOf<Row>(column: GridColumn<Row>): ColumnWidthSpec {
    const { width } = column;
    if (width === undefined) {
        return new ColumnWidthSpec({ width: ColumnWidth.auto });
    }
    const bounded = typeof width === 'number' ? { px: width } : width;
    const { auto, px }: { readonly auto?: unknown; readonly px?: unknown } = bounded;
    const bounds = {
        ...('minPx' in bounded ? { minWidthPx: bounded.minPx } : {}),
        ...('maxPx' in bounded ? { maxWidthPx: bounded.maxPx } : {}),
    };
    if (auto === true && px === undefined) return new ColumnWidthSpec({ width: ColumnWidth.auto, ...bounds });
    if (auto !== undefined || typeof px !== 'number') {
        throw new TypeError(`Column '${column.name}': a width is a number of pixels, { px, minPx, maxPx } or { auto: true, minPx, maxPx }.`);
    }
    const spec = new ColumnWidthSpec({ width: ColumnWidth.fixed(px), ...bounds });
    if (px < spec.minWidthPx) {
        // Refused, not clamped (ADR-0016, FN-12): a column narrower than its MinWidth could not be
        // dragged back to the width it was declared at.
        throw new RangeError(`Column '${column.name}': a Fixed width of ${px} is below its MinWidth (${spec.minWidthPx}) — refused, not clamped (ADR-0016).`);
    }
    return spec;
}

/** A column as the find panel names it: its header, or its name where the header is blank (ADR-0332 §2). */
export function headerOf<Row>(column: ResolvedColumn<Row>): string {
    return column.header.trim() === '' ? column.column.name : column.header;
}

// The columns a Search of the grid's own names (ADR-0852): those shown that a source may be asked about.
export function searchedColumnsOf<Row>(columns: readonly ResolvedColumn<Row>[]): readonly string[] {
    return columns.filter(({ column }) => column.queryable !== false).map(({ column }) => column.name);
}
