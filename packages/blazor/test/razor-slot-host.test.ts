// @vitest-environment happy-dom
// The Shared Script's Razor slot host (ADR-0410, ADR-0411) for a product with neither a Settled Mark nor an Input
// Order, as ExChart's is: a kind registered by name is mounted, crossed and wired, and a slot of no registered kind is
// refused; and the options a product still being made is held through. The grid's kinds over the host are
// razor-slots.test.ts'.
import { describe, expect, it, vi } from 'vitest';
import type { DotNetCalls } from '../src/held-messages';
import { drawnVersionAttribute, RazorSlotHost, slotHostOptionsOf, type RazorSlotKind, type SlotHostProduct } from '../src/razor-slot-host';

class FakeDotNet implements DotNetCalls {
    readonly calls: { readonly method: string; readonly args: readonly unknown[] }[] = [];

    invokeMethodAsync(method: string, ...args: readonly unknown[]): Promise<unknown> {
        this.calls.push({ method, args });
        return Promise.resolve(null);
    }
}

interface Toolbar {
    readonly name: string;
    readonly invoked: string[];
}

/** A toolbar whose context never changes under its contents: each button invokes its command. */
const toolbarKind: RazorSlotKind<Toolbar> = {
    takesKeyboard: false,
    data: toolbar => ({ json: JSON.stringify({ name: toolbar.name }), drawn: undefined, memo: undefined }),
    wire: (contents, toolbar) => {
        const press = (event: Event): void => {
            const target = event.target;
            if (target instanceof HTMLElement && target.dataset['exCommand'] !== undefined) toolbar.invoked.push(target.dataset['exCommand']);
        };
        contents.addEventListener('click', press);
        return () => { contents.removeEventListener('click', press); };
    },
};

function rendered(markup: string, version: number): HTMLElement {
    const holder = document.createElement('div');
    holder.hidden = true;
    const contents = document.createElement('div');
    contents.innerHTML = markup;
    contents.setAttribute(drawnVersionAttribute, String(version));
    holder.append(contents);
    document.body.append(holder);
    return contents;
}

describe('a Razor slot host without a Settled Mark or an Input Order', () => {
    it('ADR-0410 section 1: a registered kind is mounted, crossed by name and wired once its contents stand', () => {
        const dotnet = new FakeDotNet();
        const host = new RazorSlotHost(dotnet, new Map([['toolbar', toolbarKind]]));
        const slot = document.createElement('div');
        document.body.append(slot);
        const toolbar: Toolbar = { name: 'Sales', invoked: [] };
        const mount = host.mounts(['toolbar'])['toolbar'];
        if (mount === undefined) throw new Error('No mount for the toolbar.');
        mount(slot, toolbar);
        expect(dotnet.calls).toEqual([{ method: 'MountSlot', args: [1, 1, 'toolbar', '{"name":"Sales"}'] }]);

        const contents = rendered('<button data-ex-command="export">Export</button>', 1);
        host.rendered(1, 1, contents);
        expect(contents.parentElement).toBe(slot);
        contents.querySelector('button')?.click();
        expect(toolbar.invoked).toEqual(['export']);
    });

    it('ADR-0410 section 1: contents drawn again in a slot outside the page, which Blazor cannot find there, are the contents standing', () => {
        const host = new RazorSlotHost(new FakeDotNet(), new Map([['toolbar', toolbarKind]]));
        // A slot the core made and has not put in the page: a band with nothing to show.
        const slot = document.createElement('div');
        const toolbar: Toolbar = { name: 'Sales', invoked: [] };
        const mount = host.mounts(['toolbar'])['toolbar'];
        if (mount === undefined) throw new Error('No mount for the toolbar.');
        mount(slot, toolbar);
        const contents = rendered('<button data-ex-command="export">Export</button>', 1);
        host.rendered(1, 1, contents);
        expect(contents.parentElement).toBe(slot);

        host.rendered(1, 2, null);
        expect(contents.parentElement).toBe(slot);
        contents.querySelector('button')?.click();
        expect(toolbar.invoked).toEqual(['export']);
    });

    it('ADR-0410 section 1: a slot .NET drew no element for, which has no contents standing, or whose contents stand in the page, is refused by name', () => {
        const host = new RazorSlotHost(new FakeDotNet(), new Map([['toolbar', toolbarKind]]));
        const mount = host.mounts(['toolbar'])['toolbar'];
        if (mount === undefined) throw new Error('No mount for the toolbar.');
        const slot = document.createElement('div');
        mount(slot, { name: 'Sales', invoked: [] });
        expect(() => { host.rendered(1, 1, null); }).toThrow('.NET rendered no element for the slot 1.');
        // Contents in the page are found wherever they stand: not found, they are not the ones .NET drew.
        document.body.append(slot);
        host.rendered(1, 1, rendered('<button data-ex-command="export">Export</button>', 1));
        expect(() => { host.rendered(1, 2, null); }).toThrow('.NET rendered no element for the slot 1.');
        slot.remove();
    });

    it('ADR-0410 section 1: a slot of no kind the product registered is refused by name', () => {
        const host = new RazorSlotHost(new FakeDotNet(), new Map([['toolbar', toolbarKind]]));
        expect(host.fills('menu')).toBe(false);
        expect(() => host.mounts(['menu'])).toThrow('.NET named \'menu\' as a slot its Chrome fills, of no kind the product registered.');
    });

    it('ADR-0410 section 1: a kind that takes the keyboard is refused by a host with no Input Order to hold the inputs', () => {
        const menuKind: RazorSlotKind<Toolbar> = { ...toolbarKind, takesKeyboard: true };
        expect(() => new RazorSlotHost(new FakeDotNet(), new Map([['menu', menuKind]]))).toThrow('the slot \'menu\' takes the keyboard');
    });
});

describe('an input made on contents .NET patched ahead of their wiring', () => {
    interface Changing extends Toolbar {
        again: (() => void) | undefined;
    }

    /** A toolbar drawn again as it changes, whose wiring takes a press on contents newer than itself `later`. */
    const changingKind: RazorSlotKind<Changing> = {
        takesKeyboard: false,
        data: toolbar => ({ json: JSON.stringify({ name: toolbar.name }), drawn: undefined, memo: undefined }),
        subscribe: (toolbar, again) => { toolbar.again = again; return () => { toolbar.again = undefined; }; },
        wire: (contents, toolbar, _answered, _drawn, later) => {
            const wiredFor = contents.getAttribute(drawnVersionAttribute);
            const press = (event: Event): void => {
                const target = event.target;
                if (!(target instanceof HTMLElement) || target.dataset['exCommand'] === undefined) return;
                const command = target.dataset['exCommand'];
                if (contents.getAttribute(drawnVersionAttribute) === wiredFor) toolbar.invoked.push(command);
                else later(() => { toolbar.invoked.push(`${command}, wired for ${String(contents.getAttribute(drawnVersionAttribute))}`); });
            };
            contents.addEventListener('click', press);
            return () => { contents.removeEventListener('click', press); };
        },
    };

    function standing(): { readonly host: RazorSlotHost; readonly toolbar: Changing; readonly contents: HTMLElement; readonly order: (handling: () => void | PromiseLike<void>) => void; readonly unmount: () => void } {
        // An Input Order that takes each handling once the one before it has settled, as a grid's does.
        let last: Promise<void> = Promise.resolve();
        const order = (handling: () => void | PromiseLike<void>): void => { last = last.then(() => handling()); };
        const host = new RazorSlotHost(new FakeDotNet(), new Map([['toolbar', changingKind]]), { order });
        const slot = document.createElement('div');
        document.body.append(slot);
        const toolbar: Changing = { name: 'Sales', invoked: [], again: undefined };
        const mount = host.mounts(['toolbar'])['toolbar'];
        if (mount === undefined) throw new Error('No mount for the toolbar.');
        const unmount = mount(slot, toolbar);
        const contents = rendered('<button data-ex-command="export">Export</button>', 1);
        host.rendered(1, 1, contents);
        // Changed: .NET is handed the data numbered 2, and Blazor patches them in a round trip before .NET says so.
        toolbar.again?.();
        contents.setAttribute(drawnVersionAttribute, '2');
        contents.insertAdjacentHTML('beforeend', '<button data-ex-command="print">Print</button>');
        return { host, toolbar, contents, order, unmount };
    }

    it('ADR-0410 section 2, ADR-0240: it is taken once the contents are wired for what they show, before any input made after it', async () => {
        const { host, toolbar, contents, order } = standing();
        contents.querySelector<HTMLElement>('[data-ex-command="print"]')?.click();
        order(() => { toolbar.invoked.push('made after'); });
        await Promise.resolve();
        expect(toolbar.invoked).toEqual([]);
        host.rendered(1, 2, contents);
        await vi.waitFor(() => { expect(toolbar.invoked).toEqual(['print, wired for 2', 'made after']); });
    });

    it('ADR-0410 section 2: one whose contents were drawn again before its wiring came is taken by the wiring of what they show, which judges it', async () => {
        const { host, toolbar, contents, order } = standing();
        contents.querySelector<HTMLElement>('[data-ex-command="print"]')?.click();
        order(() => { toolbar.invoked.push('made after'); });
        // Changed again before the wiring came: the wiring stands for what the contents show.
        toolbar.again?.();
        contents.setAttribute(drawnVersionAttribute, '3');
        host.rendered(1, 2, contents);
        await vi.waitFor(() => { expect(toolbar.invoked).toEqual(['print, wired for 3', 'made after']); });
    });

    it('ADR-0410 section 5, ADR-0240: a slot that takes the keyboard, mounted as it is taken, holds the inputs made after it until its contents stand', async () => {
        // A press on a field's entry, drawn again ahead of its wiring, opens the field's menu: the keys typed meanwhile
        // are the menu's, taken once it stands (pivot.spec's Enter typed at once on an entry, under the mud Chrome).
        let last: Promise<void> = Promise.resolve();
        const order = (handling: () => void | PromiseLike<void>): void => { last = last.then(() => handling()); };
        interface Entry { readonly invoked: string[]; again: (() => void) | undefined; open: () => void }
        const entryKind: RazorSlotKind<Entry> = {
            takesKeyboard: false,
            data: () => ({ json: '{}', drawn: undefined, memo: undefined }),
            subscribe: (entry, again) => { entry.again = again; return () => { entry.again = undefined; }; },
            wire: (contents, entry, _answered, _drawn, later) => {
                const wiredFor = contents.getAttribute(drawnVersionAttribute);
                const press = (): void => {
                    if (contents.getAttribute(drawnVersionAttribute) === wiredFor) entry.open();
                    else later(() => { entry.open(); });
                };
                contents.addEventListener('click', press);
                return () => { contents.removeEventListener('click', press); };
            },
        };
        const menuKind: RazorSlotKind<Entry> = {
            takesKeyboard: true,
            data: () => ({ json: '{}', drawn: undefined, memo: undefined }),
            wire: (_contents, entry) => { entry.invoked.push('menu stands'); return () => undefined; },
        };
        const host = new RazorSlotHost(new FakeDotNet(), new Map<string, RazorSlotKind<Entry>>([['entry', entryKind], ['menu', menuKind]]), { order, keyboardBack: () => undefined });
        const mounts = host.mounts(['entry', 'menu']);
        const mountEntry = mounts['entry'];
        const mountMenu = mounts['menu'];
        if (mountEntry === undefined || mountMenu === undefined) throw new Error('No mount for the entry or the menu.');
        const slot = document.createElement('div');
        const menuSlot = document.createElement('div');
        document.body.append(slot, menuSlot);
        const entry: Entry = { invoked: [], again: undefined, open: () => { mountMenu(menuSlot, entry); } };
        mountEntry(slot, entry);
        const contents = rendered('<button>Options for Region</button>', 1);
        host.rendered(1, 1, contents);
        entry.again?.();
        contents.setAttribute(drawnVersionAttribute, '2');

        contents.querySelector('button')?.click();
        order(() => { entry.invoked.push('Enter typed at once'); });
        host.rendered(1, 2, contents);
        await new Promise(resolve => { setTimeout(resolve, 0); });
        expect(entry.invoked).toEqual([]);
        host.rendered(2, 1, rendered('<button>Move Down</button>', 1));
        await vi.waitFor(() => { expect(entry.invoked).toEqual(['menu stands', 'Enter typed at once']); });
    });

    it('ADR-0410 section 2: one whose slot goes before the wiring comes is taken nowhere, and holds nothing after it', async () => {
        const { toolbar, contents, order, unmount } = standing();
        contents.querySelector<HTMLElement>('[data-ex-command="print"]')?.click();
        order(() => { toolbar.invoked.push('made after'); });
        unmount();
        await vi.waitFor(() => { expect(toolbar.invoked).toEqual(['made after']); });
    });
});

describe('the keys that toggle a control in a Razor slot', () => {
    it('ADR-0410 section 3: Space on a checkbox stays the browser\'s, never reaching a component library\'s handler above the contents', () => {
        const host = new RazorSlotHost(new FakeDotNet(), new Map([['toolbar', toolbarKind]]));
        const slot = document.createElement('div');
        document.body.append(slot);
        const mount = host.mounts(['toolbar'])['toolbar'];
        if (mount === undefined) throw new Error('No mount for the toolbar.');
        mount(slot, { name: 'Sales', invoked: [] });
        const contents = rendered('<input type="checkbox"><input type="text">', 1);
        host.rendered(1, 1, contents);
        const heard: string[] = [];
        const hear = (event: KeyboardEvent): void => {
            if (!(event.target instanceof HTMLInputElement)) throw new Error('A key on no input.');
            heard.push(`${event.target.type} ${event.key}`);
        };
        document.addEventListener('keydown', hear);
        try {
            for (const input of contents.querySelectorAll('input')) {
                for (const key of [' ', 'Delete', 'Enter']) input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
            }
        } finally {
            document.removeEventListener('keydown', hear);
        }
        expect(heard).toEqual(['checkbox Enter', 'text  ', 'text Delete', 'text Enter']);
    });
});

describe('a checkbox .NET draws from the data', () => {
    interface List { ticked: readonly (boolean | undefined)[]; again: (() => void) | undefined }

    const listKind: RazorSlotKind<List, readonly (boolean | undefined)[]> = {
        takesKeyboard: false,
        data: list => ({ json: JSON.stringify(list.ticked.map(String)), drawn: list.ticked, memo: undefined }),
        subscribe: (list, again) => { list.again = again; return () => { list.again = undefined; }; },
        wire: () => () => undefined,
        ticks: drawn => ({ 'data-tick': index => drawn[Number(index)] }),
    };

    /** A list standing, drawn from `ticked`: the second box is marked on an element that holds it, as a component library places an attribute. */
    function standing(...ticked: readonly (boolean | undefined)[]): { readonly host: RazorSlotHost; readonly list: List; readonly contents: HTMLElement; readonly boxes: readonly HTMLInputElement[] } {
        const host = new RazorSlotHost(new FakeDotNet(), new Map([['list', listKind]]));
        const slot = document.createElement('div');
        document.body.append(slot);
        const list: List = { ticked, again: undefined };
        const mount = host.mounts(['list'])['list'];
        if (mount === undefined) throw new Error('No mount for the list.');
        mount(slot, list);
        const contents = rendered('<input type="checkbox" data-tick="0"><label data-tick="1"><input type="checkbox"></label><input type="checkbox">', 1);
        host.rendered(1, 1, contents);
        return { host, list, contents, boxes: [...contents.querySelectorAll('input')] };
    }

    it('ADR-0410 section 2: says what the data last sent say once they are drawn, though it was pressed on the way and .NET, whose data for it are the same, wrote nothing', () => {
        const { host, list, contents, boxes } = standing(true, true);
        expect(boxes.map(box => box.checked)).toEqual([true, true, false]);
        // Unticked by a press, and ticked again by (Select All) before .NET drew either: the one drawing of both leaves the box alone.
        boxes[1]?.click();
        list.ticked = [true, false];
        list.again?.();
        list.ticked = [true, true];
        list.again?.();
        contents.setAttribute(drawnVersionAttribute, '3');
        host.rendered(1, 3, contents);
        expect(boxes.map(box => box.checked)).toEqual([true, true, false]);
    });

    it('ADR-0410 section 2: keeps what a press made it while the data that press sent are still to be drawn', () => {
        const { host, list, contents, boxes } = standing(true, true);
        boxes[0]?.click();
        list.ticked = [false, true];
        list.again?.();
        boxes[1]?.click();
        list.ticked = [false, false];
        list.again?.();
        // The first press is drawn, the second is not: its box says already what it was made.
        contents.setAttribute(drawnVersionAttribute, '2');
        host.rendered(1, 2, contents);
        expect(boxes.map(box => box.checked)).toEqual([false, false, false]);
    });

    it('ADR-0410 section 2: one that stands for some ticked and some not is told as mixed, as the built-in panel tells it', () => {
        const { host, list, contents, boxes } = standing(undefined, true);
        expect(boxes.map(box => box.indeterminate)).toEqual([true, false, false]);
        list.ticked = [true, true];
        list.again?.();
        contents.setAttribute(drawnVersionAttribute, '2');
        host.rendered(1, 2, contents);
        expect(boxes.map(box => [box.checked, box.indeterminate])).toEqual([[true, false], [true, false], [false, false]]);
    });

    it('ADR-0410 section 2: one the kind does not name is the contents\' own, and is left as it is', () => {
        const { host, list, contents, boxes } = standing(true, true);
        boxes[2]?.click();
        list.ticked = [false, true];
        list.again?.();
        contents.setAttribute(drawnVersionAttribute, '2');
        host.rendered(1, 2, contents);
        expect(boxes.map(box => box.checked)).toEqual([false, true, true]);
    });
});

describe('the options over a product being made', () => {
    it('ADR-0410 section 5: a hold or an order taken while the product is made holds it once it stands, before the task ends; handing the keyboard back then is a defect', async () => {
        const made: { product: SlotHostProduct | undefined } = { product: undefined };
        const options = slotHostOptionsOf(() => made.product, 'grid');
        const slot = document.createElement('div');
        let held = 0;
        const released: string[] = [];
        const ordered: Promise<void>[] = [];
        const release = options.hold?.(slot);
        options.order?.(() => Promise.resolve(), slot);
        expect(() => { options.keyboardBack?.(slot); }).toThrow('Internal: a Razor slot held the keyboard while the grid was being made.');
        made.product = {
            holdSettled: () => { held += 1; return () => { released.push('held'); }; },
            inOrder: handling => {
                const handled = Promise.resolve(handling());
                ordered.push(handled);
                return handled;
            },
            focus: () => undefined,
        };
        await Promise.resolve();
        expect([held, ordered.length]).toEqual([1, 1]);
        release?.();
        expect(released).toEqual(['held']);

        // Let go before the product stood: nothing is held for it.
        made.product = undefined;
        const early = options.hold?.(slot);
        early?.();
        made.product = { holdSettled: () => { held += 1; return () => undefined; }, inOrder: () => Promise.resolve(), focus: () => undefined };
        await Promise.resolve();
        expect(held).toBe(1);
    });
});
