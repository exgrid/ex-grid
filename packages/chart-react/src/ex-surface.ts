// The React Framework Adapter of ExChart's 3D surface (ADR-0370 section 1, ADR-0274): it renders the element
// the surface's Script Core draws into, hands the core its props, and destroys it with the component. The
// view and the slices reach the Consumer through the props' events and come back as props (ADR-0272).

import { createElement, Fragment, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type Ref } from 'react';
import { createSurface, type ChartFileFormat, type SurfaceHandle, type SurfaceOptions } from '@ex-grid/chart';
import { useGridPortals } from '@ex-grid/react';
import { chartChromeMounts, type ChartMountsMade, type ExChartChrome } from './ex-chart';

/** What a ref to an ExSurface reaches: the surface's own saves, and its drawing as SVG text (ADR-0282). */
export interface ExSurfaceApi {
    /** Saves the drawing as it stands; false where the surface saves none (`SurfaceHandle.download`). */
    download(format: ChartFileFormat): Promise<boolean>;
    /** The drawing as it stands as SVG text, its colours resolved (`SurfaceHandle.svgText`). */
    svgText(): string | undefined;
}

/** An ExSurface's props: the Script Core's options, whole, its `chrome` as render functions, and a ref to its saves. */
export type ExSurfaceProps = Omit<SurfaceOptions, 'chrome'> & {
    /** What draws its toolbar, and the toolbar and the menu of its slices' chart, in place of the built-in markup (ADR-0969): the Chrome an ExChart takes. */
    readonly chrome?: ExChartChrome;
    /** Reaches the surface's saves. */
    readonly ref?: Ref<ExSurfaceApi>;
};

/**
 * A 3D surface of a Surface Definition, turned, zoomed and panned by the user, with the slices clicked drawn
 * beside it. The element it renders is the surface's instance root, which the Script Core owns.
 */
export function ExSurface(props: ExSurfaceProps): ReactElement {
    const { ref, chrome, ...given } = props;
    const element = useRef<HTMLDivElement>(null);
    const surface = useRef<SurfaceHandle | undefined>(undefined);
    const portals = useGridPortals();
    // A render function handed again keeps its mount function, as an ExChart's does.
    const [made] = useState<ChartMountsMade>(() => ({}));
    const mounts = useMemo(() => chartChromeMounts(chrome, portals, made), [chrome, portals, made]);
    const options: SurfaceOptions = mounts === undefined ? given : { ...given, chrome: mounts };
    // Unmounted, the surface answers as a destroyed one does: no drawing and no save.
    useImperativeHandle(ref, () => ({
        download: (format: ChartFileFormat) => (surface.current === undefined ? Promise.resolve(false) : surface.current.download(format)),
        svgText: () => surface.current?.svgText(),
    }), []);
    // Drawn before the browser paints, so a mounted surface is never seen empty.
    useLayoutEffect(() => {
        const root = element.current;
        if (root === null) throw new Error('Internal: React mounted no element for the surface to draw into.');
        if (surface.current === undefined) {
            portals.begin();
            surface.current = createSurface(root, options);
        } else {
            surface.current.update(options);
        }
    });
    useLayoutEffect(() => () => {
        // The portals go first, as an ExChart's do.
        portals.end();
        surface.current?.destroy();
        surface.current = undefined;
    }, [portals]);
    return createElement(Fragment, null, createElement('div', { ref: element }), ...portals.elements());
}
