import type { ReactElement } from 'react';
import { Temporal } from 'temporal-polyfill';
import { Button, FileButton, Group, Text } from '@mantine/core';
import { MantineExGrid } from '@ex-grid/mantine';
import { accepted, files } from './DataFiles';
import { useDataFile } from './useDataFile';

export default function OpenDataFileMantine(): ReactElement {
    const { opened, open } = useDataFile();
    const { grid, status } = opened;
    return (
        <>
            <Group mb="xs">
                {files.map(file => <Button key={file.name} size="xs" variant="default" title={file.writtenBy} onClick={() => { void open(file); }}>{file.name}</Button>)}
                <FileButton accept={accepted} onChange={file => { if (file !== null) void open(file); }}>
                    {props => <Button {...props} size="xs">Your own</Button>}
                </FileButton>
            </Group>
            <Text role="status" size="sm" mb="xs">{status}</Text>
            {grid !== undefined && (
                <MantineExGrid withBorder source={grid.source} columns={grid.columns} temporal={Temporal} viewportHeight={280} viewportWidth="stretch" />
            )}
        </>
    );
}
