// What `npm run compat` must find a browser the check holds the packages to without, one line each. It is read, never
// built or run.
export function later(work: () => void): void {
    requestIdleCallback(work); // expect: requestIdleCallback
}

export function settled(list: HTMLDivElement | null, tell: () => void): void {
    list?.addEventListener('scrollend', tell); // expect: Element scrollend
    list?.addEventListener('scroll', tell);
}

export function datesByName(): unknown {
    return Reflect.get(globalThis, 'Temporal'); // expect: Temporal
}

export function asked(): boolean {
    return 'Temporal' in globalThis; // expect: Temporal
}

export function faces(event: FontFaceSetLoadEvent): number {
    return event.fontfaces.length; // expect: FontFaceSetLoadEvent.fontfaces
}

// Another's member of the same name is not the browser's.
export function named(event: { readonly fontfaces: readonly string[] }): number {
    return event.fontfaces.length;
}

// Every supported browser has these.
export function sorted(list: readonly number[], signals: readonly AbortSignal[]): unknown {
    return [list.toSorted(), AbortSignal.any([...signals])];
}
