// The late parts of a chart (ADR-1024), for a test: every one of them taken, so that what the test makes is drawn at once.
import type { ChartDefinition } from '../src/definition';
import { ownDrawings, savers, sketchPads } from '../src/dom/late-parts';
import type { OwnDrawing } from '../src/dom/own-drawing';
import { defined } from '../src/must';
import { plotKindOf } from '../src/scene';

/** Every part, come. */
export async function takeAllParts(): Promise<void> {
    await Promise.all([...Object.values(ownDrawings), sketchPads, savers].map(part => part.take()));
}

/** What draws a chart whose plot is its kind's own, which must have come; `undefined` for any other chart. */
export function ownDrawingOf(definition: ChartDefinition): OwnDrawing | undefined {
    const kind = plotKindOf(definition);
    return kind === undefined ? undefined : defined(ownDrawings[kind].held, `what draws ${kind}`);
}
