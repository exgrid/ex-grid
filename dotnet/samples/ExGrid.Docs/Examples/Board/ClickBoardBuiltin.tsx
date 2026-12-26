import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard } from '@ex-grid/board-react';
import { clickBoard, clickBoardData } from './ClickBoard';

export default function ClickBoardBuiltin(): ReactElement {
    return <ExBoard board={clickBoard} data={clickBoardData} width={900} temporal={Temporal} />;
}
