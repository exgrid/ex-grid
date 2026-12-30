// A grid's options as the view holds them (ADR-0350 section 2): what the Consumer handed over, each value checked as it
// arrives and what was left out made its default, so that nothing past this module asks whether an option is there or of
// the right kind. Options a grid cannot be drawn from are refused whole, before anything of the grid's changes.

import { AutoWidth } from '../columns/auto-width';
import { invariantLocale, gridCulture, type GridCulture } from '../chrome/grid-culture';
import type { TemporalLike } from '../chrome/operand-reading';
import { HeaderGroup, HeaderGroupLayout } from '../columns/header-groups';
import { GridMetrics, checkedHeaderDisplay, type GridHeaderDisplay } from '../grid-metrics';
import { itemAt, defined } from '../must';
import type { RowMarks } from '../rows/row-marks';
import type { GridSource } from '../source/grid-source';
import { InMemoryGridSource } from '../source/in-memory-source';
import { defaultSummaryFigures, isSummaryFigure, summaryFigureOrder, type SummaryFigure } from '../summary/summary-accumulator';
import { checkedGridFont, fontKeyText, type FontKey, type MeasuredFont } from '../columns/measured-font';
import { LineMetrics } from './row-fitting';
import { checkedChrome, type GridChrome } from './grid-chrome';
import { resolveColumns, type GridColumn, type ResolvedColumn } from './grid-column';
import type { SummaryAnswerer } from './selection-summary';
import { CellPaint } from './cell-paint';
import { groupPanelDeclarations, type GroupPanelDeclarations } from './group-panel';
import { columnPanelDeclaration, type ColumnPanelDeclaration } from './column-choice';
import { formulaBarDeclarations, type FormulaBarDeclarations } from './formula-bar';
import { checkedCompleteEditorText, type CompleteEditorText } from './completion';
import { pointOptions, type PointOptions } from './point-mode';
import { GridPointedAt } from './pointed-at';
import { referenceOutlineOptions, type ReferenceOutlineOptions } from './reference-outlines';
import type { ViewportHeight, ViewportSize, GridOptions } from './grid-options';
import { checkedRowToggles, type RowToggles } from './row-toggles';
import { sameItems } from '../same-items';
import { frozenList } from '../frozen-list';
import { CellTextMetrics } from '../columns/cell-text-metrics';
import { GridPresentationDefaults } from '../grid-presentation-defaults';
import { gridFontKey } from '../text-geometry';
import { declareKeys, insertRowsKeys, deleteRowsKeys, rowPanelKeys, headerGroupKeys, copyWithHeadersKeys } from '../keys/grid-keys';
import { defaultCellCap } from '../clipboard/clipboard-rules';
import { defaultPasteByteCap } from './grid-paste';

/** The options the grid reads as they were given: undefined where one was left out. */
type AsGiven<Row> = { readonly [Option in
    | 'rows' | 'pageSize' | 'rowKind' | 'cellMessage' | 'history' | 'dataEdge' | 'contextCommands' | 'commandLabel' | 'ariaLabel' | 'headerButton' | 'rowPanel'
    | 'rowHeadings' | 'rowHeadingGaps' | 'rowNumber' | 'rowHeadingWidth' | 'copyAnswer' | 'copyAnswerAsync' | 'findMatch' | 'findError' | 'countErrors'
    | 'onSelectionChanged' | 'onSelectionSummaryChanged' | 'onSummaryFiguresChanged' | 'onRefused' | 'onAction' | 'onCellButtonPress' | 'onHeaderButtonPress'
    | 'onDeclaredKey' | 'onLeave' | 'onCellDoubleClick' | 'onEdit' | 'onEditingChanged' | 'onEditDiscarded' | 'onEditNotOpened' | 'onOverwriteNotice'
    | 'onPaste' | 'onClear' | 'onFill' | 'onReplace' | 'onInsertRows' | 'onDeleteRows' | 'onUndo' | 'onRedo' | 'onColumnWidthChanged' | 'onColumnOrderChanged'
    | 'onColumnHidden' | 'onComputedColumnChanged' | 'onPinnedCountChanged' | 'onPinnedTrailingCountChanged' | 'onHeaderGroupToggled' | 'onRowHeightChanged'
    | 'onParentWithoutHeight' | 'onFontProblem']: GridOptions<Row>[Option] };

/** A grid's options, checked and resolved. */
export interface TakenOptions<Row> extends AsGiven<Row> {
    readonly source: GridSource<Row>;
    /** The source when the grid made it over `rows`. */
    readonly own: InMemoryGridSource<Row> | undefined;
    readonly metrics: GridMetrics;
    /** The columns as they were handed over, in an array of the grid's own. */
    readonly declared: readonly GridColumn<Row>[];
    /** The columns resolved: the very list taken before, where the same columns were declared again. */
    readonly columns: readonly ResolvedColumn<Row>[];
    /** The Auto width of each column as the options were taken, which the values painted grow from there (ADR-0016). */
    readonly autoWidths: readonly AutoWidth[];
    readonly width: ViewportSize;
    /** The Viewport's height; under `heightFollowsRows`, the most it comes to. */
    readonly height: ViewportSize;
    /** Whether the Viewport is as tall as the rows need, up to `height` (ADR-1021). */
    readonly heightFollowsRows: boolean;
    readonly pinnedCount: number;
    readonly pinnedTrailingCount: number;
    readonly pinnedRows: PinnedRowCounts;
    readonly virtualiseColumns: boolean;
    readonly headerGroups: readonly HeaderGroup[];
    readonly headerLayout: HeaderGroupLayout;
    readonly copyCellCap: number;
    readonly writeReadCellCap: number;
    /** Who holds the marks of the Mark Column, while one is declared. */
    readonly marks: RowMarks<Row> | undefined;
    readonly pasteMaySpill: boolean;
    readonly pasteByteCap: number;
    readonly breaksLines: boolean;
    readonly rowHeightUnit: 'px' | 'pt';
    readonly showFillHandle: boolean;
    readonly highlightFocusRow: boolean;
    readonly highlightFocusColumn: boolean;
    readonly highlightHoverRow: boolean;
    readonly declaredKeys: ReadonlySet<string>;
    readonly stripeRows: boolean;
    readonly rangeRequestMargin: number;
    readonly hideCopyWithHeaders: boolean;
    readonly chrome: GridChrome<Row> | undefined;
    readonly hideColumnMenu: boolean;
    readonly hideFullText: boolean;
    readonly showEmptyMessage: boolean;
    readonly headerDisplay: GridHeaderDisplay;
    readonly rowToggle: RowToggles<Row> | undefined;
    /** The font the grid was given, resolved (ADR-0630), or none. */
    readonly fontKey: FontKey | undefined;
    /** The font a cell that names none is painted in, given or not. */
    readonly paintedFont: FontKey;
    /** What the grid's `font` read, which its cells are judged by. */
    readonly measuredFont: MeasuredFont | undefined;
    /** What the wrapped columns' text is broken by where the grid was given no font (ADR-0872): the font it paints in,
     * measured, and its widths. */
    readonly lineFont: { readonly key: FontKey; readonly metrics: LineMetrics } | undefined;
    readonly culture: GridCulture;
    readonly temporal: TemporalLike | undefined;
    readonly findsHeaders: boolean;
    readonly cellPaint: CellPaint<Row>;
    readonly headerClickSelects: boolean;
    readonly hideHeader: boolean;
    readonly onSummarize: SummaryAnswerer | undefined;
    readonly showSelectionSummary: boolean;
    readonly summaryFigures: readonly SummaryFigure[];
    readonly formulaBar: FormulaBarDeclarations<Row>;
    readonly grouping: GroupPanelDeclarations | undefined;
    readonly showSearchBox: boolean;
    readonly showFilterBuilder: boolean;
    readonly columnPanel: ColumnPanelDeclaration | undefined;
    /** Whether the Filter Row stands, which a hidden header takes with it. */
    readonly showFilterRow: boolean;
    readonly referenceOutlines: ReferenceOutlineOptions;
    readonly point: PointOptions;
    readonly completeEditorText: CompleteEditorText | undefined;
    readonly pointedAt: GridPointedAt<Row> | undefined;
}

/** What a grid brings to the taking of its options, beside those it holds already. */
export interface OptionsTaker {
    /** The Auto widths as the values painted have grown them since the columns were taken (ADR-0016). */
    readonly autoWidths: readonly AutoWidth[];
    /** The font the grid's cells are judged by, measured in its document (ADR-0630). */
    measuredFont(key: FontKey): MeasuredFont;
    /** The font its wrapped text is broken by (ADR-0872). */
    measuredLineFont(key: FontKey): MeasuredFont;
}

/** The options of one kind of value, and what each is, as the refusal of any other value says it. */
const kinds: readonly (readonly [option: keyof GridOptions<never>, kind: 'function' | 'boolean', what: string])[] = [
    ['onFontProblem', 'function', 'a function of the font problem (ADR-0630)'],
    ['onSelectionChanged', 'function', 'a function of the Selection'],
    ['onRefused', 'function', 'a function of the refusal'],
    ['onAction', 'function', 'a function of the action pressed'],
    ['onCellButtonPress', 'function', 'a function of the Cell Button pressed (ADR-0734)'],
    ['headerButton', 'function', 'a function of a header\'s place (ADR-0911)'],
    ['onHeaderButtonPress', 'function', 'a function of the Header Button pressed (ADR-0911)'],
    ['onPaste', 'function', 'a function of the paste\'s intent'],
    ['pasteMaySpill', 'boolean', 'true or false'],
    ['breaksLines', 'boolean', 'true or false (ADR-0873)'],
    ['showFillHandle', 'boolean', 'true or false'],
    ['onFill', 'function', 'a function of the fill\'s intent'],
    ['highlightFocusRow', 'boolean', 'true or false'],
    ['highlightFocusColumn', 'boolean', 'true or false'],
    ['highlightHoverRow', 'boolean', 'true or false'],
    ['cellMessage', 'function', 'a function of the row and the column (ADR-0034)'],
    ['onDeclaredKey', 'function', 'a function of the key pressed (ADR-0050, item 14)'],
    ['findError', 'function', 'a function of the error step\'s request and an abort signal (ADR-0381)'],
    ['countErrors', 'function', 'a function of the Error Count\'s request and an abort signal (ADR-0381)'],
    ['onHeaderGroupToggled', 'function', 'a function of the toggle (ADR-0400)'],
    ['onInsertRows', 'function', 'a function of the intent (ADR-0858)'],
    ['onDeleteRows', 'function', 'a function of the intent (ADR-0858)'],
    ['rowPanel', 'function', 'a function that fills a panel\'s slot for a row (ADR-0876)'],
    ['stripeRows', 'boolean', 'true or false'],
    ['rowKind', 'function', 'a function of the row (ADR-0024)'],
    ['onClear', 'function', 'a function of the clear\'s intent'],
    ['onUndo', 'function', 'a function of nothing: the history is the Consumer\'s'],
    ['onRedo', 'function', 'a function of nothing: the history is the Consumer\'s'],
    ['onEdit', 'function', 'a function of the edit\'s intent'],
    ['onEditingChanged', 'function', 'a function of whether an edit is open'],
    ['onEditDiscarded', 'function', 'a function of the reason'],
    ['onEditNotOpened', 'function', 'a function of the cell'],
    ['onOverwriteNotice', 'function', 'a function of the notice'],
    ['onCellDoubleClick', 'function', 'a function of the cell'],
    ['onLeave', 'function', 'a function, raised by the Escape that leaves the grid'],
    ['onColumnWidthChanged', 'function', 'a function of the width change'],
    ['onComputedColumnChanged', 'function', 'a function of the change to a Computed Column'],
    ['onRowHeightChanged', 'function', 'a function of the height change'],
    ['onColumnOrderChanged', 'function', 'a function of the columns\' new order'],
    ['contextCommands', 'function', 'a function of the Context Menu\'s context, answering the commands to add'],
    ['commandLabel', 'function', 'a function of a command\'s id, answering its words or undefined'],
    ['hideCopyWithHeaders', 'boolean', 'true or false'],
    ['hideColumnMenu', 'boolean', 'true or false'],
    ['onColumnHidden', 'function', 'a function of the column\'s name'],
    ['onPinnedCountChanged', 'function', 'a function of the Pinned Columns\' count'],
    ['onPinnedTrailingCountChanged', 'function', 'a function of how many of the last columns are pinned (ADR-0857)'],
    ['onParentWithoutHeight', 'function', 'a function of nothing'],
    ['dataEdge', 'function', 'a function (ADR-0050, item 2)'],
    ['headerClickSelects', 'boolean', 'true or false'],
    ['rowHeadings', 'function', 'a function of the row\'s position (ADR-0050, item 1)'],
    ['rowHeadingGaps', 'function', 'a function of the row\'s position (ADR-0731)'],
    ['rowNumber', 'function', 'a function of the row\'s position (ADR-0731)'],
    ['hideHeader', 'boolean', 'true or false'],
    ['onSummarize', 'function', 'a function of the Selection Summary\'s request and an abort signal (ADR-0130)'],
    ['showSelectionSummary', 'boolean', 'true or false'],
    ['onSelectionSummaryChanged', 'function', 'a function of the Selection Summary'],
    ['onSummaryFiguresChanged', 'function', 'a function of the figures chosen (ADR-0130)'],
    ['copyAnswer', 'function', 'a function of the copy asked (ADR-0050, item 9)'],
    ['copyAnswerAsync', 'function', 'a function of the copy asked (ADR-0152)'],
    ['hideFullText', 'boolean', 'true or false'],
    ['showEmptyMessage', 'boolean', 'true or false'],
    ['showFilterRow', 'boolean', 'true or false'],
    ['showSearchBox', 'boolean', 'true or false'],
    ['showFilterBuilder', 'boolean', 'true or false'],
];

/**
 * `options` checked and resolved for a grid that holds `was`, the options it took last, or undefined for one that has taken
 * none. What is declared as before stays the object it was, so nothing it decides is worked out or painted again for a new
 * array or a new object that says the same (ADR-0003).
 */
export function takenOptions<Row>(options: GridOptions<Row>, was: TakenOptions<Row> | undefined, grid: OptionsTaker): TakenOptions<Row> {
    for (const [option, kind, what] of kinds) {
        // Read as unknown: a Consumer in plain JavaScript hands whatever it hands.
        const given: unknown = options[option];
        if (given !== undefined && typeof given !== kind) throw new TypeError(`${option} is ${what}.`);
    }
    const { source, own } = sourceOf(options, was);
    const { metrics, fontKey, paintedFont, measuredFont } = presentationOf(options, was, grid);
    const headerDisplay = checkedHeaderDisplay(options.headerDisplay);
    const { columns, autoWidths } = columnsOf(options.columns, metrics, was, grid.autoWidths);
    const lineFont = lineFontOf(options, columns, { metrics, fontKey, paintedFont }, grid);
    const { virtualiseColumns = true } = options;
    const width = sizeOf(options.viewportWidth, defaultViewportWidthPx, 'viewportWidth');
    const { height, heightFollowsRows } = heightOf(options.viewportHeight);
    const pinned = pinnedColumnsOf(options);
    const declaredKeys = declaredKeysOf(options);
    checkErrorCount(options);
    const rowToggle = checkedRowToggles(options, columns);
    checkFigures(options);
    checkHistory(options);
    const { ariaLabel }: { readonly ariaLabel?: unknown } = options;
    if (ariaLabel !== undefined && (typeof ariaLabel !== 'string' || ariaLabel.trim() === '')) {
        throw new TypeError('ariaLabel is the grid\'s name, words a reader says: leave it out for the Chrome\'s, never blank (ADR-0620).');
    }
    const { locale = invariantLocale }: { readonly locale?: unknown } = options;
    if (typeof locale !== 'string') {
        throw new TypeError(`locale is a BCP 47 tag or '${invariantLocale}', not ${String(locale)} (ADR-0370 section 10).`);
    }
    const culture = gridCulture(locale);
    checkTemporal(options, columns);
    const marks = marksOf(options, columns, source);
    // A press on a header either grabs the column to move it or selects it: both declared, neither meaning
    // could be honoured without breaking the other's promise (ADR-0050, item 1; ADR-0011).
    if (options.headerClickSelects === true && options.onColumnOrderChanged !== undefined) {
        throw new TypeError('headerClickSelects and onColumnOrderChanged both claim a press on a header: declare one of them.');
    }
    const summary = summaryOf(options, was);
    const { headerGroups, headerLayout } = headerLayoutOf(options, columns, pinned, was);
    const formulaBar = formulaBarDeclarations(options);
    const grouping = groupPanelDeclarations(options);
    if (grouping !== undefined && options.headerClickSelects === true) {
        throw new TypeError('headerClickSelects and onGroupedByChanged both claim a press on a header: declare one of them (ADR-0862).');
    }
    checkRoom(options, height, metrics, { headerLayout, formulaBar, grouping });
    return {
        source, own, rows: options.rows, metrics, declared: frozenList([...options.columns]), columns, autoWidths,
        width, height, heightFollowsRows, pinnedCount: pinned.leading, pinnedTrailingCount: pinned.trailing, pinnedRows: checkedPinnedRows(options, source),
        virtualiseColumns, headerGroups, headerLayout, marks, culture, temporal: options.temporal, rowToggle, declaredKeys,
        headerDisplay, fontKey, paintedFont, measuredFont, lineFont, formulaBar, grouping,
        onSummarize: summary.onSummarize, showSelectionSummary: summary.showSelectionSummary, summaryFigures: summary.summaryFigures,
        chrome: checkedChrome<Row>(options.chrome),
        cellPaint: CellPaint.take(options, was === undefined ? CellPaint.empty() : was.cellPaint),
        columnPanel: columnPanelDeclaration(options, columns.map(({ column: { name } }) => name)),
        referenceOutlines: referenceOutlineOptions(options),
        point: pointOptions(options), completeEditorText: checkedCompleteEditorText(options), pointedAt: checkedPointedAt(options.pointedAt),
        highlightHoverRow: (options.highlightHoverRow ?? options.presentationDefaults?.highlightHoverRow) === true,
        stripeRows: (options.stripeRows ?? options.presentationDefaults?.stripeRows) === true,
        copyCellCap: cellCapOf('copyCellCap', options.copyCellCap),
        writeReadCellCap: cellCapOf('writeReadCellCap', options.writeReadCellCap === undefined ? options.copyCellCap : options.writeReadCellCap), pasteByteCap: byteCapOf(options),
        // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0183: the margin is 0 until whoever reads ahead sets it
        rangeRequestMargin: options.rangeRequestMargin ?? 0,
        rowHeightUnit: options.rowHeightUnit === 'pt' ? 'pt' : 'px',
        findsHeaders: options.findsHeaders !== false,
        showFilterRow: options.showFilterRow === true && options.hideHeader !== true,
        pasteMaySpill: options.pasteMaySpill === true, breaksLines: options.breaksLines === true, showFillHandle: options.showFillHandle === true,
        highlightFocusRow: options.highlightFocusRow === true, highlightFocusColumn: options.highlightFocusColumn === true,
        hideCopyWithHeaders: options.hideCopyWithHeaders === true, hideColumnMenu: options.hideColumnMenu === true, hideFullText: options.hideFullText === true,
        showEmptyMessage: options.showEmptyMessage === true, headerClickSelects: options.headerClickSelects === true, hideHeader: options.hideHeader === true,
        showSearchBox: options.showSearchBox === true, showFilterBuilder: options.showFilterBuilder === true,
        pageSize: options.pageSize, rowKind: options.rowKind, cellMessage: options.cellMessage, history: options.history, dataEdge: options.dataEdge,
        contextCommands: options.contextCommands, commandLabel: options.commandLabel, ariaLabel: options.ariaLabel, headerButton: options.headerButton,
        rowPanel: options.rowPanel, rowHeadings: options.rowHeadings, rowHeadingGaps: options.rowHeadingGaps, rowNumber: options.rowNumber,
        rowHeadingWidth: options.rowHeadingWidth, copyAnswer: options.copyAnswer, copyAnswerAsync: options.copyAnswerAsync, findMatch: options.findMatch,
        findError: options.findError, countErrors: options.countErrors, onSelectionChanged: options.onSelectionChanged,
        onSelectionSummaryChanged: options.onSelectionSummaryChanged, onSummaryFiguresChanged: options.onSummaryFiguresChanged, onRefused: options.onRefused,
        onAction: options.onAction, onCellButtonPress: options.onCellButtonPress, onHeaderButtonPress: options.onHeaderButtonPress,
        onDeclaredKey: options.onDeclaredKey, onLeave: options.onLeave, onCellDoubleClick: options.onCellDoubleClick, onEdit: options.onEdit,
        onEditingChanged: options.onEditingChanged, onEditDiscarded: options.onEditDiscarded, onEditNotOpened: options.onEditNotOpened,
        onOverwriteNotice: options.onOverwriteNotice, onPaste: options.onPaste, onClear: options.onClear, onFill: options.onFill, onReplace: options.onReplace,
        onInsertRows: options.onInsertRows, onDeleteRows: options.onDeleteRows, onUndo: options.onUndo, onRedo: options.onRedo,
        onColumnWidthChanged: options.onColumnWidthChanged, onColumnOrderChanged: options.onColumnOrderChanged, onColumnHidden: options.onColumnHidden,
        onComputedColumnChanged: options.onComputedColumnChanged, onPinnedCountChanged: options.onPinnedCountChanged,
        onPinnedTrailingCountChanged: options.onPinnedTrailingCountChanged, onHeaderGroupToggled: options.onHeaderGroupToggled,
        onRowHeightChanged: options.onRowHeightChanged, onParentWithoutHeight: options.onParentWithoutHeight, onFontProblem: options.onFontProblem,
    };
}

// The source a grid reads: the one it was given, or its own over the rows it was given, which it keeps while the same rows
// are handed again.
function sourceOf<Row>(options: GridOptions<Row>, was: TakenOptions<Row> | undefined): Pick<TakenOptions<Row>, 'source' | 'own'> {
    if ((options.source === undefined) === (options.rows === undefined)) {
        throw new TypeError('A grid takes its rows from exactly one of `source` and `rows` (ADR-0350, section 16).');
    }
    if (options.source !== undefined) return { source: options.source, own: undefined };
    const rows = defined(options.rows, 'the rows');
    const own = was?.own !== undefined && was.rows === rows ? was.own : InMemoryGridSource.from(rows);
    return { source: own, own };
}

// The Grid Metrics the options resolve to, and the font they are resolved under.
function presentationOf<Row>(options: GridOptions<Row>, was: TakenOptions<Row> | undefined, grid: OptionsTaker): Pick<TakenOptions<Row>, 'metrics' | 'fontKey' | 'paintedFont' | 'measuredFont'> {
    const { cellMetrics, presentationDefaults: defaults }: { readonly cellMetrics?: unknown; readonly presentationDefaults?: unknown } = options;
    if (cellMetrics !== undefined && !(cellMetrics instanceof CellTextMetrics)) {
        throw new TypeError('cellMetrics is a CellTextMetrics: the widths the grid charges each glyph (ADR-0016).');
    }
    if (defaults !== undefined && !(defaults instanceof GridPresentationDefaults)) {
        throw new TypeError('presentationDefaults is a GridPresentationDefaults, as a Wrapper makes one (ADR-0030).');
    }
    // ADR-0028's precedence, one rung for the Wrapper: the grid's own value, then the Wrapper's, then the preset.
    // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0028: an untouched grid is compact
    const density = options.density ?? defaults?.density ?? 'compact';
    // ADR-0630: a grid given a font resolves its size and family part by part, and has the browser measure it once
    // per document, unless the Consumer's own Cell Metrics already say its widths.
    const font = checkedGridFont(options.font);
    const paintedFont = gridFontKey(font, density, defaults);
    const fontKey = font === undefined ? undefined : paintedFont;
    const measuredFont = fontKey === undefined || cellMetrics !== undefined ? undefined : grid.measuredFont(fontKey);
    const metrics = GridMetrics.resolve({
        density,
        ...(fontKey === undefined ? {} : { fontSizePx: fontKey.sizePx, fontFamily: fontKey.family }),
        ...(measuredFont === undefined ? {} : { measuredFont }),
        ...(cellMetrics === undefined ? {} : { cellMetrics }),
        ...(defaults === undefined ? {} : { defaults }),
        ...(options.rowHeight === undefined ? {} : { rowHeightPx: options.rowHeight }),
        ...(options.headerHeight === undefined ? {} : { headerHeightPx: options.headerHeight }),
    });
    return { metrics: was !== undefined && metrics.equals(was.metrics) ? was.metrics : metrics, fontKey, paintedFont, measuredFont };
}

// The columns resolved, and an Auto width for each.
//
// A new array holding the same column objects is the same columns: a Framework Adapter hands a new array on every render,
// and nothing about them changed (ADR-0003). The list is compared with the copy taken when it was last handed, never with
// the Consumer's own array: the same array changed in place and handed again is another list (FN-22, ADR-0003's note of
// 2026-10-13).
//
// What a header needs is not charged here. A ▾ that comes or goes changes it, and so do the header's display and the
// Filter's columns; it is charged where the grid lays its columns out (`ColumnWidths`), which knows all three, and an Auto
// width carried from here keeps what its values taught it (ADR-0016, ADR-0500, ADR-0502).
function columnsOf<Row>(
    declared: readonly GridColumn<Row>[], metrics: GridMetrics, was: TakenOptions<Row> | undefined, widthsNow: readonly AutoWidth[],
): Pick<TakenOptions<Row>, 'columns' | 'autoWidths'> {
    const sameMetrics = was !== undefined && was.metrics === metrics;
    if (sameMetrics && sameItems(declared, was.declared)) return { columns: was.columns, autoWidths: widthsNow };
    const columns = resolveColumns(declared);
    // An Auto width is carried by the column's name for the same column object under the same metrics, as the C# core
    // carries it, and measured afresh otherwise: two equal declarations may paint differently (ADR-0016; ADR-0003's
    // note of 2026-10-11).
    const carried = new Map(sameMetrics ? was.columns.map(({ column }, i) => [column.name, { column, width: itemAt(widthsNow, i) }]) : []);
    const autoWidths = columns.map(({ column, spec, actions }) => {
        const before = carried.get(column.name);
        if (before?.column === column) return before.width;
        if (!spec.width.isAuto || actions.length === 0) return AutoWidth.of(spec);
        // An Action Column paints no value, so the rows never grow it and its header is usually empty: what it declares is
        // its labels, measured once, side by side, each with its button's box, and the cell's own padding once (ADR-0016,
        // ADR-0020). A label is text (ticket 83). A width carried has them already, among what its values taught it.
        const asText = metrics.cellMetrics.for('text');
        return AutoWidth.of(spec).observe(actions.reduce((required, action) => required + asText.textWidthPx(action.label) + metrics.actionButtonChromePx,
            asText.estimatePx('')));
    });
    return { columns, autoWidths };
}

// The font a line is broken by where the grid was given none. A line is broken by each letter's own width, which the
// recorded widths of a preset do not hold for text: a grid whose text wraps has the font it paints in measured as one given
// a `font` does, for its lines alone (ADR-0872). One whose cells may each wrap has it measured when the first that does is
// laid out, so none is where none does (ADR-0873).
function lineFontOf<Row>(
    options: GridOptions<Row>, columns: readonly ResolvedColumn<Row>[], { metrics, fontKey, paintedFont: key }: Pick<TakenOptions<Row>, 'metrics' | 'fontKey' | 'paintedFont'>,
    grid: OptionsTaker,
): TakenOptions<Row>['lineFont'] {
    const wraps = columns.some(({ wrap }) => wrap !== undefined);
    // A text that runs over the cells beside it ends where its letters do, by the same measure (ADR-0874).
    const breaks = wraps || options.cellLayout !== undefined || options.nearestHeldCell !== undefined;
    if (!breaks || fontKey !== undefined || options.cellMetrics !== undefined) return undefined;
    const lines = LineMetrics.measured(JSON.stringify([fontKeyText(key), metrics.cellPaddingXPx, metrics.fontSizePx]), () => {
        const font = grid.measuredLineFont(key);
        return { metrics: font.cellMetrics(metrics.cellPaddingXPx).withFullWidthAtLeast(metrics.fontSizePx), font };
    });
    // A font no line can be broken by is refused with the options, before anything changes.
    if (wraps) lines.read();
    return { key, metrics: lines };
}

/** What a Viewport is where its size is left out. */
const defaultViewportWidthPx = 800;
const defaultViewportHeightPx = 600;

function sizeOf(size: ViewportSize | undefined, fallback: number, name: string, words = "'stretch'"): ViewportSize {
    if (size === undefined) return fallback;
    if (size === 'stretch') return size;
    if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
        throw new RangeError(`${name} is a finite, positive number of pixels or ${words}, not ${String(size)} (ADR-0028).`);
    }
    return size;
}

function heightOf(given: ViewportHeight | undefined): Pick<TakenOptions<never>, 'height' | 'heightFollowsRows'> {
    if (given === 'rows') return { height: defaultViewportHeightPx, heightFollowsRows: true };
    if (!isRowsUpTo(given)) return { height: sizeOf(given, defaultViewportHeightPx, 'viewportHeight', "'stretch' or 'rows'"), heightFollowsRows: false };
    const { rowsUpTo: most } = given;
    if (typeof most !== 'number' || !Number.isFinite(most) || most <= 0) {
        throw new RangeError(`viewportHeight's rowsUpTo is the most pixels the rows may take, a finite, positive number, not ${String(most)} (ADR-1021).`);
    }
    return { height: most, heightFollowsRows: true };
}

// A page in plain JavaScript may hand null, which is no object to read.
const isRowsUpTo = (given: ViewportHeight | null | undefined): given is { readonly rowsUpTo: number } => typeof given === 'object' && given !== null;

// How many columns are pinned at each edge.
function pinnedColumnsOf<Row>({ pinnedColumnCount: leading = 0, pinnedTrailingColumnCount: trailing = 0, columns }: GridOptions<Row>): { readonly leading: number; readonly trailing: number } {
    if (!Number.isSafeInteger(leading) || leading < 0) {
        throw new RangeError(`pinnedColumnCount is a whole number of at least 0, not ${leading}.`);
    }
    if (!Number.isSafeInteger(trailing) || trailing < 0) {
        throw new RangeError(`pinnedTrailingColumnCount is a whole number of at least 0, not ${trailing}.`);
    }
    if (trailing > 0 && leading + trailing > columns.length) {
        throw new RangeError(`pinnedTrailingColumnCount is ${trailing} beside a pinnedColumnCount of ${leading}: more than the `
            + `${columns.length} columns there are, and a column is pinned at one edge (ADR-0857).`);
    }
    return { leading, trailing };
}

export interface PinnedRowCounts {
    readonly leading: number;
    readonly trailing: number;
}

export const noPinnedRows: PinnedRowCounts = Object.freeze({ leading: 0, trailing: 0 });

// The counts a grid is given, checked (ADR-0600): whole numbers of at least 0, refused under a pager, whose scrollbar
// spans a page and whose question of what a pinned row belongs to is left open, and over a source that cannot hand
// the rows wherever the Viewport stands, which would paint bands that look like rows still loading.
// A count given from script, which types do not hold: absent is none, anything but a whole number of at least 0 refused.
function wholeCount(name: string, given: unknown): number {
    if (given === undefined) return 0;
    if (typeof given !== 'number' || !Number.isSafeInteger(given) || given < 0) {
        throw new RangeError(`${name} is a whole number of at least 0, not ${typeof given === 'number' ? String(given) : typeof given} (ADR-0600).`);
    }
    return given;
}

function checkedPinnedRows<Row>(options: GridOptions<Row>, source: GridSource<Row>): PinnedRowCounts {
    const counts = { leading: wholeCount('pinnedRowCount', options.pinnedRowCount), trailing: wholeCount('pinnedTrailingRowCount', options.pinnedTrailingRowCount) };
    if (counts.leading === 0 && counts.trailing === 0) return noPinnedRows;
    if (options.pageSize !== undefined) {
        throw new RangeError('Pinned Rows are not held under a pager: whether a pinned row belongs to the result or to the page is not decided '
            + '(ADR-0600, section 9). Leave pageSize unset, or pin no rows.');
    }
    if (typeof source.setPinnedRows !== 'function') {
        throw new TypeError('This source cannot hand Pinned Rows wherever the Viewport stands: it has no setPinnedRows (ADR-0600, section 6). '
            + 'GridSource.from and GridSource.fetch have one; a source of your own answers it with the rows in its state\'s `pinned`.');
    }
    return Object.freeze(counts);
}

// The keys the Consumer declares (ADR-0050, item 14), none of them one the grid answers itself under these options: such a
// key would mean two things.
function declaredKeysOf<Row>(options: GridOptions<Row>): ReadonlySet<string> {
    const { declaredKeys: declaring }: { readonly declaredKeys?: unknown } = options;
    if (declaring !== undefined && !Array.isArray(declaring)) throw new TypeError('declaredKeys is a list of keys in the canonical form (ADR-0050, item 14).');
    const declaredKeys = declareKeys(options.declaredKeys);
    const taken = (keys: readonly string[]): string | undefined => keys.find(key => declaredKeys.has(key));
    const stepKey = options.findError === undefined ? undefined : taken(['F8', 'Shift+F8']);
    if (stepKey !== undefined) {
        throw new TypeError(`declaredKeys names ${stepKey}, which is the error step on a grid given findError: the key would mean two things `
            + '(ADR-0381, ADR-0050 item 14).');
    }
    for (const [name, heard, keys] of [['onInsertRows', options.onInsertRows, insertRowsKeys], ['onDeleteRows', options.onDeleteRows, deleteRowsKeys]] as const) {
        const twice = heard === undefined ? undefined : taken(keys);
        if (twice !== undefined) {
            throw new TypeError(`declaredKeys names ${twice}, which is the grid's own on a grid given ${name}: the key would mean two things (ADR-0858, ADR-0050 item 14).`);
        }
    }
    const panelKey = options.rowPanel === undefined ? undefined : taken(rowPanelKeys);
    if (panelKey !== undefined) {
        throw new TypeError(`declaredKeys names ${panelKey}, which goes into a Row Panel or comes back from one on a grid given rowPanel: the key `
            + 'would mean two things (ADR-0876 section 6, ADR-0050 item 14).');
    }
    const groupKey = options.onHeaderGroupToggled === undefined ? undefined : taken(headerGroupKeys);
    if (groupKey !== undefined) {
        throw new TypeError(`declaredKeys names ${groupKey}, which opens or closes a Header Group on a grid given onHeaderGroupToggled: the `
            + 'key would mean two things (ADR-0400 section 4, ADR-0050 item 14).');
    }
    const copyKey = options.hideCopyWithHeaders === true ? undefined : taken(copyWithHeadersKeys);
    if (copyKey !== undefined) {
        throw new TypeError(`declaredKeys names ${copyKey}, which is Copy with headers on a grid that offers it: the key would mean two `
            + 'things (ADR-0005, ADR-0050 item 14). A grid given hideCopyWithHeaders leaves it to be declared.');
    }
    if (declaredKeys.size > 0 && options.onDeclaredKey === undefined) {
        throw new TypeError('declaredKeys names keys, but no onDeclaredKey hears them: the keys would be taken from the page and nobody told '
            + '(ADR-0050, item 14).');
    }
    return declaredKeys;
}

// The count is the cells the step visits, and pressing it is the step: a count with no step would name errors outside the
// Window that nothing on the grid reaches.
function checkErrorCount<Row>({ countErrors, findError }: GridOptions<Row>): void {
    if (countErrors !== undefined && findError === undefined) {
        throw new TypeError('countErrors is given beside findError: the Error Count counts the cells the error step visits, and pressing it is '
            + 'that step (ADR-0381).');
    }
}

// The figures the options hold as they are given.
function checkFigures<Row>(options: GridOptions<Row>): void {
    const { rowHeightUnit, pageSize, rangeRequestMargin, rowHeadingWidth }: {
        readonly rowHeightUnit?: unknown; readonly pageSize?: unknown; readonly rangeRequestMargin?: unknown; readonly rowHeadingWidth?: unknown;
    } = options;
    if (rowHeightUnit !== undefined && rowHeightUnit !== 'px' && rowHeightUnit !== 'pt') throw new TypeError("rowHeightUnit is 'px' or 'pt' (ADR-0873).");
    if (pageSize !== undefined && (typeof pageSize !== 'number' || !Number.isInteger(pageSize) || pageSize < 1)) {
        throw new RangeError('A page holds at least one row; continuous scrolling is pageSize left unset (ADR-0015).');
    }
    if (rangeRequestMargin !== undefined && (typeof rangeRequestMargin !== 'number' || !Number.isSafeInteger(rangeRequestMargin) || rangeRequestMargin < 0)) {
        throw new RangeError('rangeRequestMargin is a whole number of rows, at least 0 (ADR-0183).');
    }
    if (rowHeadingWidth !== undefined && (typeof rowHeadingWidth !== 'number' || !Number.isFinite(rowHeadingWidth) || rowHeadingWidth <= 0)) {
        throw new RangeError(`rowHeadingWidth is a finite, positive number of pixels (ADR-0050, ADR-0028), not ${typeof rowHeadingWidth === 'number' ? String(rowHeadingWidth) : typeof rowHeadingWidth}.`);
    }
}

// How many cells a copy takes at most.
function cellCapOf(name: string, cap = defaultCellCap): number {
    if (!Number.isSafeInteger(cap) || cap < 1) {
        throw new RangeError(`${name} is a whole number of at least one cell, not ${cap}: the cap may be raised, `
            + 'not used to switch copying off (ADR-0005).');
    }
    return cap;
}

// How many bytes a paste takes at most.
function byteCapOf<Row>({ pasteByteCap = defaultPasteByteCap }: GridOptions<Row>): number {
    if (!Number.isSafeInteger(pasteByteCap) || pasteByteCap < 1) {
        throw new RangeError(`pasteByteCap is a whole number of at least one byte, not ${pasteByteCap}: the cap may be raised, `
            + 'not used to switch pasting off (ADR-0005).');
    }
    return pasteByteCap;
}

// The history a grid is given (ADR-0790): one owner for the keys, and an object that answers for itself.
function checkHistory({ history, onUndo, onRedo }: { readonly history?: unknown; readonly onUndo?: unknown; readonly onRedo?: unknown }): void {
    if (history === undefined) return;
    if (typeof history !== 'object' || history === null || typeof Reflect.get(history, 'undo') !== 'function' || typeof Reflect.get(history, 'redo') !== 'function') {
        throw new TypeError('history is an object with canUndo, canRedo, undo() and redo(): a GridUndoStack, or a store\'s own (ADR-0790).');
    }
    if (onUndo !== undefined || onRedo !== undefined) {
        throw new TypeError('A grid given history takes no onUndo or onRedo: Ctrl+Z and Ctrl+Y ask the history, and one key has one owner (ADR-0790).');
    }
}

function isTemporal(value: unknown): value is TemporalLike {
    if (typeof value !== 'object' || value === null) return false;
    const { PlainDate, PlainDateTime, ZonedDateTime } = value as { readonly PlainDate?: unknown; readonly PlainDateTime?: unknown; readonly ZonedDateTime?: unknown };
    return [PlainDate, PlainDateTime, ZonedDateTime].every(member => typeof member === 'function' && 'from' in member
        && typeof member.from === 'function');
}

// A date typed into a filter is made with Temporal: a grid that offers one without it is refused as it is given, not on the
// click that opens the filter.
function checkTemporal<Row>(options: GridOptions<Row>, columns: readonly ResolvedColumn<Row>[]): void {
    const { temporal }: { readonly temporal?: unknown } = options;
    if (temporal !== undefined && !isTemporal(temporal)) {
        throw new TypeError('temporal is a Temporal namespace, with PlainDate, PlainDateTime and ZonedDateTime (ADR-0350 section 16).');
    }
    if (options.hideColumnMenu === true || temporal !== undefined) return;
    // A column that leaves its own menu out is filtered by hand in the Filter Row and in the conditions across columns alone.
    const typedElsewhere = options.showFilterRow === true || options.showFilterBuilder === true;
    const dated = columns.find(({ column, hidesMenu }) => column.type === 'date' && column.queryable !== false && (!hidesMenu || typedElsewhere));
    if (dated !== undefined) {
        throw new TypeError(`Column '${dated.column.name}' holds dates, and a date typed into its filter is made with Temporal, `
            + 'which the grid was not given: pass `temporal`, the browser\'s Temporal or a polyfill\'s (ADR-0350 section 16).');
    }
}

function isRowMarks(value: unknown): value is RowMarks<unknown> {
    if (typeof value !== 'object' || value === null) return false;
    const { isMarked, onMarkIntent, setRowKind, subscribe } = value as {
        readonly isMarked?: unknown; readonly onMarkIntent?: unknown; readonly setRowKind?: unknown; readonly subscribe?: unknown;
    };
    // The counts may be undefined while they are not known, but a holder that declares none at all is not one.
    return typeof isMarked === 'function' && typeof onMarkIntent === 'function' && typeof setRowKind === 'function'
        && typeof subscribe === 'function' && 'counts' in value;
}

// Who holds the marks of the Mark Column, refusing by name what cannot be painted honestly (ADR-0043): marks
// given beside a source that keeps its own, and a Mark Column nobody holds marks for.
function marksOf<Row>(options: GridOptions<Row>, columns: readonly ResolvedColumn<Row>[], source: GridSource<Row>): RowMarks<Row> | undefined {
    const { marks: given }: { readonly marks?: unknown } = options;
    if (given !== undefined && !isRowMarks(given)) {
        throw new TypeError('marks holds the Row Marks: isMarked, counts, onMarkIntent, setRowKind and subscribe (ADR-0043).');
    }
    if (given !== undefined && options.source?.marks !== undefined) {
        throw new TypeError('marks was given together with a source that keeps its own Row Marks. One of the two would have to '
            + 'silently win; give the source alone, or a source without marks (ADR-0043).');
    }
    const column = columns.find(({ mark }) => mark);
    if (column === undefined) return undefined;
    // The source the grid makes over `rows` is made again for every new array, and marks it kept would go
    // with it without a word: the marks then belong to someone who outlives the array.
    if (options.source === undefined && options.marks === undefined) {
        throw new TypeError(`Column '${column.column.name}' is a Mark Column over rows the grid holds, which it holds again for every `
            + 'new array, and the marks would go with them. Give marks, or a source that keeps them, as GridSource.from does (ADR-0043).');
    }
    const marks = options.marks ?? source.marks;
    if (marks === undefined) {
        throw new TypeError(`Column '${column.column.name}' is a Mark Column, but nobody holds the marks. Give marks, or a source `
            + 'that keeps them: GridSource.from does, and GridSource.fetch does given a marks adapter (ADR-0043).');
    }
    return marks;
}

// The Selection Summary's options checked (ADR-0130): `onSummarize` beside a source that summarises is refused,
// since one of the two would have to silently win, and the figures are taken in Excel's order.
function summaryOf<Row>(options: GridOptions<Row>, was: TakenOptions<Row> | undefined): Pick<TakenOptions<Row>, 'onSummarize' | 'showSelectionSummary' | 'summaryFigures'> {
    if (options.onSummarize !== undefined && options.source?.summarize !== undefined) {
        throw new TypeError('onSummarize was given together with a source that summarises. One of the two would have to silently win; '
            + 'give the source alone, or a source that does not summarise (ADR-0130).');
    }
    const { summaryFigures }: { readonly summaryFigures?: unknown } = options;
    let figures = defaultSummaryFigures;
    if (summaryFigures !== undefined) {
        if (!Array.isArray(summaryFigures)) throw new TypeError('summaryFigures is a list of figures (ADR-0130).');
        const given: readonly unknown[] = summaryFigures;
        const unknown = given.find(figure => typeof figure !== 'string' || !isSummaryFigure(figure));
        if (unknown !== undefined) {
            throw new TypeError(`summaryFigures holds ${JSON.stringify(unknown)}, which is none of the figures: ${summaryFigureOrder.join(', ')} (ADR-0130).`);
        }
        const ordered = summaryFigureOrder.filter(figure => given.includes(figure));
        // The same figures as before are the same array, so a Framework Adapter's new one each render asks nothing.
        const before = was === undefined ? defaultSummaryFigures : was.summaryFigures;
        figures = sameItems(ordered, before) ? before : Object.freeze(ordered);
    }
    const answer = options.onSummarize;
    return {
        onSummarize: answer === undefined ? undefined : async (request, signal) => answer(request, signal),
        showSelectionSummary: options.showSelectionSummary !== false,
        summaryFigures: figures,
    };
}

/** Whether two declarations of Header Groups say the same. They are plain data, compared by value, so a
 * Consumer that writes them inline does not build the header band again on every update (ADR-0032). */
function sameGroups(a: readonly HeaderGroup[], b: readonly HeaderGroup[]): boolean {
    return a === b || (a.length === b.length && a.every((group, i) => {
        const other = itemAt(b, i);
        return group.label === other.label && group.tier === other.tier && group.tierSpan === other.tierSpan
            && sameItems(group.columns, other.columns) && group.id === other.id && group.expanded === other.expanded
            && group.hiddenMark?.state === other.hiddenMark?.state && group.hiddenMark?.reason === other.hiddenMark?.reason;
    }));
}

// The Header Groups taken and resolved against the columns' order and the pinned count (ADR-0032): the layout before kept
// while none of the three changed, so the header is not built again.
function headerLayoutOf<Row>(
    { headerGroups: groups, onHeaderGroupToggled }: GridOptions<Row>, columns: readonly ResolvedColumn<Row>[], pinned: { readonly leading: number; readonly trailing: number },
    was: TakenOptions<Row> | undefined,
): Pick<TakenOptions<Row>, 'headerGroups' | 'headerLayout'> {
    if (groups === undefined) return { headerGroups: [], headerLayout: HeaderGroupLayout.empty };
    const given: unknown = groups;
    if (!Array.isArray(given)) throw new TypeError(`headerGroups is a list of Header Groups, not ${String(given)} (ADR-0032).`);
    const headerGroups = groups.map((group, i) => {
        const item: unknown = group;
        if (typeof item !== 'object' || item === null) {
            throw new TypeError(`headerGroups[${i}] is a Header Group, not ${String(item)} (ADR-0032).`);
        }
        return new HeaderGroup(group);
    });
    if (headerGroups.length === 0) return { headerGroups, headerLayout: HeaderGroupLayout.empty };
    const toggleHeard = onHeaderGroupToggled !== undefined;
    if (columns === was?.columns && pinned.leading === was.pinnedCount && pinned.trailing === was.pinnedTrailingCount && sameGroups(headerGroups, was.headerGroups)) {
        // A toggle stops being heard with no change to the groups: its refusal is asked whatever is kept (ADR-0400).
        // A layout resolved afresh asks it in resolve.
        HeaderGroupLayout.refuseToggles(headerGroups, toggleHeard);
        return { headerGroups: was.headerGroups, headerLayout: was.headerLayout };
    }
    const headerLayout = HeaderGroupLayout.resolve({
        groups: headerGroups,
        columnNames: columns.map(({ column }) => column.name),
        pinnedCount: pinned.leading,
        pinnedTrailingCount: pinned.trailing,
        toggleHeard,
    });
    return { headerGroups, headerLayout };
}

/** The rows the header stands for in the accessibility tree, ahead of the data rows: the header row and a
 * tier per level of Header Groups above it (ADR-0032/0033). */
export function headerRowsOf(layout: HeaderGroupLayout): number {
    return 1 + layout.tierCount;
}

/** Whether a column has a menu to open: neither the grid nor the column itself leaves it out (ADR-0050, item 12,
 * ADR-1030). What its header paints and is charged for, what Alt+↓ does there and whether an open menu may stand all ask
 * this, so no column is charged for a ▾ it does not have, and none opens a menu its header does not offer. */
export function hasColumnMenu<Row>(options: TakenOptions<Row>, { hidesMenu }: ResolvedColumn<Row>): boolean {
    return !options.hideColumnMenu && !hidesMenu;
}

/** The header band's height, the one figure the refusal, the band and the rows' room all read (ADR-0032). */
export function bandHeightPxOf(layout: HeaderGroupLayout, metrics: GridMetrics): number {
    return headerRowsOf(layout) * metrics.headerHeightPx;
}

// Whether a Viewport of a declared height holds the bands it is asked for and a row beside them. Each band comes off
// the scroll budget, and the refusal names it (ADR-0032): a Viewport that cannot hold them and one row shows headers
// and no data, which reads as an empty result.
function checkRoom<Row>(
    options: GridOptions<Row>, height: ViewportSize, metrics: GridMetrics, { headerLayout, formulaBar, grouping }: Pick<TakenOptions<Row>, 'headerLayout' | 'formulaBar' | 'grouping'>,
): void {
    if (height === 'stretch') return;
    // A hidden header takes no band (ADR-0050, item 1), and the Filter Row with it.
    const headed = options.hideHeader !== true;
    const filterPx = options.showFilterRow === true && headed ? metrics.headerHeightPx : 0;
    const bandPx = filterPx + (headed ? bandHeightPxOf(headerLayout, metrics) : 0);
    // The Formula Bar takes its band of the declared height as well, and the rows what both leave (ADR-0051). So does the
    // band of the Search Box (ADR-0852) and the Group Panel (ADR-0862), each the header row's height.
    const filterBand = options.showSearchBox === true || options.showFilterBuilder === true;
    const bars = [['the Formula Bar', formulaBar.shown ? metrics.formulaBarHeightPx : 0],
        ['the band of the Search Box and the Filter Builder', filterBand ? metrics.headerHeightPx : 0],
        ['the Group Panel', grouping?.shown === true ? metrics.headerHeightPx : 0]] as const;
    const barPx = bars.reduce((sum, [, px]) => sum + px, 0);
    if (barPx > 0 && height <= barPx + bandPx + metrics.rowHeightPx) {
        throw new RangeError(`viewportHeight (${height}px) must exceed the ${barPx}px of ${bars.filter(([, px]) => px > 0).map(([name]) => name).join(' and ')}, the header band's `
            + `${bandPx}px and one row of ${metrics.rowHeightPx}px: each takes its band of it (ADR-0051, ADR-0028).`);
    }
    if (filterPx > 0 && height <= bandPx + metrics.rowHeightPx) {
        throw new RangeError(`viewportHeight (${height}px) must exceed the header band's ${bandPx}px, the Filter Row's ${filterPx}px of it, plus one row of ${metrics.rowHeightPx}px (ADR-0853).`);
    }
    if (headerLayout.tierCount > 0 && headed && height <= bandPx + metrics.rowHeightPx) {
        throw new RangeError(`viewportHeight (${height}px) must exceed the header band — ${headerRowsOf(headerLayout)} tiers × `
            + `${metrics.headerHeightPx}px = ${bandPx}px — plus one row of ${metrics.rowHeightPx}px (ADR-0032).`);
    }
}

function checkedPointedAt<Row>(given: GridPointedAt<Row> | undefined): GridPointedAt<Row> | undefined {
    // Read as unknown first: a Consumer in plain JavaScript hands whatever it hands.
    const loose: unknown = given;
    if (loose !== undefined && !(loose instanceof GridPointedAt)) {
        throw new TypeError('pointedAt is a GridPointedAt, made by the Consumer that points (ADR-0058).');
    }
    return given;
}
