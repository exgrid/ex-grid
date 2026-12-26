import type { ReactElement } from 'react';
import { Anchor, Button, Code, FileButton, Group, List, Text } from '@mantine/core';
import { MantineExSheet } from '@ex-grid/sheet-mantine';
import { csvFiles } from './CsvFiles';
import { culture, useCsvSheet } from './useCsvSheet';

// Under a MantineProvider, with @mantine/core/styles.css, @ex-grid/mantine/styles.css and
// @ex-grid/sheet-mantine/styles.css loaded.
export default function CsvOpenSaveMantine(): ReactElement {
    const { sheet, document, setDocument, said, kept, saved, open, save } = useCsvSheet();
    return (
        <>
            <Group mb="xs">
                {csvFiles.map(file => <Button key={file.name} size="xs" variant="default" onClick={() => { void open(file); }}>Open {file.name}</Button>)}
                <FileButton accept=".csv,.tsv,.txt" onChange={file => { if (file !== null) void open(file); }}>
                    {props => <Button {...props} size="xs" variant="default">Your own</Button>}
                </FileButton>
                <Button size="xs" onClick={() => { void save(); }}>Save as .csv</Button>
                <Text role="status" size="sm">{said}</Text>
            </Group>
            {kept.length > 0 && <List size="sm" mb="xs">{kept.map(line => <List.Item key={line}>{line}</List.Item>)}</List>}
            <MantineExSheet withBorder ref={sheet} document={document} onWorkbookChanged={setDocument} locale={culture} viewportHeight={220} viewportWidth="stretch" />
            {saved !== undefined && (
                <>
                    <Text size="sm" my="xs"><Anchor href={saved.link} download={saved.name}>Download {saved.name}</Anchor> It begins:</Text>
                    <Code block>{saved.firstLines}</Code>
                </>
            )}
        </>
    );
}
