// The React DemoHost (ADR-0350 sections 4 and 13): the Script Core under React, serving the Blazor hosts'
// page catalogue at the same paths, so layer 3 drives all three alike.
import { StrictMode, useEffect, useState, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../dotnet/samples/ExGrid.DemoPages/wwwroot/app.css';
import '../../../dotnet/src/ExGrid/wwwroot/ex-grid.min.css';
import '../../../dotnet/src/ExChart/wwwroot/ex-chart.min.css';
import '../../../dotnet/src/ExPivot/wwwroot/ex-pivot.min.css';
import '../../../dotnet/src/ExSheet/wwwroot/ex-sheet.min.css';
import { Appearance } from './pages/appearance';
import { Board } from './pages/board';
import { BoardComputed } from './pages/board-computed';
import { BoardFigures } from './pages/board-figures';
import { BoardAsked } from './pages/board-asked';
import { BoardEntry } from './pages/board-entry';
import { BoardGroups } from './pages/board-groups';
import { BoardSheet } from './pages/board-sheet';
import { BoardClick } from './pages/board-click';
import { BoardTrend } from './pages/board-trend';
import { Cells } from './pages/cells';
import { Chart } from './pages/chart';
import { ChartAmounts } from './pages/chart-amounts';
import { ChartLying } from './pages/chart-lying';
import { ChartWalk } from './pages/chart-walk';
import { ChartGauge } from './pages/chart-gauge';
import { ChartMap } from './pages/chart-map';
import { ChartPolar } from './pages/chart-polar';
import { ChartMotionPage } from './pages/chart-motion';
import { ChartTasks } from './pages/chart-tasks';
import { ChartGroups } from './pages/chart-groups';
import { ChartBridge } from './pages/chart-bridge';
import { ChartCandles } from './pages/chart-candles';
import { ChartOpen } from './pages/chart-open';
import { ChartSyncPage } from './pages/chart-sync';
import { ChartCrosshair } from './pages/chart-crosshair';
import { ChartUpdatesPage } from './pages/chart-updates';
import { ChartSketches } from './pages/chart-sketches';
import { ChartFollowed } from './pages/chart-followed';
import { ChartNavigatorPage } from './pages/chart-navigator';
import { ChartPeriodsPage } from './pages/chart-periods';
import { ChartBreaks } from './pages/chart-breaks';
import { ChartZoomPage } from './pages/chart-zoom';
import { ChartFlows } from './pages/chart-flows';
import { ChartStages } from './pages/chart-stages';
import { ChartNodes } from './pages/chart-nodes';
import { ChartParts } from './pages/chart-parts';
import { ChartProfiles } from './pages/chart-profiles';
import { ChartSelect } from './pages/chart-select';
import { ChartSpecPage } from './pages/chart-spec';
import { Density } from './pages/density';
import { Fonts } from './pages/fonts';
import { HeaderDisplay } from './pages/header-display';
import { ColumnEditors } from './pages/column-editors';
import { Search } from './pages/search';
import { EditableRows } from './pages/editable-rows';
import { ComputedColumnsPage } from './pages/computed-columns';
import { PinnedRows } from './pages/pinned-rows';
import { RowHeightsPage } from './pages/row-heights';
import { WrappedTextPage } from './pages/wrapped-text';
import { RepeatedValuesPage } from './pages/repeated-values';
import { RowGroupsPage } from './pages/row-groups';
import { RowPanelsPage } from './pages/row-panels';
import { Features } from './pages/features';
import { GroupToggle } from './pages/group-toggle';
import { Fetch } from './pages/fetch';
import { GridLiveLocal } from './pages/grid-live-local';
import { FilterPanel } from './pages/filter-panel';
import { Home } from './pages/home';
import { Lifecycle } from './pages/lifecycle';
import { MantineDemo } from './pages/mantine';
import { MantineChartDemo } from './pages/mantine-chart';
import { MuiDemo } from './pages/mui';
import { MuiChartDemo } from './pages/mui-chart';
import { Scatter } from './pages/scatter';
import { Surface } from './pages/surface';
import { Pivot } from './pages/pivot';
import { PivotChartPage } from './pages/pivot-chart';
import { PivotCsv } from './pages/pivot-csv';
import { PivotDb } from './pages/pivot-db';
import { PivotLive } from './pages/pivot-live';
import { PivotMantineDemo } from './pages/pivot-mantine';
import { PivotMuiDemo } from './pages/pivot-mui';
import { PivotRisk } from './pages/pivot-risk';
import { PointingDemo } from './pages/pointing';
import { Popout } from './pages/popout';
import { SheetDemo } from './pages/sheet';
import { SheetsDemo } from './pages/sheets';
import { WorkbookDemo } from './pages/workbook';
import { XlsxDemo } from './pages/xlsx';
import { Sizing } from './pages/sizing';
import { Stretch } from './pages/stretch';
import { Stripes } from './pages/stripes';
import { Undo } from './pages/undo';
import { UndoServer } from './pages/undo-server';
import { Tones } from './pages/tones';
import { Marks } from './pages/marks';
import { Virtual } from './pages/virtual';
import { Wide } from './pages/wide';
import { navigateTo, Router } from './router';
import { BinomialLatticeShowcase } from './showcases/binomial-lattice';
import { CdsSpreadShowcase } from './showcases/cds-spread';
import { CurvesShowcase } from './showcases/curves';
import { EquityIndexShowcase } from './showcases/equity-index';
import { ExposureShowcase } from './showcases/exposure';
import { FxVolatilityShowcase } from './showcases/fx-volatility';

declare global {
    interface Window {
        /** How layer 3 moves the app to another page without a load. */
        exDemo: { readonly navigateTo: (href: string) => void };
    }
}

window.exDemo = Object.freeze({ navigateTo });

const pages = { '': Home, virtual: Virtual, wide: Wide, fetch: Fetch, 'grid-live-local': GridLiveLocal, features: Features, 'editable-rows': EditableRows, 'column-editors': ColumnEditors, search: Search, undo: Undo, 'undo-server': UndoServer, 'pinned-rows': PinnedRows, 'computed-columns': ComputedColumnsPage, 'row-groups': RowGroupsPage, 'group-toggle': GroupToggle, 'filter-panel': FilterPanel, cells: Cells, chart: Chart, 'chart-amounts': ChartAmounts, 'chart-lying': ChartLying, 'chart-walk': ChartWalk, 'chart-groups': ChartGroups, 'chart-select': ChartSelect, 'chart-open': ChartOpen, 'chart-sync': ChartSyncPage, 'chart-zoom': ChartZoomPage, 'chart-breaks': ChartBreaks, 'chart-periods': ChartPeriodsPage, 'chart-navigator': ChartNavigatorPage, 'chart-followed': ChartFollowed, 'chart-crosshair': ChartCrosshair, 'chart-updates': ChartUpdatesPage, 'chart-sketches': ChartSketches, 'chart-bridge': ChartBridge, 'chart-candles': ChartCandles, scatter: Scatter, 'chart-spec': ChartSpecPage, surface: Surface,
    'row-heights': RowHeightsPage, 'wrapped-text': WrappedTextPage, 'row-panels': RowPanelsPage, 'repeated-values': RepeatedValuesPage,
    'chart-profiles': ChartProfiles,
    'chart-parts': ChartParts,
    'chart-flows': ChartFlows,
    'chart-stages': ChartStages,
    'chart-gauge': ChartGauge,
    'chart-map': ChartMap,
    'chart-polar': ChartPolar,
    'chart-motion': ChartMotionPage,
    'chart-tasks': ChartTasks,
    'chart-nodes': ChartNodes,
    'chart-showcase/exposure': ExposureShowcase, 'chart-showcase/cds-spread': CdsSpreadShowcase,
    'chart-showcase/fx-volatility': FxVolatilityShowcase, 'chart-showcase/equity-index': EquityIndexShowcase,
    'chart-showcase/binomial-lattice': BinomialLatticeShowcase, 'chart-showcase/curves': CurvesShowcase,
    pivot: Pivot, 'pivot-chart': PivotChartPage,
    'pivot-risk': PivotRisk,
    'pivot-db': PivotDb,
    'pivot-csv': PivotCsv,
    'pivot-live': PivotLive,
    'pivot-mantine': PivotMantineDemo,
    'pivot-mui': PivotMuiDemo,
    sheet: SheetDemo,
    sheets: SheetsDemo,
    workbook: WorkbookDemo,
    pointing: PointingDemo,
    xlsx: XlsxDemo,
    marks: Marks,
    stripes: Stripes,
    tones: Tones,
    appearance: Appearance,
    density: Density,
    fonts: Fonts,
    'header-display': HeaderDisplay,
    lifecycle: Lifecycle,
    popout: Popout,
    stretch: Stretch,
    sizing: Sizing,
    board: Board,
    'board-computed': BoardComputed,
    'board-figures': BoardFigures,
    'board-groups': BoardGroups,
    'board-entry': BoardEntry,
    'board-asked': BoardAsked,
    'board-sheet': BoardSheet,
    'board-click': BoardClick,
    'board-trend': BoardTrend,
    mantine: MantineDemo,
    'mantine-chart': MantineChartDemo,
    mui: MuiDemo,
    'mui-chart': MuiChartDemo,
};

/** Present once the page handles events, as Routes.razor's marker is: at once under React. */
function Interactive(): ReactElement | null {
    const [interactive, setInteractive] = useState(false);
    useEffect(() => { setInteractive(true); }, []);
    return interactive ? <span id="demo-interactive" hidden /> : null;
}

const app = document.getElementById('app');
if (app === null) throw new Error('index.html has no #app to mount the host in.');
createRoot(app).render(
    <StrictMode>
        <Router pages={pages} />
        <Interactive />
    </StrictMode>,
);
