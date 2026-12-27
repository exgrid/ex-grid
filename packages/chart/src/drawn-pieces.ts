// What a chart without an axis of values draws, read and chosen piece by piece: its Parts and their branches (ADR-0950), its Nodes and the Flows between them
// (ADR-0951), its Stages (ADR-0952), its Nodes and the Edges that join them (ADR-0954), what its dials read (ADR-0959), its values around a middle (ADR-0960), its names on a map (ADR-0961), or its tasks and the headings over them (ADR-0962). A piece is known by its place among them, as the pointer and the keys count it.
import type { ChartDefinition } from './definition';
import { flowAt, middleOfFlow } from './placed-flows';
import { gaugeAt } from './placed-gauge';
import { nameAt } from './placed-map';
import type { ChartMetrics } from './metrics';
import { elementAt } from './must';
import { middleOfNode, nodeAt } from './placed-nodes';
import { middleOfPart, partAt } from './placed-parts';
import { polarAt } from './placed-polar';
import { readingOfFlow, readingOfGauge, readingOfMap, readingOfNode, readingOfPart, readingOfPolar, readingOfStage, readingOfTask, type ChartReading } from './reading';
import type { ChartScene } from './scene';
import { pointsOfFlow, pointsOfGauge, pointsNamed, pointsOfJoined, pointsOfNode, pointsOfStage, pointsOfTasks, type ChosenPoints } from './selected-points';
import { stageAt } from './placed-stages';
import { middleOfTask, taskAt } from './placed-tasks';
import { planIn } from './tasks';

/** The piece at a place of the plot, or −1 where there is none. */
export const pieceAt = ({ parts, flows, stages, nodes, gauge, polar, map, tasks }: ChartScene, x: number, y: number, lineHeight: number): number =>
    (parts !== null ? partAt(parts, x, y) : flows !== null ? flowAt(flows, x, y) : stages !== null ? stageAt(stages, x, y, lineHeight)
        : nodes !== null ? nodeAt(nodes, x, y, lineHeight) : gauge !== null ? gaugeAt(gauge, x, y) : polar !== null ? polarAt(polar, x, y, lineHeight)
        : map !== null ? nameAt(map, x, y, lineHeight) : tasks !== null ? taskAt(tasks, x, y, lineHeight) : -1);

/** Where the reading of a piece stands. */
export function middleOfPiece({ parts, flows, stages, nodes, gauge, polar, map, tasks }: ChartScene, index: number): { readonly x: number; readonly y: number } {
    if (parts !== null) {
        return middleOfPart(parts, elementAt(parts.nodes, index));
    }
    if (flows !== null) {
        return middleOfFlow(flows, index);
    }
    if (stages !== null) {
        return elementAt(stages.stages, index).middle;
    }
    if (nodes !== null) {
        return middleOfNode(nodes, index);
    }
    if (gauge !== null) {
        return elementAt(gauge.readings, index).middle;
    }
    if (polar !== null) {
        return elementAt(polar.pieces, index).middle;
    }
    if (map !== null) {
        return elementAt(map.names, index).middle;
    }
    if (tasks !== null) {
        return middleOfTask(tasks, index);
    }
    throw notOfPieces();
}

/** What the tooltip says over a piece, or around a middle at the piece's name, of a chart drawn at `metrics`. */
export function readingOfPiece(definition: ChartDefinition, scene: ChartScene, metrics: ChartMetrics, index: number): ChartReading {
    return scene.parts !== null ? readingOfPart(definition, scene, index) : scene.flows !== null ? readingOfFlow(definition, scene, index)
        : scene.stages !== null ? readingOfStage(definition, scene, index) : scene.nodes !== null ? readingOfNode(definition, scene, index) : scene.gauge !== null ? readingOfGauge(definition, scene, index)
        : scene.map !== null ? readingOfMap(definition, scene, index) : scene.tasks !== null ? readingOfTask(definition, scene, index) : readingOfPolar(definition, scene, metrics, index);
}

/** The points a click on a piece names: the parts in it, the flows that meet it, or the Nodes it joins. */
export function pointsOfPiece(definition: ChartDefinition, scene: ChartScene, index: number): ChosenPoints {
    const { parts, flows, stages, nodes, gauge, polar, map, tasks } = scene;
    if (parts !== null) {
        return pointsOfNode(definition, elementAt(parts.nodes, index));
    }
    if (flows !== null) {
        return pointsOfFlow(definition, scene, flows, index);
    }
    if (stages !== null) {
        return pointsOfStage(definition, elementAt(stages.stages, index));
    }
    if (nodes !== null) {
        return pointsOfJoined(nodes, index);
    }
    if (gauge !== null) {
        return pointsOfGauge(definition, elementAt(gauge.readings, index));
    }
    if (polar !== null) {
        return pointsOfGauge(definition, elementAt(polar.pieces, index));
    }
    if (map !== null) {
        return pointsNamed(definition, scene, elementAt(map.names, index).position);
    }
    if (tasks !== null) {
        return pointsOfTasks(tasks, planIn(definition), index);
    }
    throw notOfPieces();
}

/** The one point a piece is, or `null` for a branch of parts, a Node that Flows meet at, an Edge and the bracket of a heading, which are of several, and for a dial or a place around a middle whose name the series has no point at. */
export function pointOfPiece({ parts, flows, stages, nodes, gauge, polar, map, tasks }: ChartScene, index: number): { readonly seriesId: string; readonly point: number } | null {
    if (parts !== null) {
        const { seriesId, point } = elementAt(parts.nodes, index);
        return point === null ? null : { seriesId, point };
    }
    if (stages !== null) {
        return elementAt(stages.stages, index);
    }
    if (nodes !== null) {
        return index < nodes.nodes.length ? elementAt(nodes.nodes, index) : null;
    }
    if (gauge !== null) {
        const { seriesId, point } = elementAt(gauge.readings, index);
        return point === null ? null : { seriesId, point };
    }
    if (polar !== null) {
        const { seriesId, point } = elementAt(polar.pieces, index);
        return point === null ? null : { seriesId, point };
    }
    if (map !== null) {
        const [first] = elementAt(map.names, index).points;
        return first === undefined ? null : first;
    }
    if (tasks !== null) {
        return index < tasks.tasks.length ? elementAt(tasks.tasks, index) : null;
    }
    if (flows === null) {
        throw notOfPieces();
    }
    return index < flows.nodes.length ? null : elementAt(flows.flows, index - flows.nodes.length);
}

const notOfPieces = (): Error => new Error('Internal: a piece of a chart that is read along an axis.');
