// What draws a 3D surface, as a part that comes when one is first asked for (ADR-1024): for ExChart's Blazor script, which draws charts and surfaces both. An npm page that
// draws a surface names `createSurface`, and has it in its own script.
import { chartWord, chartWordIds } from './chart-words';
import { LatePart, reasonOf } from './late-part';

export type { LatePart } from './late-part';
export type { SurfaceElement } from './surface-element';

/** What draws a 3D surface. */
export const surfaces = new LatePart(() => import('./surface-element'));

/** What is said where a part did not come, as a chart says it. */
export const saidOfPart = (error: unknown): string => chartWord(chartWordIds.partNotLoaded, undefined, reasonOf(error));
