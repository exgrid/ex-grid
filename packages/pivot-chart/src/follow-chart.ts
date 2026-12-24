// A Pivot Chart that follows its report (ADR-0752 section 9), as ExPivot.Chart's PivotChartFollower follows it: one
// question at a time, the newest layout's answer the only one shown, and a change of the data told meanwhile asked about
// once.

import type { PivotLayout, PivotReportSource } from '@ex-grid/pivot-engine';
import type { PivotChart, PivotChartOptions } from './chart-contract';
import { askChart } from './read-chart';

/** What a followed chart tells (ADR-0752 section 9). */
export interface PivotChartFollowOptions {
    /** Takes each chart: the first, and one after each layout and each change of the data. */
    readonly onChart: (chart: PivotChart) => void;
    /** Takes why a chart was not made: a `PivotChartError`, or whatever the source threw. The last chart still stands, so
     * say this beside it. */
    readonly onFailed: (error: unknown) => void;
}

/** A chart that follows a report source. */
export interface PivotChartFollowing {
    /** Makes the chart of `layout` from now on. Until its chart is told, the last one stands; an answer to an earlier
     * layout is dropped, whenever it arrives. */
    follow(layout: PivotLayout, options?: PivotChartOptions): void;
    /** Stops for good: nothing is told after it. */
    stop(): void;
}

/** What is asked: a layout and how it is drawn. */
interface Asked {
    readonly layout: PivotLayout;
    readonly options: PivotChartOptions;
}

/** A question that is out, and how many changes had been told when it was asked. */
interface Question {
    readonly controller: AbortController;
    readonly changes: number;
}

class Follower implements PivotChartFollowing {
    readonly #source: PivotReportSource;
    readonly #told: PivotChartFollowOptions;
    readonly #unsubscribe: () => void;
    #asked: Asked | undefined;
    #out: Question | undefined;
    /** The changes of the data told so far, and how many of them the last answer was asked after. */
    #changes = 0;
    #answered = 0;
    #stopped = false;

    constructor(source: PivotReportSource, told: PivotChartFollowOptions) {
        this.#source = source;
        this.#told = told;
        this.#unsubscribe = source.subscribe(() => {
            this.#changes++;
            // A question that is out is let finish: replacing it at every tick would never show an answer.
            if (this.#out === undefined) this.#ask();
        });
    }

    follow(layout: PivotLayout, options: PivotChartOptions = {}): void {
        if (this.#stopped) throw new Error('A chart that was stopped follows nothing more.');
        this.#asked = { layout, options };
        this.#out?.controller.abort();
        this.#ask();
    }

    stop(): void {
        this.#stopped = true;
        this.#unsubscribe();
        this.#out?.controller.abort();
        this.#out = undefined;
    }

    #ask(): void {
        if (this.#asked === undefined) return;
        const question: Question = { controller: new AbortController(), changes: this.#changes };
        this.#out = question;
        void this.#answer(this.#asked, question);
    }

    async #answer({ layout, options }: Asked, question: Question): Promise<void> {
        // A source that cannot name its changes answers what it holds until it is asked for its data again (ADR-0153).
        const refresh = this.#source.updateMode === 'fullRefresh' && this.#changes > this.#answered;
        let tell: () => void;
        try {
            const chart = await askChart(this.#source, layout, { ...options, signal: question.controller.signal }, refresh);
            tell = () => {
                this.#answered = question.changes;
                this.#told.onChart(chart);
            };
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- told to the Consumer below, who says it beside the last chart
            tell = () => { this.#told.onFailed(error); };
        }
        // A newer layout has asked its own question, or the chart was stopped: this answer is nobody's.
        if (this.#out !== question) return;
        this.#out = undefined;
        try {
            tell();
        } finally {
            this.#askAfter(question);
        }
    }

    // Asks about whatever changed while a question was out, once, unless the Consumer asked again when it was told.
    #askAfter(answered: Question): void {
        if (this.#out === undefined && !this.#stopped && this.#changes > answered.changes) this.#ask();
    }
}

/**
 * A chart that follows a report source: it is made again when {@link PivotChartFollowing.follow} gives a layout and when
 * the source says its data changed (ADR-0752 section 9). The newest layout wins whatever order the answers come back in,
 * and changes that come faster than a report is computed are asked about together, once the question that is out is
 * answered. Call `stop` when the chart leaves the page.
 *
 * Give the chart a report source of its own, over the Pivot Source the pivot shows: a report source is one report's
 * state, and two layouts asked of one would take each other's held versions and Change Highlight away.
 */
export function followPivotChart(source: PivotReportSource, options: PivotChartFollowOptions): PivotChartFollowing {
    return new Follower(source, options);
}
