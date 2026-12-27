// The scene of any chart, at once (ADR-1024): with what lays out every kind, for a caller that hands a definition in and reads the scene in the same turn. What `createChart`
// draws loads a kind when a chart first is of it, and so nothing `createChart` reaches may import this module.
import type { ChartDefinition } from './definition';
import type { ChartMetrics } from './metrics';
import { layScene, plotKindOf, type ChartScene, type OwnScene, type PlotKind, type SceneOptions } from './scene';
import { flowScene } from './scenes/flows';
import { gaugeScene } from './scenes/gauge';
import { mapScene } from './scenes/map';
import { nodeScene } from './scenes/nodes';
import { partScene } from './scenes/parts';
import { polarScene } from './scenes/polar';
import { profileScene } from './scenes/profiles';
import { stageScene } from './scenes/stages';
import { taskScene } from './scenes/tasks';

const scenes: Readonly<Record<PlotKind, OwnScene>> = {
    profiles: profileScene, parts: partScene, flows: flowScene, gauge: gaugeScene, polar: polarScene, map: mapScene, stages: stageScene, nodes: nodeScene, tasks: taskScene,
};

/**
 * Lays `definition` out at `metrics`, narrowed by the options' view. `independentScales` lists the panels
 * whose left and right axes the Consumer declared independent (ADR-0251); `legend` says where each panel's
 * legend sits (ADR-0271).
 */
export function buildScene(definition: ChartDefinition, metrics: ChartMetrics, asked: SceneOptions = {}): ChartScene {
    const kind = plotKindOf(definition);
    return layScene(definition, metrics, asked, kind === undefined ? undefined : scenes[kind]);
}
