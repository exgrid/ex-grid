import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard, type ExBoardChrome } from '@ex-grid/board-react';
import { mantineChartChrome } from '@ex-grid/chart-mantine';
import { mantineChrome } from '@ex-grid/mantine';
import { mantinePivotChrome } from '@ex-grid/pivot-mantine';
import { Paper } from '@mantine/core';
import { slicerBoard, slicerData } from './SlicerBoard';

// ExBoard has no Wrapper: each kind of view takes its product's Mantine Chrome, made once, outside the component.
const chrome: ExBoardChrome = { grid: mantineChrome, pivot: mantinePivotChrome, chart: mantineChartChrome };

export default function SlicerBoardMantine(): ReactElement {
    return (
        <Paper className="mantine-ex-grid mantine-ex-pivot mantine-ex-chart">
            <ExBoard board={slicerBoard} data={slicerData} width={900} temporal={Temporal} chrome={chrome} />
        </Paper>
    );
}
