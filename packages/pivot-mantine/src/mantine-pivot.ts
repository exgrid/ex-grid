// MantinePivot (ADR-0390, ADR-0030): ExPivot for React inside Mantine's Paper, its Chrome and its report grid's drawn
// in Mantine's components and its Visual Tokens mapped onto the Mantine theme by the Wrapper's stylesheet. It owns no
// geometry, no DOM inside the pivot's root and no state: it hands the pivot its Chrome, and the pivot decides the rest.

import { createElement, useMemo, type CSSProperties, type ReactElement, type Ref } from 'react';
import { Paper, type MantineRadius, type MantineShadow } from '@mantine/core';
import { MantineSizeContext, mantineChrome, mantineSizeOf } from '@ex-grid/mantine';
import { ExPivot, layPivotChrome, type ExPivotProps } from '@ex-grid/pivot-react';
import { mantinePivotChrome } from './pivot-chrome';

/** A MantinePivot's props: an ExPivot's, and the Paper's words Mantine draws it with. */
export type MantinePivotProps = ExPivotProps & {
    /** The Paper's border, Mantine's `withBorder`. */
    readonly withBorder?: boolean;
    /** The Paper's corner radius, a theme radius or a CSS length. */
    readonly radius?: MantineRadius;
    /** The Paper's shadow. */
    readonly shadow?: MantineShadow;
    /** A class for the Paper. */
    readonly className?: string;
    /** A style for the Paper. */
    readonly style?: CSSProperties;
};

/**
 * Excel's PivotTable drawn with Mantine: the Chrome slots a `chrome` prop leaves, the pivot's and its report grid's,
 * are Mantine's, and the colours follow the theme and its scheme with no render. Needs Mantine's MantineProvider above
 * it, and `@ex-grid/mantine/styles.css` and `@ex-grid/pivot-mantine/styles.css` loaded after Mantine's styles.
 */
export function MantinePivot(props: MantinePivotProps): ReactElement {
    const { withBorder, radius, shadow, className, style, chrome, ...pivot } = props;
    const density = pivot.density ?? 'compact'; // oxlint-disable-line ex-grid/no-stand-in-default -- ADR-0028: an untouched grid is compact
    // One merge per chrome handed, so a render function handed again keeps its mount (ADR-0390).
    const slots = useMemo(() => layPivotChrome(mantinePivotChrome, mantineChrome, chrome), [chrome]);
    const classes = ['mantine-ex-grid', 'mantine-ex-pivot'];
    // The report takes what the Field List leaves of the pivot's width unless it is given one (ADR-0045), so the Paper
    // round it is as wide as its container, as a Stretch grid's is, rather than as wide as its content.
    if (pivot.viewportWidth === undefined || pivot.viewportWidth === 'stretch') classes.push('mantine-ex-grid-stretch');
    if (className !== undefined) classes.push(className);
    return createElement(Paper<'div'>, {
        className: classes.join(' '),
        ...(style === undefined ? {} : { style }),
        ...(withBorder === undefined ? {} : { withBorder }),
        ...(radius === undefined ? {} : { radius }),
        ...(shadow === undefined ? {} : { shadow }),
    }, createElement(MantineSizeContext.Provider, { value: mantineSizeOf(density) },
        createElement(ExPivot, { ...pivot, chrome: slots })));
}

/** A MantinePivotFieldList's props: the Paper's, and where its element goes. */
export interface MantinePivotFieldListProps {
    /** Handed the Paper's element, for the pivot's `fieldListPlace`: a state's setter, usually. */
    readonly ref: Ref<HTMLDivElement>;
    /** The Paper's border, Mantine's `withBorder`. */
    readonly withBorder?: boolean;
    /** The Paper's corner radius, a theme radius or a CSS length. */
    readonly radius?: MantineRadius;
    /** The Paper's shadow. */
    readonly shadow?: MantineShadow;
    /** A class for the Paper. */
    readonly className?: string;
    /** A style for the Paper. */
    readonly style?: CSSProperties;
}

/**
 * A place on the page for a MantinePivot's Field List (ADR-0784), in a side panel or a drawer: a Paper with the pivot's
 * Visual Tokens on the theme, as tall as what it stands in, whose element is handed to the pivot as `fieldListPlace`.
 */
export function MantinePivotFieldList(props: MantinePivotFieldListProps): ReactElement {
    const { ref, withBorder, radius, shadow, className, style } = props;
    return createElement(Paper<'div'>, {
        ref,
        className: ['mantine-ex-grid', 'mantine-ex-grid-stretch', 'mantine-ex-pivot', 'mantine-ex-pivot-place', ...(className === undefined ? [] : [className])].join(' '),
        ...(style === undefined ? {} : { style }),
        ...(withBorder === undefined ? {} : { withBorder }),
        ...(radius === undefined ? {} : { radius }),
        ...(shadow === undefined ? {} : { shadow }),
    });
}
