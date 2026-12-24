import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard } from '@ex-grid/board-react';
import { openingBoard, openingBoardData } from './OpeningBoard';

export default function OpeningBoardBuiltin(): ReactElement {
    return <ExBoard board={openingBoard} data={openingBoardData} width={900} temporal={Temporal} />;
}
