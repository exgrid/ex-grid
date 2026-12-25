import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { ExBoard } from '@ex-grid/board-react';
import { syncedBoard, syncedBoardData } from './SyncedBoard';

export default function SyncedBoardBuiltin(): ReactElement {
    return <ExBoard board={syncedBoard} data={syncedBoardData} width={900} temporal={Temporal} />;
}
