import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { muiChartChrome } from '@ex-grid/chart-mui';
import { muiChrome } from '@ex-grid/mui';
import { muiPivotChrome } from '@ex-grid/pivot-mui';
import { Paper } from '@mui/material';
import { slicerBoard, slicerData } from './SlicerBoard';

// ExBoard has no Wrapper: each kind of view takes its product's MUI Chrome, made once, outside the component.
const chrome: ExBoardChrome = { grid: muiChrome, pivot: muiPivotChrome, chart: muiChartChrome };

export default function SlicerBoardMui(): ReactElement {
    return (
        <Paper variant="outlined" className="mui-ex-grid mui-ex-pivot mui-ex-chart">
            <ExBoard board={slicerBoard} data={slicerData} width={900} temporal={Temporal} chrome={chrome} />
        </Paper>
    );
}
