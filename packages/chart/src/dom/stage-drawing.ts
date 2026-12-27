// Stages, drawn (ADR-0952): a series' bars in one path and the pale shapes between them in another, and what is written over them. The DOM grows with the names and
// the values there is room for, and not with the series' points (CH-3).
import type { Box } from '../metrics';
import { elementAt } from '../must';
import type { SeriesPiece } from '../scene';
import { stageScene } from '../scenes/stages';
import type { ChosenPoints } from '../selected-points';
import type { PlacedStage, PlacedStages, StageCorner, StageText } from '../placed-stages';
import { legendMarkup } from './chart-drawing';
import { placedIn, seriesIn, type OwnDrawing } from './own-drawing';
import { element, escapeText, lookClasses, n } from './svg-markup';

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

const barOutline = (bar: Box | null): string => (bar === null ? '' : `M${n(bar.x)},${n(bar.y)}H${n(bar.x + bar.width)}V${n(bar.y + bar.height)}H${n(bar.x)}Z`);

const joinOutline = (corners: readonly StageCorner[]): string => (corners.length === 0 ? '' : `M${corners.map(({ x, y }) => `${n(x)},${n(y)}`).join('L')}Z`);

/** The bars of a series, or of its `stages` alone, with the shapes that lead to them. */
export const stagesMarkup = (piece: SeriesPiece, stages: readonly PlacedStage[]): string => element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}`], ['data-series', piece.id]],
    path('ex-chart-stage-join', stages.map(s => joinOutline(s.join)).join('')) + path('ex-chart-stage-bar', stages.map(s => barOutline(s.bar)).join('')));

const written = ({ text, x, y, anchor, says }: StageText): string =>
    element('text', [['class', `ex-chart-stage-${says}`], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor]], escapeText(text));

/** The names of the stages, and each one's value and its share of the stage before. */
export const stageLabelsMarkup = ({ names, stages }: PlacedStages): string =>
    element('g', [['class', 'ex-chart-stage-labels']], [...names, ...stages.flatMap(s => s.texts)].map(written).join(''));

/** The outline of the bar pointed at, over all the others, on a halo of the background. */
export function stageGuideMarkup({ stages }: PlacedStages, index: number): string {
    const d = barOutline(elementAt(stages, index).bar);
    return path('ex-chart-cell-over ex-chart-cell-over-halo', d) + path('ex-chart-cell-over', d);
}

/** The bars chosen, drawn again over the others, which the stylesheet pales (ADR-0935); the shapes between them stay pale, being of two stages. */
export function stagesChosenMarkup({ stages }: PlacedStages, series: readonly SeriesPiece[], chosen: ChosenPoints): string {
    const drawn = series.map(piece => {
        const points = chosen.get(piece.id);
        const own = points === undefined ? [] : stages.filter(({ seriesId, point }) => seriesId === piece.id && points.has(point)).map(s => ({ ...s, join: [] }));
        return own.length === 0 ? '' : stagesMarkup(piece, own);
    }).join('');
    return drawn === '' ? '' : element('g', [['class', 'ex-chart-selected']], drawn);
}

/** Stages one after another (ADR-0952). */
export const drawing: OwnDrawing = {
    scene: stageScene,
    parts: (scene, lineHeight) => {
        const stages = placedIn(scene, 'stages');
        return scene.panels.flatMap(({ name, series, legend }) => [
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: stagesMarkup(piece, stages.stages.filter(stage => stage.seriesId === piece.id)) })),
            { key: `names:${name}`, markup: stageLabelsMarkup(stages) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ]);
    },
    chosen: (scene, points) => stagesChosenMarkup(placedIn(scene, 'stages'), seriesIn(scene), points),
    guide: (scene, index) => stageGuideMarkup(placedIn(scene, 'stages'), index),
};
