// Blazor's ExChart and ExSurface, the browser's half (ADR-0370 section 1): ExChart's Script Core mounted on the element
// the component renders, given the component's parameters as options and its definition as data, and every event it
// raises handed to .NET in the order it was raised. It decides nothing and computes nothing: the drawing, the tooltip,
// the legend, Chart Filters and what each gesture means are the Script Core's; the data is the Consumer's, in .NET.

import {
    createChart, type AxisScale, type AxisStyle, type ChartChrome, type ChartDefinition, type ChartFileFormat, type ChartHandle, type ChartMotion, type ChartOptions,
    type ChartPointClick, type ChartRange, type LegendPlacement, type MapOutline, type SelectedPoint, type SeriesVisibility, type Sketch, type SurfaceDefinition, type SurfaceOptions,
    type ChartSync, type ChartZoom, type SurfaceSlice, type SurfaceView,
} from '@ex-grid/chart';
import { saidOfPart, surfaces, type LatePart, type SurfaceElement } from '@ex-grid/chart-later';
import type { GridDensity } from '@ex-grid/core';
import { crossingCalls, HeldMessages, type WireHeld } from '@ex-grid/blazor-base';
import { chartRazorChrome, chartRazorSlots } from './razor-slots';
import { ScriptFunctionError, ScriptModules, type ScriptCalls, type WireScript } from './scripts';
import { SyncHeld } from './syncs';
import {
    HeldTexts, readDefinition, readOutlines, readSelection, readSurface, readUpdates, scriptsOf, surfaceScriptsOf, writeSelection, type WireDefinition, type WireOutline, type WireSelection, type WireSurface,
    type WireUpdates,
} from './wire';

/** What the browser calls in .NET: `Heard` with each event the chart raised, and the Razor Chrome's slots
 * (`MountSlot`, `UpdateSlot`, `UnmountSlot`, ADR-0410), a call too large for a message of its own as `Held`. */
export interface DotNetHandle {
    invokeMethodAsync(method: string, ...args: readonly unknown[]): Promise<unknown>;
}

/** The events .NET listens to: each one the component has a handler for, and no other. */
export type ChartHeard = 'parentWithoutWidth' | 'seriesVisibilityChanged' | 'rangeChanged' | 'scaleChanged' | 'pointClick' | 'selectionChanged' | 'sketchesChanged' | 'openedChanged' | 'followedSeriesChanged';

/** A chart's parameters, as the Script Core's options are spelt. .NET sends what the Consumer set and the Razor
 * component's defaults, so a chart drawn by either is drawn alike. */
export interface WireChartOptions {
    readonly width: number | 'stretch';
    readonly height: number;
    readonly density: GridDensity;
    readonly title: string | null;
    readonly description: string | null;
    readonly legend: LegendPlacement | null;
    readonly axisStyle: AxisStyle | null;
    readonly independentScales: readonly string[] | null;
    readonly colourSlots: number;
    readonly hiddenSeries: readonly string[] | null;
    readonly range: ChartRange | null;
    /** The last range .NET had heard of, and its Consumer had answered, when it wrote these, by the number it was raised with (ADR-0933); 0 for none. */
    readonly rangeHeard: number;
    /** What zooms it beside its keys (ADR-0933). */
    readonly zoom: ChartZoom;
    readonly scale: AxisScale | null;
    readonly yScale: AxisScale | null;
    /** The points chosen (ADR-0935); `null` for none. */
    readonly selected: WireSelection | null;
    /** The last selection .NET had heard of when it wrote these, by the number it was raised with; 0 for none. */
    readonly selectionHeard: number;
    /** What the user has drawn (ADR-0942), and the last list .NET had heard of when it wrote these, by the number it was raised with; 0 for none. */
    readonly sketches: readonly Sketch[];
    readonly sketchesHeard: number;
    /** The names gone into, outermost first (ADR-0937); empty for none. */
    readonly opened: readonly string[];
    /** The name of the Chart Sync it was handed (ADR-0932), which no other has; `null` for none. */
    readonly sync: string | null;
    /** Whether a series stands out while the user follows it (ADR-0931), and the one the page has stand out while the user follows none. */
    readonly followsSeries: boolean;
    readonly followedSeries: string | null;
    /** Whether what an update brought is marked (ADR-0938). */
    readonly marksUpdates: boolean;
    /** How it moves when its values change (ADR-0963); `null` for a chart that does not. */
    readonly motion: ChartMotion | null;
    readonly fileName: string | null;
    /** Whether a saved CSV is made safe for a spreadsheet (ADR-0591). */
    readonly sanitizeFormulas: boolean;
    readonly hears: readonly ChartHeard[];
    /** The slots the Consumer's Chrome fills with Razor (ADR-0410), as the chart names them; `null` for none. */
    readonly razorSlots: readonly string[] | null;
}

/** What `attachChart` and `update` are handed: the parameters, and the definition when the Consumer handed another. */
export interface WireChart {
    /** Whether the chart is across Blazor Server's circuit, whose hub closes on a message larger than it takes: read at
     * the attach. */
    readonly circuit: boolean;
    readonly options: WireChartOptions;
    /** The definition, sent with the attach and again only when the Consumer hands another. */
    readonly definition?: WireDefinition;
    /** The outlines of the map the definition is on (ADR-0961), with `definition`, where the browser was not sent the same before. */
    readonly outlines?: readonly WireOutline[];
    /** What came for the definition sent last, in place of a whole one (ADR-0938); with `updateBy`. */
    readonly updates?: WireUpdates;
    /** Which of the Consumer's definitions it is, counted by .NET; with `definition` or `updates`. A click carries it back, so .NET
     * reads its Row Key against the definition it was taken on, and refuses one taken on another. */
    readonly generation?: number;
}

/** What the component asks of the chart it attached. Each call carries its data as the JSON text .NET wrote. */
export interface BlazorChart {
    /** Takes a {@link WireChart}, once every update before it is taken. */
    update(json: string): Promise<void>;
    /**
     * Takes a {@link WireChart} of updates, once every update before it is taken. False, and nothing drawn, where there is no definition to update, a script of
     * the Consumer's having been refused in the chart's place: .NET then sends it whole.
     */
    updateBy(json: string): Promise<boolean>;
    /** Saves the chart as a file, as the user sees it (`ChartHandle.download`); false while the chart is refused. */
    download(format: ChartFileFormat): Promise<boolean>;
    /** .NET rendered the contents of the Razor slot `id` for the data numbered `version` in `contents` (ADR-0410). */
    slotRendered(id: number, version: number, contents: HTMLElement | null): void;
    /** The call held as `held`, too large for a message of its own, as .NET takes it. */
    take(held: number): Promise<Uint8Array<ArrayBuffer>>;
    /**
     * .NET refused the range the user narrowed on the definition numbered `generation`, since the Consumer had handed
     * another before the release reached it (ADR-0272, spine rule 6): the range returns to the whole unless the user
     * has narrowed it again since.
     */
    dropRange(generation: number): void;
    /**
     * .NET refused a selection made on a definition the Consumer had replaced before it reached it (ADR-0935, spine rule 6): what is chosen of the
     * definition drawn once every update before this is taken is raised again.
     */
    raiseSelection(): Promise<void>;
    /** Stops the chart and empties its element. */
    dispose(): void;
}

/** The calls that can carry more than a message holds, and that .NET's `Held` makes: a toolbar's data carry every
 * category of a category axis, and a box may choose every point of a chart. */
const heldChartCalls: ReadonlySet<string> = new Set(['Heard', 'MountSlot', 'UpdateSlot']);

/**
 * Mounts ExChart's Script Core on `root`, the element the Blazor component rendered, with `dotnet` the component's
 * `DotNetObjectReference` and `json` a {@link WireChart} carrying the definition. What it answers is the component's
 * handle on the chart, once the modules of the Consumer's functions the definition names are loaded (ADR-0420 section 3).
 */
export async function attachChart(root: HTMLElement, dotnet: DotNetHandle, json: string): Promise<BlazorChart> {
    const init = parsed<WireChart>(json);
    if (init.definition === undefined) throw new Error('Internal: .NET attached a chart without its definition.');
    let generation = generationOf(init);
    const holding = new HeldMessages(init.circuit);
    const crossing = crossingCalls(dotnet, holding, heldChartCalls);
    const send = heard(crossing);
    const ranges = new Ranges(send, () => generation);
    const selections = new Selections(send, () => generation);
    const drawings = new Drawings(send);
    const handlers = chartHandlers(send, () => generation, ranges, selections, drawings);
    const slots = chartRazorSlots(crossing);
    const syncHeld = new SyncHeld();
    const place = new Place<ChartHandle, ChartOptions>(root, (options: ChartOptions) => createChart(root, options));
    // The definition drawn, or none while the chart is refused in its place. It and its generation move only once the
    // chart has drawn it: until then a click is on the definition still drawn (spine rule 6).
    let definition: ChartDefinition | undefined;
    let texts = new HeldTexts();
    // The outlines .NET sent last, kept whatever became of the chart they came with: .NET does not send them again.
    let outlines: readonly MapOutline[] | undefined;
    const take = async (next: WireChart): Promise<void> => {
        const size = next.options;
        let drawing = definition;
        let drawn = generation;
        const { definition: wire, updates } = next;
        if (next.outlines !== undefined) {
            outlines = readOutlines(next.outlines);
        }
        if (wire !== undefined || (updates !== undefined && definition !== undefined)) {
            const before = definition;
            drawn = generationOf(next);
            if (wire !== undefined) {
                const read = new HeldTexts();
                texts = read;
                drawing = await place.read(() => scriptsOf(wire), calls => readDefinition(wire, calls, read, outlines), size);
                // As the chart holds them, checked once: the next chart on the same map checks and projects them no more.
                if (wire.map?.outlines === null) {
                    outlines = drawing?.map?.outlines ?? outlines;
                }
            } else if (before !== undefined && updates !== undefined) {
                // Its functions are loaded: an update brings values and no writer.
                drawing = await place.read(() => [], () => readUpdates(before, updates, texts), size);
            }
            if (drawing === undefined) {
                definition = undefined;
                return;
            }
        } else if (place.refused) {
            drawing = undefined;
        }
        if (drawing === undefined) {
            place.resize(size);
            return;
        }
        const ready = drawing;
        const chrome = next.options.razorSlots === null ? undefined : chartRazorChrome(slots, next.options.razorSlots);
        const [range, selected] = [ranges.taken(next.options), selections.taken(next.options)];
        const sync = syncHeld.take(next.options.sync);
        const [undone, sketches] = [drawings.undone(next.options), drawings.taken(next.options)];
        const draw = (list: readonly Sketch[]): boolean => place.draw(() => chartOptions(next.options, ready, handlers, chrome, range, selected, list, sync), size);
        selections.hold();
        if (undone !== undefined) {
            draw(undone);
        }
        if (draw(sketches)) {
            definition = ready;
            generation = drawn;
        } else {
            definition = undefined;
        }
        selections.release();
    };
    await take(init);
    return Object.freeze({
        update: (text: string) => place.queue(() => take(parsed<WireChart>(text))),
        updateBy: (text: string) => {
            let isTaken = false;
            return place.queue(() => {
                isTaken = definition !== undefined;
                return take(parsed<WireChart>(text));
            }).then(() => isTaken);
        },
        download: (format: ChartFileFormat) => {
            const checked = fileFormat(format);
            return place.drawing === undefined ? Promise.resolve(false) : place.drawing.download(checked);
        },
        raiseSelection: () => place.queue(() => {
            place.drawing?.raiseSelection();
            return Promise.resolve();
        }),
        slotRendered: (id: number, version: number, contents: HTMLElement | null) => { slots.rendered(id, version, contents); },
        take: (held: number) => holding.take(held),
        dropRange: (refused: number) => {
            if (ranges.isOn(refused)) place.drawing?.dropRange();
        },
        dispose: () => {
            send.stop();
            // The contents go back to their holders before the chart takes its slots away, so the chart's cleanup finds
            // nothing to ask .NET of.
            slots.dispose();
            place.destroy();
            syncHeld.release();
            holding.clear();
        },
    });
}

/** The events a surface raises, which .NET listens to when it has a handler. */
export type SurfaceHeard = 'viewChanged' | 'sliceChanged' | 'slicesChanged';

/** A surface's parameters, as the Script Core's options are spelt. */
export interface WireSurfaceOptions {
    readonly width: number;
    readonly height: number;
    readonly sliceWidth: number;
    readonly density: GridDensity;
    readonly title: string | null;
    readonly description: string | null;
    readonly view: SurfaceView | null;
    /** The slice drawn beside the surface, its value as the axis holds it; `null` for none. */
    readonly slice: SurfaceSlice | null;
    /** The slices drawn beside it (ADR-0969), `null` for those the definition says; and the last .NET had heard of when it wrote these, by the number they were raised with, 0 for none. */
    readonly slices: readonly SurfaceSlice[] | null;
    readonly slicesHeard: number;
    readonly fileName: string | null;
    readonly hears: readonly SurfaceHeard[];
    /** The slots the Consumer's Chrome fills with Razor (ADR-0410, ADR-0969), as the chart names them; `null` for none. */
    readonly razorSlots: readonly string[] | null;
}

/** What `attachSurface` and `update` are handed: the parameters, and the definition when the Consumer handed another. */
export interface WireSurfaceUpdate {
    /** Whether the surface is across Blazor Server's circuit, as {@link WireChart.circuit} says: read at the attach. */
    readonly circuit: boolean;
    readonly options: WireSurfaceOptions;
    readonly definition?: WireSurface;
    /** Which of the Consumer's definitions it is; with `definition`. A slice carries it back, as a click does. */
    readonly generation?: number;
}

/** What the component asks of the surface it attached. */
export interface BlazorSurface {
    /** Takes a {@link WireSurfaceUpdate}, once every update before it is taken. */
    update(json: string): Promise<void>;
    /** Saves the drawing as it stands; false while the surface is refused. */
    download(format: ChartFileFormat): Promise<boolean>;
    /** The drawing as it stands as SVG text, or `null` once the surface is stopped or while it is refused: held when it
     * is too large for a message of its own, and .NET takes it with `take`. */
    svgText(): string | WireHeld | null;
    /** .NET rendered the contents of the Razor slot `id` for the data numbered `version` in `contents` (ADR-0410). */
    slotRendered(id: number, version: number, contents: HTMLElement | null): void;
    /** The text held as `held`, or the call, as .NET takes it. */
    take(held: number): Promise<Uint8Array<ArrayBuffer>>;
    /** Stops the surface and empties its element. */
    dispose(): void;
}

/** Mounts a 3D surface on `root`, as {@link attachChart} mounts a chart. */
export async function attachSurface(root: HTMLElement, dotnet: DotNetHandle, json: string): Promise<BlazorSurface> {
    const init = parsed<WireSurfaceUpdate>(json);
    if (init.definition === undefined) throw new Error('Internal: .NET attached a surface without its definition.');
    let generation = generationOf(init);
    const holding = new HeldMessages(init.circuit);
    const crossing = crossingCalls(dotnet, holding, heldChartCalls);
    const send = heard(crossing);
    const several = new Slices(send);
    const handlers: SurfaceHandlers = Object.freeze({
        onViewChanged: (view: SurfaceView) => { send('viewChanged', view); },
        onSliceChanged: (slice: SurfaceSlice) => { send('sliceChanged', { generation, axis: slice.axis, value: slice.value }); },
        onSlicesChanged: (slices: readonly SurfaceSlice[]) => { several.raise(slices); },
    });
    const slots = chartRazorSlots(crossing);
    // What draws a surface comes with the first one of the page (ADR-1024).
    let Surface: typeof SurfaceElement | undefined;
    const place = new Place<SurfaceElement, SurfaceOptions>(root, (options: SurfaceOptions) => {
        if (Surface === undefined) throw new Error('Internal: a surface was to be drawn before what draws one had come.');
        return new Surface(root, options);
    });
    let definition: SurfaceDefinition | undefined;
    // The definition that waits for what draws a surface, which did not come: the next update asks for it again, whatever it brings.
    let owed: { readonly wire: WireSurface; readonly numbered: number } | undefined;
    const take = async (next: WireSurfaceUpdate): Promise<void> => {
        const size = { width: next.options.width + next.options.sliceWidth, height: next.options.height };
        let drawing = definition;
        let drawn = generation;
        const handed = next.definition === undefined ? owed : { wire: next.definition, numbered: generationOf(next) };
        if (handed !== undefined) {
            const { wire, numbered } = handed;
            drawn = numbered;
            Surface ??= (await place.part(surfaces, size))?.SurfaceElement;
            owed = Surface === undefined ? handed : undefined;
            drawing = Surface === undefined ? undefined : await place.read(() => surfaceScriptsOf(wire), calls => readSurface(wire, calls), size);
            if (drawing === undefined) {
                definition = undefined;
                return;
            }
        } else if (place.refused) {
            drawing = undefined;
        }
        if (drawing === undefined) {
            place.resize(size);
            return;
        }
        const ready = drawing;
        const chrome = next.options.razorSlots === null ? undefined : chartRazorChrome(slots, next.options.razorSlots);
        const slices = several.taken(next.options);
        if (place.draw(() => surfaceOptions(next.options, ready, handlers, slices, chrome), size)) {
            definition = ready;
            generation = drawn;
        } else {
            definition = undefined;
        }
    };
    await take(init);
    return Object.freeze({
        update: (text: string) => place.queue(() => take(parsed<WireSurfaceUpdate>(text))),
        download: (format: ChartFileFormat) => {
            const checked = fileFormat(format);
            return place.drawing === undefined ? Promise.resolve(false) : place.drawing.download(checked);
        },
        // A drawing is many times the 32 KB a message across Blazor Server's circuit may carry.
        svgText: () => {
            const text = place.drawing?.svgText();
            return text === undefined ? null : holding.crossing(text) ?? text;
        },
        slotRendered: (id: number, version: number, contents: HTMLElement | null) => { slots.rendered(id, version, contents); },
        take: (held: number) => holding.take(held),
        dispose: () => {
            send.stop();
            // The contents go back to their holders before the surface takes its slots away, as a chart's do.
            slots.dispose();
            place.destroy();
            holding.clear();
        },
    });
}

/** The drawing's size, which the refusal said in its place takes: as wide as its parent under a Stretch width (ADR-1022). */
interface Size {
    readonly width: number | 'stretch';
    readonly height: number;
}

/**
 * The element a chart or a surface is drawn in, and what stands there: the drawing, or the refusal of the Consumer's
 * script in its place (ADR-0420 section 3), said by name in a box of the drawing's size, as .NET says a refusal of its
 * own. The modules of the Consumer's functions are imported once, and updates are taken one at a time in the order .NET
 * sent them, so a module that loads late never draws over a later definition (spine rule 6).
 */
class Place<H extends { update(options: O): void; destroy(): void }, O> {
    readonly #root: HTMLElement;
    readonly #create: (options: O) => H;
    readonly #modules = new ScriptModules();
    #drawing: H | undefined;
    #refusal: HTMLElement | undefined;
    // What keeps the drawing's room while what draws it is on the way (ADR-1024).
    #room: HTMLElement | undefined;
    #taking = false;
    #disposed = false;
    #size: Size = { width: 0, height: 0 };
    #queue: Promise<void> = Promise.resolve();

    constructor(root: HTMLElement, create: (options: O) => H) {
        this.#root = root;
        this.#create = create;
    }

    /** The drawing, or none while the script is refused in its place. */
    get drawing(): H | undefined {
        return this.#drawing;
    }

    /** Whether a refusal stands in the drawing's place: only another definition draws again. */
    get refused(): boolean {
        return this.#refusal !== undefined;
    }

    /** Takes `step` once every step before it is taken; what it throws is the caller's, and the next step is still taken. */
    queue(step: () => Promise<void>): Promise<void> {
        const run = this.#queue.then(step);
        this.#queue = run.then(() => undefined, () => undefined); // oxlint-disable-line ex-grid/no-catch -- the chain only orders the steps; each failure reaches its own caller through `run`
        return run;
    }

    /** A part of the drawing's own script (ADR-1024), once it has come; undefined where it did not, which is said in the drawing's place, or when the component let go meanwhile. */
    async part<T>(part: LatePart<T>, size: Size): Promise<T | undefined> {
        this.#size = size;
        if (part.held === undefined && this.#drawing === undefined && this.#refusal === undefined) this.#holdRoom();
        try {
            const come = await part.take();
            return this.#disposed ? undefined : come;
        // oxlint-disable-next-line ex-grid/no-catch -- ADR-1024: said in the drawing's place, and the page hears of it as of any error nobody caught
        } catch (error: unknown) {
            reportError(error);
            this.#refuse(saidOfPart(error));
            return undefined;
        }
    }

    /**
     * Loads the functions `scripts` names and reads the definition with them; undefined when the Consumer's script
     * cannot be had or fails as the definition is read, the chart refused in its place, or when the component let go
     * while the modules loaded.
     */
    async read<D>(scripts: () => readonly WireScript[], read: (calls: ScriptCalls) => D, size: Size): Promise<D | undefined> {
        this.#size = size;
        try {
            const functionOf = await this.#modules.load(scripts());
            if (this.#disposed) return undefined;
            return this.#taken(() => read({ functionOf, failed: error => this.#failed(error) }));
        } catch (e: unknown) { // oxlint-disable-line ex-grid/no-catch -- the Consumer's script refused is said in the chart's place; anything else is rethrown
            if (!(e instanceof ScriptFunctionError)) throw e;
            this.#refuse(e.message);
            return undefined;
        }
    }

    /** Draws with the options `options` makes, the refusal that stood in its place taken away; false when the Consumer's
     * script failed as it drew, and is refused in its place. */
    draw(options: () => O, size: Size): boolean {
        this.#size = size;
        if (this.#disposed) return false;
        try {
            this.#taken(() => {
                const made = options();
                if (this.#drawing === undefined) {
                    this.#refusal?.remove();
                    this.#room?.remove();
                    this.#refusal = undefined;
                    this.#room = undefined;
                    this.#drawing = this.#create(made);
                } else {
                    this.#drawing.update(made);
                }
            });
            return true;
        } catch (e: unknown) { // oxlint-disable-line ex-grid/no-catch -- the Consumer's script refused is said in the chart's place; anything else is rethrown
            if (!(e instanceof ScriptFunctionError)) throw e;
            this.#refuse(e.message);
            return false;
        }
    }

    /** The refusal standing in the drawing's place takes the new size. */
    resize(size: Size): void {
        this.#size = size;
        if (this.#refusal !== undefined) this.#sized(this.#refusal);
        if (this.#room !== undefined) this.#sized(this.#room);
    }

    /** Stops the drawing and empties the element; a step still loading draws nothing once it loads. */
    destroy(): void {
        this.#disposed = true;
        this.#drawing?.destroy();
        this.#drawing = undefined;
        this.#root.replaceChildren();
        this.#refusal = undefined;
        this.#room = undefined;
    }

    #holdRoom(): void {
        const room = document.createElement('div');
        room.setAttribute('aria-busy', 'true');
        this.#sized(room);
        this.#root.replaceChildren(room);
        this.#room = room;
    }

    #taken<T>(step: () => T): T {
        this.#taking = true;
        try {
            return step();
        } finally {
            this.#taking = false;
        }
    }

    // While a definition is read or drawn, a failure is thrown to the step, which refuses. As the pointer moves, the
    // Script Core's own handler asked: the refusal replaces the drawing before the browser paints, so what the function
    // answered is never seen, and nothing is thrown into a handler that would not catch it.
    #failed(error: ScriptFunctionError): boolean {
        if (this.#taking) return true;
        queueMicrotask(() => { this.#refuse(error.message); });
        return false;
    }

    #refuse(message: string): void {
        if (this.#disposed) return;
        this.#drawing?.destroy();
        this.#drawing = undefined;
        const box = document.createElement('div');
        box.className = 'ex-chart';
        const said = document.createElement('p');
        said.className = 'ex-chart-source-refusal';
        said.setAttribute('role', 'alert');
        said.textContent = message;
        box.append(said);
        this.#sized(box);
        this.#root.replaceChildren(box);
        this.#refusal = box;
        this.#room = undefined;
    }

    #sized(box: HTMLElement): void {
        const { width } = this.#size;
        box.style.width = width === 'stretch' ? '100%' : `${String(width)}px`;
        box.style.minHeight = `${String(this.#size.height)}px`;
    }
}

/** Hands an event to .NET, until the component stops: then .NET has let go of the object it calls, and nothing more
 * crosses. */
interface Send {
    (kind: string, payload: unknown): void;
    stop(): void;
}

function heard(dotnet: DotNetHandle): Send {
    let stopped = false;
    const send = (kind: string, payload: unknown): void => {
        if (!stopped) void dotnet.invokeMethodAsync('Heard', kind, payload);
    };
    return Object.assign(send, { stop: () => { stopped = true; } });
}

/**
 * The ranges the chart raised and .NET hands back (ADR-0933). The user goes on zooming while one is on its way there and back, and one .NET wrote before it
 * heard the last would undo what was done since: they are numbered, .NET says the last its Consumer answered, and until that is the last raised the chart
 * keeps its own (spine rule 6).
 */
class Ranges {
    readonly #send: Send;
    readonly #generation: () => number;
    #raised = 0;
    #handed: ChartRange | null = null;
    // The definition the last was narrowed on, which a refusal of it names.
    #on: number | undefined;

    constructor(send: Send, generation: () => number) {
        this.#send = send;
        this.#generation = generation;
    }

    /** The range the Consumer hands, as .NET wrote it once it had heard every range raised; before that, what it last had. */
    taken({ range, rangeHeard }: WireChartOptions): ChartRange | null {
        if (rangeHeard === this.#raised) this.#handed = range;
        return this.#handed;
    }

    raise(range: ChartRange | null): void {
        this.#on = this.#generation();
        this.#raised += 1;
        // Said with the definition it was narrowed on, which .NET holds against the one the Consumer last handed.
        this.#send('rangeChanged', { generation: this.#on, raised: this.#raised, range });
    }

    /** Whether the last was narrowed on the definition numbered `generation`: one narrowed again since stands. */
    isOn(generation: number): boolean {
        return this.#on === generation;
    }
}

/**
 * The selections the chart raised and .NET hands back (ADR-0935). Each says the whole selection, so one .NET wrote before it heard the last would take
 * away what was chosen since: they are numbered, .NET says the last it had heard, and until that is the last raised the chart keeps its own (spine rule 6).
 */
class Selections {
    readonly #send: Send;
    readonly #generation: () => number;
    #raised = 0;
    #handed: readonly SelectedPoint[] = [];
    #holding = false;
    #owed: readonly SelectedPoint[] | undefined;

    constructor(send: Send, generation: () => number) {
        this.#send = send;
        this.#generation = generation;
    }

    /** What the Consumer has chosen, as .NET wrote it once it had heard every selection raised; before that, what it last had. */
    taken({ selected, selectionHeard }: WireChartOptions): readonly SelectedPoint[] {
        if (selectionHeard === this.#raised) this.#handed = selected === null ? [] : readSelection(selected);
        return this.#handed;
    }

    /** One raised as the chart takes a definition is said once it is drawn, with that definition's number. */
    hold(): void {
        this.#holding = true;
    }

    release(): void {
        this.#holding = false;
        if (this.#owed !== undefined) {
            const owed = this.#owed;
            this.#owed = undefined;
            this.raise(owed);
        }
    }

    raise(selected: readonly SelectedPoint[]): void {
        if (this.#holding) {
            this.#owed = selected;
            return;
        }
        this.#raised += 1;
        this.#send('selectionChanged', { generation: this.#generation(), raised: this.#raised, selected: writeSelection(selected) });
    }
}

/** The Sketches the chart raised and .NET hands back (ADR-0942), numbered as the selections are: a list .NET wrote before it heard the last would take away what was drawn since. */
class Drawings {
    readonly #send: Send;
    #raised = 0;
    #handed: readonly Sketch[] = [];
    #unanswered: readonly Sketch[] | undefined;

    constructor(send: Send) {
        this.#send = send;
    }

    /** What the Consumer has, as .NET wrote it once it had heard every list raised; before that, what it last had. */
    taken({ sketches, sketchesHeard }: WireChartOptions): readonly Sketch[] {
        if (sketchesHeard === this.#raised) {
            this.#handed = sketches;
            this.#unanswered = undefined;
        }
        return this.#handed;
    }

    /**
     * The list last raised, where the Consumer heard it and hands the one it had before: it has undone the change, or would not have it. The chart keeps what the
     * user did when it is handed what it had, because a page that has not answered yet hands that too; handed this first, it takes the other as an answer.
     */
    undone({ sketches, sketchesHeard }: WireChartOptions): readonly Sketch[] | undefined {
        return sketchesHeard === this.#raised && this.#unanswered !== undefined && JSON.stringify(sketches) === JSON.stringify(this.#handed) ? this.#unanswered : undefined;
    }

    raise(sketches: readonly Sketch[]): void {
        this.#raised += 1;
        this.#unanswered = sketches;
        this.#send('sketchesChanged', { raised: this.#raised, sketches });
    }
}

/** The slices the surface raised and .NET hands back (ADR-0969), numbered as the Sketches are: slices .NET wrote before it heard the last would take away one laid over them since. */
class Slices {
    readonly #send: Send;
    #raised = 0;
    #handed: readonly SurfaceSlice[] | null = null;

    constructor(send: Send) {
        this.#send = send;
    }

    /** What the Consumer has, as .NET wrote it once it had heard every change raised; before that, what it last had. */
    taken({ slices, slicesHeard }: WireSurfaceOptions): readonly SurfaceSlice[] | null {
        if (slicesHeard === this.#raised) this.#handed = slices;
        return this.#handed;
    }

    raise(slices: readonly SurfaceSlice[]): void {
        this.#raised += 1;
        this.#send('slicesChanged', { raised: this.#raised, slices });
    }
}

type SurfaceHandlers = Required<Pick<SurfaceOptions, 'onViewChanged' | 'onSliceChanged' | 'onSlicesChanged'>>;

type ChartHandlers = Required<Pick<ChartOptions, 'onParentWithoutWidth' | 'onSeriesVisibilityChanged' | 'onRangeChanged' | 'onScaleChanged' | 'onPointClick' | 'onSelectionChanged' | 'onSketchesChanged' | 'onOpenedChanged' | 'onFollowedSeriesChanged'>>;

function generationOf(wire: { readonly generation?: number }): number {
    if (wire.generation === undefined) throw new Error('Internal: .NET sent a definition without its generation.');
    return wire.generation;
}

// One function per event, made once, so the chart sees the same handler on every update.
function chartHandlers(send: Send, generation: () => number, ranges: Ranges, selections: Selections, drawings: Drawings): ChartHandlers {
    return Object.freeze({
        onParentWithoutWidth: () => { send('parentWithoutWidth', null); },
        onSeriesVisibilityChanged: (change: SeriesVisibility) => { send('seriesVisibilityChanged', change); },
        onRangeChanged: (range: ChartRange | null) => { ranges.raise(range); },
        onScaleChanged: (scale: AxisScale) => { send('scaleChanged', scale); },
        // The Row Key is the JSON value .NET sent for it, and goes back as it came.
        onPointClick: (click: ChartPointClick) => {
            send('pointClick', { generation: generation(), seriesId: click.seriesId, position: click.position, row: click.row === undefined ? null : click.row });
        },
        onSelectionChanged: (selected: readonly SelectedPoint[]) => { selections.raise(selected); },
        onSketchesChanged: (sketches: readonly Sketch[]) => { drawings.raise(sketches); },
        // Names, whole: they mean the same on data the Consumer has replaced since, so none is refused (ADR-0937).
        onOpenedChanged: (opened: readonly string[]) => { send('openedChanged', opened); },
        // A series' identity, or null: about what is under the pointer now, and refused by nothing (ADR-0931).
        onFollowedSeriesChanged: (series: string | null) => { send('followedSeriesChanged', series); },
    });
}

function chartOptions(
    wire: WireChartOptions, definition: ChartDefinition, handlers: ChartHandlers, chrome: ChartChrome | undefined, range: ChartRange | null,
    selected: readonly SelectedPoint[], sketches: readonly Sketch[], sync: ChartSync | undefined,
): ChartOptions {
    const hears = new Set(wire.hears);
    return {
        definition,
        ...(chrome === undefined ? {} : { chrome }),
        width: wire.width,
        height: wire.height,
        density: wire.density,
        ...(wire.title === null ? {} : { title: wire.title }),
        ...(wire.description === null ? {} : { description: wire.description }),
        ...(wire.legend === null ? {} : { legend: wire.legend }),
        ...(wire.axisStyle === null ? {} : { axisStyle: wire.axisStyle }),
        ...(wire.independentScales === null ? {} : { independentScales: wire.independentScales }),
        colourSlots: wire.colourSlots,
        ...(wire.hiddenSeries === null ? {} : { hiddenSeries: wire.hiddenSeries }),
        range,
        zoom: wire.zoom,
        ...(wire.scale === null ? {} : { scale: wire.scale }),
        ...(wire.yScale === null ? {} : { yScale: wire.yScale }),
        ...(wire.fileName === null ? {} : { fileName: wire.fileName }),
        sanitizeFormulas: wire.sanitizeFormulas,
        ...(hears.has('parentWithoutWidth') ? { onParentWithoutWidth: handlers.onParentWithoutWidth } : {}),
        ...(hears.has('seriesVisibilityChanged') ? { onSeriesVisibilityChanged: handlers.onSeriesVisibilityChanged } : {}),
        ...(hears.has('rangeChanged') ? { onRangeChanged: handlers.onRangeChanged } : {}),
        ...(hears.has('scaleChanged') ? { onScaleChanged: handlers.onScaleChanged } : {}),
        selected,
        sketches,
        opened: wire.opened,
        ...(sync === undefined ? {} : { sync }),
        followsSeries: wire.followsSeries,
        followedSeries: wire.followedSeries,
        marksUpdates: wire.marksUpdates,
        ...(wire.motion === null ? {} : { motion: wire.motion }),
        ...(hears.has('pointClick') ? { onPointClick: handlers.onPointClick } : {}),
        ...(hears.has('selectionChanged') ? { onSelectionChanged: handlers.onSelectionChanged } : {}),
        ...(hears.has('sketchesChanged') ? { onSketchesChanged: handlers.onSketchesChanged } : {}),
        ...(hears.has('openedChanged') ? { onOpenedChanged: handlers.onOpenedChanged } : {}),
        ...(hears.has('followedSeriesChanged') ? { onFollowedSeriesChanged: handlers.onFollowedSeriesChanged } : {}),
    };
}

function surfaceOptions(
    wire: WireSurfaceOptions, definition: SurfaceDefinition, handlers: SurfaceHandlers, slices: readonly SurfaceSlice[] | null, chrome: ChartChrome | undefined,
): SurfaceOptions {
    const hears = new Set(wire.hears);
    return {
        definition,
        width: wire.width,
        height: wire.height,
        sliceWidth: wire.sliceWidth,
        density: wire.density,
        ...(wire.title === null ? {} : { title: wire.title }),
        ...(wire.description === null ? {} : { description: wire.description }),
        view: wire.view,
        slice: wire.slice,
        slices,
        ...(chrome === undefined ? {} : { chrome }),
        ...(wire.fileName === null ? {} : { fileName: wire.fileName }),
        ...(hears.has('viewChanged') ? { onViewChanged: handlers.onViewChanged } : {}),
        ...(hears.has('sliceChanged') ? { onSliceChanged: handlers.onSliceChanged } : {}),
        ...(hears.has('slicesChanged') ? { onSlicesChanged: handlers.onSlicesChanged } : {}),
    };
}

/** A file format as .NET names it, checked at the boundary. */
function fileFormat(format: unknown): ChartFileFormat {
    if (format === 'csv' || format === 'svg' || format === 'png') return format;
    throw new TypeError(`Internal: .NET asked for a file of the format ${JSON.stringify(format)}.`);
}

/** JSON .NET wrote, in a shape the adapter's own C# writes, member for member. */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the caller names the shape .NET wrote, and so the one assertion is here
export function parsed<T>(json: string): T {
    if (typeof json !== 'string') throw new TypeError('Internal: .NET sent the bridge something other than JSON text.');
    return JSON.parse(json) as T; // oxlint-disable-line typescript/no-unsafe-type-assertion -- the shapes ExChart.Components writes; the Script Core checks what it is handed
}
