import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard } from '@ex-grid/board-react';
import { slicerBoard, slicerData } from './SlicerBoard';

export default function SlicerBoardBuiltin(): ReactElement {
    return <ExBoard board={slicerBoard} data={slicerData} width={900} temporal={Temporal} />;
}
