// The attributes a pass writes on the elements the grid keeps from pass to pass (ADR-0003).

import { writeStyle } from './own-styles';

/** Writes an attribute only where its value changed since it was last written, so a pass that changes nothing touches nothing. */
export class WrittenAttributes {
    // The value last written, by the element's key and the attribute's name; none where the attribute was taken away.
    readonly #written = new Map<string, string>();

    /** Writes `name` on the element known here as `key`, or takes it away where `value` is undefined. */
    write(element: HTMLElement, key: string, name: string, value: string | undefined): void {
        const slot = `${key}:${name}`;
        if (this.#written.get(slot) === value) return;
        if (value === undefined) this.#written.delete(slot);
        else this.#written.set(slot, value);
        if (name === 'style') writeStyle(element, value);
        else if (value === undefined) element.removeAttribute(name);
        else element.setAttribute(name, value);
    }
}
