import { useState, type ReactElement } from 'react';
import { Button, ButtonGroup, Stack, Typography } from '@mui/material';
import { MuiExGrid } from '@ex-grid/mui';
import { columns, heights, largeHeight, setLargeHeight, source } from './OwnRowHeightsParts';

// Three thousand positions, where one of 75,000 or more has a row of its own height (ADR-0870). The grid places every row,
// the selection and the scroll bar by the heights the source answers, and measures none.
export default function OwnRowHeightsMui(): ReactElement {
    const [height, setHeight] = useState(largeHeight);
    const choose = (heightPx: number): void => {
        setLargeHeight(heightPx);
        setHeight(heightPx);
    };
    return (
        <>
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 1.5 }}>
                <Typography variant="body2">Height of a large position</Typography>
                <ButtonGroup size="small" variant="outlined">
                    {heights.map(px => (
                        <Button key={px} variant={px === height ? 'contained' : 'outlined'} aria-pressed={px === height}
                            onClick={() => { choose(px); }} sx={{ textTransform: 'none' }}>{px} px</Button>
                    ))}
                </ButtonGroup>
            </Stack>
            <MuiExGrid source={source} columns={columns} viewportHeight={360} viewportWidth="stretch" />
        </>
    );
}
