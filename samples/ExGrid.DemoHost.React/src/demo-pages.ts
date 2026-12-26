// The pages this host serves, in the index's order: the entries of DemoPageList.cs that the Script Core
// draws so far. A page joins as the core comes to draw what it shows (ADR-0350 section 4).

/** One demo page: where it is, what it is called, and what it is for. */
export interface DemoPage {
    readonly route: string;
    readonly title: string;
    readonly group: string;
    readonly description: string;
}

export const demoPages: readonly DemoPage[] = Object.freeze([
    {
        route: 'virtual', title: 'Virtualised', group: 'Rows and data',
        description: '100,000 rows the grid never holds: Range Requests, Placeholders and a Consumer that answers late (ADR-0001, ADR-0004).',
    },
    {
        route: 'fetch', title: 'Fetching source', group: 'Rows and data',
        description: 'GridSource.fetch over a slow server: only the range you land on is painted, stale answers are discarded (ADR-0025).',
    },
    {
        route: 'grid-live-local', title: 'Live grid in process', group: 'Rows and data',
        description: 'A million trades held in this process through GridSource.from with a Row Key, amended by the page\'s own timer as Change Batches four times a second; the source gathers them, brings its result up to date from the rows that changed, and marks the cells whose values moved (ADR-0141).',
    },
    {
        route: 'wide', title: 'Wide', group: 'Rows and data',
        description: 'Rows and 100 columns virtualised on both axes, with pinned columns; compare with horizontal virtualisation off (ADR-0004).',
    },
    {
        route: 'pinned-rows', title: 'Pinned Rows', group: 'Rows and data',
        description: 'The result\'s first rows held under the header and its last rows, a totals line the source puts after the result, held at the bottom edge while the rest scroll between them (ADR-0600).',
    },
    {
        route: 'computed-columns', title: 'Computed columns', group: 'Rows and data',
        description: 'A column a user computes from the others by a formula, added, changed and removed from the column menu; the grid reports it and the page holds it (ADR-0894).',
    },
    {
        route: 'row-heights', title: 'Row heights', group: 'Rows and data',
        description: 'Four hundred thousand lines from 12.5 to 300 pixels tall, their heights named by the source and added up by the grid to place the rows, the Selection and the scroll bar (ADR-0870).',
    },
    {
        route: 'wrapped-text', title: 'Wrapped text', group: 'Rows and data',
        description: 'Two thousand reviews whose notes wrap in their column, English and Japanese, each row as tall as its text takes; the grid breaks the lines itself and the source answers the heights (ADR-0872).',
    },
    {
        route: 'repeated-values', title: 'Repeated values', group: 'Rows and data',
        description: 'Twelve hundred positions by desk and book, each name shown once for the rows that hold it and in sight wherever they are scrolled; every row keeps its own value (ADR-0878).',
    },
    {
        route: 'row-groups', title: 'Row groups', group: 'Rows and data',
        description: 'Rows the source gathers by desk and book, with a subtotal after each desk. The grid draws a row\'s toggle and says what was asked; the page\'s source opens and closes (ADR-0710).',
    },
    {
        route: 'row-panels', title: 'Row Panels', group: 'Rows and data',
        description: 'Ten thousand orders with room under each row for what belongs to it: a form, or its fills in a grid of their own. The source says which are open and how tall (ADR-0876).',
    },
    {
        route: 'features', title: 'Features', group: 'Interaction',
        description: 'Sorting, the Selection, copying and Header Groups on one page; editing, paste and filtering, with the status lines that report them, join as the Script Core comes to them.',
    },
    {
        route: 'editable-rows', title: 'Cells a row decides', group: 'Interaction',
        description: 'Columns whose Editable asks the row: a blank line takes typing in one column, a record in the others, and a write that covers a cell whose row answers no is refused whole (ADR-0520).',
    },
    {
        route: 'search', title: 'Search', group: 'Interaction',
        description: 'One field above the header narrows the rows to those that hold every word typed, in any column shown (ADR-0852).',
    },
    {
        route: 'column-editors', title: 'Column editors', group: 'Interaction',
        description: 'Columns that say how their cells are written: a list to choose from, a list each row decides, a number with bounds and a step, and a checkbox (ADR-0850).',
    },
    {
        route: 'undo', title: 'Undo', group: 'Interaction',
        description: 'An undo stack over live lines: Ctrl+Z takes one edit back, selects its cell and brings it into view; a cell written in since is named and left, and a step a server holds is waited for (ADR-0790).',
    },
    {
        route: 'undo-server', title: 'Undo over a server', group: 'Interaction',
        description: 'A quantity typed in moves its line to where it belongs in a server\'s order, and Ctrl+Z and Ctrl+Y bring the grid to where the server says the line went, thousands of rows away (ADR-0790).',
    },
    {
        route: 'group-toggle', title: 'Header Groups that open and close', group: 'Interaction',
        description: 'A Header Group\'s toggle and Alt+Shift+Up/Down ask the page to show or hide its columns, and a closed group\'s Hidden Mark says what they hold (ADR-0400).',
    },
    {
        route: 'cells', title: 'Cells and rows', group: 'Cells and rows',
        description: 'Cell State, Row Kind, Template Columns and Action Columns — what the value alone cannot say (ADR-0006, ADR-0020, ADR-0024).',
    },
    {
        route: 'stripes', title: 'Row Stripes', group: 'Cells and rows',
        description: 'Stripes decided from each row\'s position in the whole result, so they stay with the row as it scrolls (ADR-0038).',
    },
    {
        route: 'tones', title: 'Tone and Cell State', group: 'Cells and rows',
        description: 'A tone rule\'s gains and losses in a theme\'s colours, and a Cell State that outranks them on the same cell (ADR-0006, ADR-0029).',
    },
    {
        route: 'appearance', title: 'Cell appearance', group: 'Cells and rows',
        description: 'A per-cell Font, Fill and Borders as Excel paints them; bold judged by bold widths, italic never cut (ADR-0050, ADR-0071).',
    },
    {
        route: 'sizing', title: 'Sizing', group: 'Layout',
        description: 'Column width gestures and a box that narrows until pinning is suspended (ADR-0016, ADR-0045).',
    },
    {
        route: 'stretch', title: 'Stretch', group: 'Layout',
        description: 'A Viewport that takes its parent\'s box: a sized box, the rest of a flex column, a box that follows the window, and a parent with no height (ADR-0028).',
    },
    {
        route: 'density', title: 'Density', group: 'Layout',
        description: 'A density preset changed while the grid is on screen: rows, header band and Selection follow the resolved Grid Metrics together (ADR-0027, ADR-0028).',
    },
    {
        route: 'fonts', title: 'Fonts', group: 'Layout',
        description: 'Grids given a font: one whose size changes on screen, and a 12px grid beside a 16px one, each showing #### by the widths of the font it paints, measured once per font (ADR-0630).',
    },
    {
        route: 'header-display', title: 'Header display', group: 'Layout',
        description: 'The header\'s standard and compact displays over the same rows: the same declared widths under either, and Auto widths in each, so what a compact header gives back is read from the columns (ADR-0500).',
    },
    {
        route: 'mantine', title: 'Mantine Wrapper', group: 'Layout',
        description: 'ExGrid inside @ex-grid/mantine\'s Paper under a MantineProvider: Mantine\'s components in the Chrome slots, the theme\'s colours in both schemes, and the Density picking the components\' size (ADR-0390).',
    },
    {
        route: 'mui', title: 'MUI Wrapper', group: 'Layout',
        description: 'ExGrid inside @ex-grid/mui\'s Paper under a ThemeProvider whose theme has CSS variables: MUI\'s components in the Chrome slots, the theme\'s colours in both schemes, and the Density picking the components\' size (ADR-0390).',
    },
    {
        route: 'lifecycle', title: 'Lifecycle', group: 'Layout',
        description: 'Mount and dispose a grid repeatedly; nothing it attached stays behind (ADR-0018, ADR-0021).',
    },
    {
        route: 'popout', title: 'A window the page opened', group: 'Layout',
        description: 'A grid drawn through a portal in a second window this page opened, told that window\'s Device Pixel and not this one\'s; only this host has the page (ADR-0090).',
    },
    {
        route: 'marks', title: 'Row Marks', group: 'Cells and rows',
        description: 'A Mark Column over 1,000,000 fetched rows: mark all, marks that survive a filter, and an action over them (ADR-0043).',
    },
    {
        route: 'filter-panel', title: 'Filter panel', group: 'Interaction',
        description: 'The filter panel\'s value list, Blank entry, search, condition form and TooMany under the built-in Chrome, with the Filter it applied written out (ADR-0009, WR-1).',
    },
    {
        route: 'chart', title: 'Charts', group: 'ExChart',
        description: 'An exposure profile in two panels and a hazard curve drawn as steps: the tooltip lists every series at the pointer\'s date, the legend hides a series, a drag narrows the range, and Next run replaces the data keeping what the user changed (ADR-0252, ADR-0270 to ADR-0273).',
    },
    {
        route: 'chart-amounts', title: 'Amounts as bars', group: 'ExChart',
        description: 'Bars from zero: a desk\'s P&L beside its budget, a stack of both signs with a line at its total and one desk lacking a value, sixteen counterparties whose names stand at a slant, under bars and under lines (ADR-0754), and a swap\'s cash flows on their dates (ADR-0750).',
    },
    {
        route: 'chart-lying', title: 'Bars that lie across', group: 'ExChart',
        description: 'Positions that run down the side, each name whole beside its bar: under a line at their average, stacked, in plots side by side, and by strike with the puts and the calls back to back (ADR-0753, ADR-0955).',
    },
    {
        route: 'chart-walk', title: 'Changes that walk between totals', group: 'ExChart',
        description: 'What moved a value from one day to the next, each bar from where the last one ended: a closing value the steps do not come to, a firm\'s total the chart adds up, a step with no value, an axis away from zero and two books side by side (ADR-0751).',
    },
    {
        route: 'chart-groups', title: 'Names in groups', group: 'ExChart',
        description: 'Countries in their regions and months in quarters in years, each outer name said once under its own, upright, narrow and lying across (ADR-0755).',
    },
    {
        route: 'chart-select', title: 'Points chosen on a chart', group: 'ExChart',
        description: 'Forty bonds chosen by a click, by Ctrl+click and by a box drawn with Shift held or with Select points on, their identifiers said under the chart, desks whose selection goes with their names as new figures rank them again, and a heat map\'s cells (ADR-0935).',
    },
    {
        route: 'chart-profiles', title: 'Rows read on several columns', group: 'ExChart',
        description: 'Sixty trades on five measures at once, each a line across a scale for every measure or a dot in a scatter of every two, narrowed by a drag along one scale and then another, those left said under the chart (ADR-0949).',
    },
    {
        route: 'chart-flows', title: 'From one name to another', group: 'ExChart',
        description: 'A bank\'s year from its income to what is kept of it, and notional from region through product to desk, as bands each as wide as its value, with the flows chosen by a click on one of them or on a name they meet said under the chart.',
    },
    {
        route: 'chart-stages', title: 'What got as far as each step', group: 'ExChart',
        description: 'A quarter\'s requests for a quote and how many got as far as each step, a lane for each kind of client, as a funnel or a pyramid, down the page or across it.',
    },
    {
        route: 'chart-gauge', title: 'How much of its limit each desk uses', group: 'ExChart',
        description: 'What each desk has used of its limit, what it made or lost and one level on a scale of its own, a dial each or a ring of one, with those chosen by a click said under the chart.',
    },
    {
        route: 'chart-map', title: 'Names on a map', group: 'ExChart',
        description: 'How a holding changed by country as the colour of each, with what is held there as a disc on it, the change alone, and what each office around the globe sold at its place, with what a click chose said under the chart.',
    },
    {
        route: 'chart-motion', title: 'Values that change before the eyes', group: 'ExChart',
        description: 'Bars and a donut that go from one quarter\'s values to the other\'s, beside the same bars drawn at once, and a line of prices uncovered from its first day to its last as it is first drawn.',
    },
    {
        route: 'chart-tasks', title: 'Tasks from when to when', group: 'ExChart',
        description: 'A plan as bars from the first day of each step to its last, with how far each is, what it waits for and one that has no end yet, and a night\'s jobs by the clock, a row for each machine, with what a click chose and a drag narrowed to said under the chart.',
    },
    {
        route: 'chart-polar', title: 'Names around a middle', group: 'ExChart',
        description: 'Three funds rated by six criteria as the shapes of a radar chart, the orders of each hour of a day and the result of each month as bars around a middle, with what a click chose said under the chart.',
    },
    {
        route: 'chart-nodes', title: 'Names and what joins them', group: 'ExChart',
        description: 'Who reports to whom on a trading floor and who owns how much of whom, as trees of boxes, and who deals with whom in a market, as a network the chart places, with those chosen by a click on a name or on what joins two said under the chart.',
    },
    {
        route: 'chart-parts', title: 'Parts of a whole within one another', group: 'ExChart',
        description: 'A book\'s exposure by desk, product and holding, as rectangles within rectangles or as rings, in the desks\' colours or the day\'s P&L, with the holdings chosen by a click on one of them or on what they are in said under the chart.',
    },
    {
        route: 'chart-open', title: 'Bars that open', group: 'ExChart',
        description: 'The year\'s P&L by region, whose bars open into desks and then traders by a click, a second tap or Enter, with the names gone into above the plot as the way back, on a page of its own and on a Board, whose table follows (ADR-0937).',
    },
    {
        route: 'chart-sync', title: 'Charts read together', group: 'ExChart',
        description: 'A P&L by day and a volatility by week of different widths, read together: what is pointed at on one stands on the other at its date, and a range dragged on one narrows both, on a page of its own and on a Board (ADR-0932).',
    },
    {
        route: 'chart-zoom', title: 'Charts zoomed and moved', group: 'ExChart',
        description: 'Two years of prices, forty desks and a scatter, zoomed about the pointer by Ctrl with the wheel, by two fingers and by the plus and minus keys, and moved along by the names under them, on a page that a plain wheel still scrolls (ADR-0933).',
    },
    {
        route: 'chart-breaks', title: 'Axes that leave a stretch out', group: 'ExChart',
        description: 'Twelve desks of which one is two hundred times the others, a margin that spiked on two days and a stack of revenue, each with the empty stretch of its axis left out between torn edges, and what is left out said under the chart (ADR-0945).',
    },
    {
        route: 'chart-periods', title: 'Periods over a chart', group: 'ExChart',
        description: 'A fund\'s value over three years with buttons for its last month, three months, the year to date and so on, counted from the last day and moved on as a day is added, on a page of its own and on a Board that opens at the last month (ADR-0939).',
    },
    {
        route: 'chart-navigator', title: 'The whole under a chart', group: 'ExChart',
        description: 'Charts with everything drawn small under their plots and a frame round what is shown, which is dragged along it, stretched by its ends and stepped by the arrow keys: two desks over three years, forty books, candles, a scatter, and ticks read through a Chart Source for the range alone (ADR-0934).',
    },
    {
        route: 'chart-followed', title: 'One series among many', group: 'ExChart',
        description: 'Twelve desks whose lines cross, one of them picked out while the pointer is on its line, on its name in the legend or on its row in a table, and the same among stacked bars and the slices of a ring (ADR-0931).',
    },
    {
        route: 'chart-crosshair', title: 'Reading a level off the axes', group: 'ExChart',
        description: 'A price and a yield whose values at the pointer\'s height are written on both axes, with the date under them, and the same over a scatter, over bars that lie across, on a logarithmic axis and at a phone\'s width (ADR-0818).',
    },
    {
        route: 'chart-updates', title: 'Charts of a stream', group: 'ExChart',
        description: 'A price by the minute, today\'s candle, the P&L of eight desks and a scatter of trades, each handed only what came since: it is marked until the next tick, and a drag held while ten come a second goes on (ADR-0938).',
    },
    {
        route: 'chart-sketches', title: 'Drawing on a chart', group: 'ExChart',
        description: 'A price the user draws lines, levels, measures and notes on, whose list the page keeps and undoes, a note that goes with its desk as the ranking changes, and the same drawing shown to somebody who cannot change it (ADR-0942).',
    },
    {
        route: 'chart-bridge', title: 'Charting a selection', group: 'ExChart',
        description: 'A curve history charted from the grid\'s context menu: series in columns along the dates or in rows across the tenors, Add to chart, a refusal by name, a chart that keeps its rows through a recalculation and a deleted row, and a click that moves the grid\'s Focus (ADR-0258).',
    },
    {
        route: 'mantine-chart', title: 'Charts under Mantine', group: 'ExChart',
        description: '@ex-grid/chart-mantine: the Chart Dock beside a grid in @ex-grid/mantine\'s paper, opening each chart made from the selection as a Mantine tab, its toolbar and context menu in Mantine\'s components, and the theme\'s primary leading its series in both schemes (ADR-0258, ADR-0281, ADR-0390).',
    },
    {
        route: 'mui-chart', title: 'Charts under MUI', group: 'ExChart',
        description: '@ex-grid/chart-mui: the Chart Dock beside a grid in @ex-grid/mui\'s paper, opening each chart made from the selection as a MUI tab, its toolbar and context menu in MUI\'s components, and the theme\'s primary and secondary leading its series in both schemes (ADR-0258, ADR-0281, ADR-0390).',
    },
    {
        route: 'scatter', title: 'Scatter and fitted lines', group: 'ExChart',
        description: 'CDS spreads against leverage beside their grid, with the least-squares and the Theil–Sen line; Old Faithful; and PRML\'s polynomial curve fitting of degree 0, 1, 3 and 9. The nearest point\'s tooltip, a click to the row, a rectangle that narrows both axes, a logarithmic spread axis (ADR-0290, ADR-0291).',
    },
    {
        route: 'chart-spec', title: 'Charts from a Chart Spec', group: 'ExChart',
        description: 'An American put\'s 4-step lattice, as two tables a capability would return, drawn from the Chart Spec in the field: coloured by value, sized by the chance of reaching each node, its branches as edges; the tool\'s answer under the field, and a spec with numbers in it refused with its path and reason (ADR-0320, ADR-0321).',
    },
    {
        route: 'chart-candles', title: 'Candles and intervals', group: 'ExChart',
        description: 'Ten years of a synthetic index as candles with volume and a moving average: rising hollow and falling filled, merged into months to fit and back to days when narrowed, on calendar time or packed sessions, in three colour conventions; a yield curve with a Bid–Ask band and forecasts with 95% CI whiskers; strategies\' risk and return with intervals both ways (ADR-0300 to ADR-0304).',
    },
    {
        route: 'surface', title: '3D surface', group: 'ExChart',
        description: 'An FX volatility surface turned by dragging or with the arrow keys, zoomed and panned, read at the grid point nearest the pointer, sliced into a smile or a term structure by a click, with a hole drawn as a hole (ADR-0274).',
    },
    {
        route: 'pivot', title: 'Pivot', group: 'ExPivot',
        description: 'Excel\'s PivotTable drawn by ExGrid: Month as a part of the trade date, the Fields pane with drag and drop, saving the layout, and Excel\'s Japanese words (ADR-0059, ADR-0060, ADR-0061).',
    },
    {
        route: 'pivot-risk', title: 'Pivot risk', group: 'ExPivot',
        description: 'A rate-delta report by tenor: desks and curves in Rows, tenors in Columns, ordered ON to 30Y by the page\'s Order Key, with 18M and 1Y6M two Items side by side (ADR-0060).',
    },
    {
        route: 'pivot-chart', title: 'A pivot and its chart', group: 'ExPivot',
        description: 'The chart of the report beside it, bars side by side or on top of one another, following every change of the layout; a click on a bar opens the region it stands for in both, or closes a desk\'s region again (ADR-0752).',
    },
    {
        route: 'pivot-csv', title: 'Pivot over a CSV', group: 'ExPivot',
        description: 'A CSV read under a declared Schema, and an unknown file under a suggested one once you confirm it: choosing a file, progress, Cancel, a malformed row refused by name, then the pivot (ADR-0064).',
    },
    {
        route: 'pivot-db', title: 'Pivot over a database', group: 'ExPivot',
        description: 'The demo API server\'s SQLite trades two ways, side by side: read over Arrow into a Snapshot and pivoted here, and asked of the server\'s Pivot Source, which answers each question\'s Leaf Aggregates in SQL (ADR-0066, ADR-0069, ADR-0370).',
    },
    {
        route: 'pivot-live', title: 'Live pivots', group: 'ExPivot',
        description: 'Change Batches folded into the bundled source by the page\'s own timer, and a server whose data its live updates keep moving; changed values are marked in both, and a server cut off leaves a Stale Report (ADR-0067, ADR-0068).',
    },
    {
        route: 'pivot-mantine', title: 'Pivot under Mantine', group: 'ExPivot',
        description: '@ex-grid/pivot-mantine: the trades pivoted in Mantine\'s Paper, the Field List, the Pivot Toolbar, its menus and panels and Show Details\' tabs and dialog in Mantine\'s components, and the theme\'s colours in both schemes (ADR-0390).',
    },
    {
        route: 'pivot-mui', title: 'Pivot under MUI', group: 'ExPivot',
        description: '@ex-grid/pivot-mui: the trades pivoted in MUI\'s Paper, the Field List, the Pivot Toolbar, its menus and panels and Show Details\' tabs and dialog in MUI\'s components, and the theme\'s colours in both schemes (ADR-0390).',
    },
    {
        route: 'sheet', title: 'Sheet', group: 'ExSheet',
        description: 'ExSheet drawn by ExGrid beside a grid of the positions it reads as a Linked Table: Formulas, editing, paste, the formatting keys, the Sheet Toolbar, Format Cells and Pointing, with ?lang=ja for the Sheet\'s Japanese (ADR-0046, ADR-0049, ADR-0058, ADR-0370).',
    },
    {
        route: 'sheets', title: 'Two sheets', group: 'ExSheet',
        description: 'Two ExSheets on one page, each with its own Sheet, undo stack, Formula Bar and Pointing Scope (ADR-0018, ADR-0048, ADR-0058).',
    },
    {
        route: 'workbook', title: 'Workbook', group: 'ExSheet',
        description: 'One ExSheet holding a Workbook of two Sheets behind Sheet Tabs, each keeping its own Selection and scroll position (ADR-0331).',
    },
    {
        route: 'pointing', title: 'Pointing', group: 'ExSheet',
        description: 'The arrow keys pointing inside the positions grid while a Formula is typed in the Sheet beside it (ADR-0058).',
    },
    {
        route: 'xlsx', title: 'Open and save .xlsx', group: 'ExSheet',
        description: 'One ExSheet opening a workbook from an .xlsx and saving it to one through @ex-grid/sheet-xlsx, each at its place in the Input Order (ADR-0330).',
    },
    {
        route: 'chart-showcase/exposure', title: 'Exposure profile showcase', group: 'ExChart',
        description: 'The Docs Site\'s Exposure profile Showcase: a netting set\'s EPE, ENE, CVA and PFE before and after a trade, charted from the grid\'s selection into tabs, CVA per year over its buckets, and a recalculation the charts follow (ADR-0280).',
    },
    {
        route: 'chart-showcase/cds-spread', title: 'CDS spread vs leverage showcase', group: 'ExChart',
        description: 'The Docs Site\'s CDS spread vs leverage Showcase: two hundred names in a grid beside their scatter, the least-squares and the Theil–Sen line with their coefficients in the Notes, a logarithmic spread switched in the bar, a rectangle that narrows both axes and a click to the row (ADR-0280, ADR-0290, ADR-0291).',
    },
    {
        route: 'chart-showcase/fx-volatility', title: 'FX volatility showcase', group: 'ExChart',
        description: 'The Docs Site\'s FX volatility Showcase: EURUSD quotes beside the 3D surface made from them, missing quotes filled by the page\'s spline and said so, sliced by a click and saved as SVG or PNG, with the term structure, the smile and the deposits and forwards switched in the bar (ADR-0280).',
    },
    {
        route: 'chart-showcase/equity-index', title: 'Equity index showcase', group: 'ExChart',
        description: 'The Docs Site\'s Equity index daily bars Showcase: ten years of an index beside its candles, volume and 25-day average, merged into months and back to days, packed or on calendar time, in three colour conventions, a click to the row, and a Bid–Ask band and 95% CI whiskers in a second view (ADR-0280, ADR-0300 to ADR-0304).',
    },
    {
        route: 'chart-showcase/binomial-lattice', title: 'Binomial lattice showcase', group: 'ExChart',
        description: 'The Docs Site\'s Binomial lattice Showcase: an option priced on a CRR lattice, its nodes in a grid and on a chart coloured by value with early exercise ringed, the lattice price by N against Black–Scholes, and a light/dark switch in the bar (ADR-0280).',
    },
    {
        route: 'chart-showcase/curves', title: 'Curves showcase', group: 'ExChart',
        description: 'The Docs Site\'s Curves Showcase: a CDS curve with its hazard rates as steps, CDS curves charted from rows across tenors, and a rate curve with its interpolation named, switched in the bar (ADR-0280).',
    },
    {
        route: 'board', title: 'A Board', group: 'ExBoard',
        description: 'A Board read from JSON: a blotter, a pivot by trader and a chart by day over one checked input, and a limits grid over a second; the blotter\'s selected rows narrow the other three by desk, and a dropped selection restores them (ADR-0340).',
    },
    {
        route: 'board-figures', title: 'Figures on a Board', group: 'ExBoard',
        description: 'Three Figure Views in a row over a pivot: a long loss beside its budget with the line of its months, a share and a count, in a box as wide as the address says (ADR-0760).',
    },
    {
        route: 'board-groups', title: 'Groups on a Board', group: 'ExBoard',
        description: 'A Board\'s grid gathered by desk and trader, each group and the grand total with its figures; a selected group narrows the list beside it, whose last row totals what is left (ADR-0801).',
    },
    {
        route: 'board-computed', title: 'Computed columns on a Board', group: 'ExBoard',
        description: 'A Board whose input computes a variance and a margin from its own columns, read by a grid, a pivot, a chart and two figures; a month with no budget and one with no revenue have no answer, and are Blank in each (ADR-0802).',
    },
    {
        route: 'board-entry', title: 'Columns to fill in on a Board', group: 'ExBoard',
        description: 'A Board whose user fills in columns the data does not have: a decision out of three, an amount that starts as the data\'s, a date and a note, which the pivot and the total under the grid follow and a press hands on (ADR-0806).',
    },
    {
        route: 'board-asked', title: 'A column an AI fills in on a Board', group: 'ExBoard',
        description: 'A Board one of whose columns an AI fills in, row by row, a batch at a time once the user asks for it: each value marked as the AI\'s, kept in the Board Diff, and typed over by the user (ADR-0893).',
    },
    {
        route: 'board-sheet', title: 'A sheet on a Board', group: 'ExBoard',
        description: 'A sheet written in a Board\'s JSON, as an AI writes it: Excel\'s Formulas over the Board\'s input beside the grid of its rows, whose selection narrows what they sum; its cells are the user\'s to change (ADR-0800).',
    },
    {
        route: 'board-click', title: 'A Board narrowed from its charts', group: 'ExBoard',
        description: 'Bars by desk, a stack a month and a histogram over the trades beneath: a click on a bar, or a box over a few, narrows the views its link reaches to the rows it was read from (ADR-0936).',
    },
    {
        route: 'board-trend', title: 'A trend beside each number on a Board', group: 'ExBoard',
        description: 'A small line, or small columns, beside each group\'s figure and the grand total by month, and beside a client\'s from its own columns (ADR-0958).',
    },
]);
