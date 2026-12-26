// A 3D surface's toolbar (ADR-0274, ADR-0969): the surface's commands as the built-in markup draws them, or in the slot a Wrapper's Chrome draws its toolbar
// in, as a chart's are (ADR-0281, ADR-0390). Which commands there are, whether one is available and what it does are the surface's.
import { ChartSlot, type ChartChrome, type ChartCommand, type ChartToolbarSlotContext } from './chart-chrome';
import { chartWordIds } from './chart-words';
import { setText } from './table-block';

/** One of a surface's commands. */
export interface SurfaceCommand {
    /** One of `chartWordIds`' command ids. */
    readonly id: string;
    /** What it is called. */
    readonly label: string;
    readonly enabled: boolean;
    /** For one that opens something, whether it is open. */
    readonly expanded?: boolean;
    /** For a mode, whether it is on. */
    readonly pressed?: boolean;
    /** The class its built-in button carries, which the DOM contract and layer 3 name. */
    readonly cls: string;
    /** The buttons it stands with, if any: the word that names them. */
    readonly group?: string;
    readonly run: () => void;
}

/** What the toolbar shows. */
export interface SurfaceToolbarContent {
    /** Its accessible name. */
    readonly name: string;
    readonly commands: readonly SurfaceCommand[];
    /** The Chrome that draws it, if any. */
    readonly chrome: ChartChrome['toolbar'];
    readonly word: (id: string) => string;
}

// The class of a group's element, by the word that names it.
const groupClasses: ReadonlyMap<string, string> = new Map([[chartWordIds.downloads, 'ex-chart-downloads'], [chartWordIds.views, 'ex-chart-surface-views']]);

/** The toolbar above a surface, standing before `before`. */
export class SurfaceToolbar {
    readonly #before: HTMLElement;
    readonly #bar = document.createElement('div');
    readonly #buttons = new Map<string, HTMLButtonElement>();
    readonly #groups = new Map<string, HTMLSpanElement>();
    #commands: readonly SurfaceCommand[] = [];
    #slot: ChartSlot<ChartToolbarSlotContext> | null = null;

    constructor(before: HTMLElement) {
        this.#before = before;
        this.#bar.className = 'ex-chart-toolbar';
        this.#bar.setAttribute('role', 'toolbar');
        this.#bar.addEventListener('click', e => {
            const button = e.target instanceof Element ? e.target.closest('button') : null;
            this.#commands.find(c => c.enabled && this.#buttons.get(c.id) === button)?.run();
        });
        before.before(this.#bar);
    }

    /** Shows the commands as they now stand: a button already there stays the same element, so it keeps the keyboard. */
    paint({ name, commands, chrome, word }: SurfaceToolbarContent): void {
        this.#commands = commands;
        if (chrome === undefined) {
            this.#slot?.hide();
            this.#slot?.element.remove();
            this.#slot = null;
            if (!this.#bar.isConnected) {
                this.#before.before(this.#bar);
            }
            this.#paintBar(name, commands, word);
            return;
        }
        this.#bar.remove();
        if (this.#slot === null) {
            const element = document.createElement('div');
            element.className = 'ex-chart-toolbar-slot';
            this.#before.before(element);
            this.#slot = new ChartSlot<ChartToolbarSlotContext>('toolbar', element);
        }
        // Mounted again only when what it is handed changed, so a turn of the surface draws none of it (ADR-0252).
        const words = [...groupClasses.keys(), chartWordIds.periods].map(word);
        const key = JSON.stringify([name, commands.map(c => [c.id, c.label, c.enabled, c.expanded, c.pressed]), words]);
        this.#slot.show(chrome, key, standing => Object.freeze({
            name, label: word,
            commands: Object.freeze(commands.map(({ id, label, enabled, expanded, pressed }): ChartCommand => Object.freeze({
                id, label, enabled, ...(expanded === undefined ? {} : { expanded }), ...(pressed === undefined ? {} : { pressed }),
                invoke: () => {
                    // As the surface holds it then: a turn mounts nothing again.
                    const command = this.#commands.find(c => c.id === id);
                    if (standing() && command?.enabled === true) {
                        command.run();
                    }
                },
            }))),
        }));
    }

    /** Takes what a Chrome drew away. */
    destroy(): void {
        this.#slot?.hide();
        this.#slot = null;
    }

    #paintBar(name: string, commands: readonly SurfaceCommand[], word: (id: string) => string): void {
        const bar = this.#bar;
        bar.setAttribute('aria-label', name);
        for (const [id, button] of this.#buttons) {
            if (!commands.some(c => c.id === id)) {
                button.remove();
                this.#buttons.delete(id);
            }
        }
        const top: HTMLElement[] = [];
        const grouped = new Map<string, HTMLElement[]>();
        for (const command of commands) {
            const button = this.#button(command);
            if (command.group === undefined) {
                top.push(button);
                continue;
            }
            const beside = grouped.get(command.group);
            if (beside === undefined) {
                grouped.set(command.group, [button]);
                top.push(this.#group(command.group, word));
            } else {
                beside.push(button);
            }
        }
        grouped.forEach((buttons, id) => { laid(this.#group(id, word), buttons); });
        laid(bar, top);
    }

    #button({ id, cls, label, enabled, expanded, pressed }: SurfaceCommand): HTMLButtonElement {
        let button = this.#buttons.get(id);
        if (button === undefined) {
            button = document.createElement('button');
            button.type = 'button';
            button.className = `ex-chart-button ${cls}`;
            this.#buttons.set(id, button);
        }
        setText(button, label);
        button.disabled = !enabled;
        for (const [attribute, on] of [['aria-expanded', expanded], ['aria-pressed', pressed]] as const) {
            if (on !== undefined) {
                button.setAttribute(attribute, String(on));
            }
        }
        return button;
    }

    #group(id: string, word: (id: string) => string): HTMLSpanElement {
        let group = this.#groups.get(id);
        if (group === undefined) {
            const cls = groupClasses.get(id);
            if (cls === undefined) {
                throw new Error(`Internal: a surface's toolbar has no group '${id}'.`);
            }
            group = document.createElement('span');
            group.className = cls;
            group.setAttribute('role', 'group');
            this.#groups.set(id, group);
        }
        group.setAttribute('aria-label', word(id));
        return group;
    }
}

// `wanted` in this order as the children of `host`; one that stands in its place is not moved.
function laid(host: HTMLElement, wanted: readonly HTMLElement[]): void {
    let at = host.firstElementChild;
    for (const element of wanted) {
        if (at === element) {
            at = at.nextElementSibling;
        } else {
            host.insertBefore(element, at);
        }
    }
}
