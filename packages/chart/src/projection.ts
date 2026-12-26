// The projections a map is drawn on (ADR-0961), on which every area is true. The port of the C# engine's `Projections`, held to it by the shared cases under tests/cases/chart/.

/** Where positions of the globe stand on a plane, right and down, the globe's radius being 1. */
export interface Projection {
    /** The meridian and the parallel it is drawn about; an azimuthal projection's middle, and `null` for the whole globe. */
    readonly middle: readonly [longitude: number, latitude: number] | null;
    /** Where a position stands. */
    readonly at: (longitude: number, latitude: number) => readonly [x: number, y: number];
}

const radians = (degrees: number): number => degrees * Math.PI / 180;

/** The cosine of the angle between a position and the middle an azimuthal projection is drawn about. */
export function nearness([aroundX, aroundY]: readonly [longitude: number, latitude: number], longitude: number, latitude: number): number {
    const [f0, f] = [radians(aroundY), radians(latitude)];
    return Math.sin(f0) * Math.sin(f) + Math.cos(f0) * Math.cos(f) * Math.cos(radians(longitude - aroundX));
}

/** Lambert's azimuthal equal-area projection about `middle`. */
export function azimuthal(middle: readonly [longitude: number, latitude: number]): Projection {
    const [l0, f0] = [radians(middle[0]), radians(middle[1])];
    const [sin0, cos0] = [Math.sin(f0), Math.cos(f0)];
    return Object.freeze({
        middle,
        at: (longitude: number, latitude: number): readonly [number, number] => {
            const [l, f] = [radians(longitude) - l0, radians(latitude)];
            const [sin, cos, along] = [Math.sin(f), Math.cos(f), Math.cos(l)];
            // The point opposite the middle is all of the edge, and stands at none of it.
            const k = Math.sqrt(2 / Math.max(1e-12, 1 + sin0 * sin + cos0 * cos * along));
            return [k * cos * Math.sin(l), -k * (cos0 * sin - sin0 * cos * along)];
        },
    });
}

const [a1, a2, a3, a4] = [1.340264, -0.081106, 0.000893, 0.003796];
const half3 = Math.sqrt(3) / 2;

/** The Equal Earth projection of Šavrič, Patterson and Jenny (2018), about the meridian of Greenwich. */
export const equalEarth: Projection = Object.freeze({
    middle: null,
    at: (longitude: number, latitude: number): readonly [number, number] => {
        const t = Math.asin(half3 * Math.sin(radians(latitude)));
        const [t2, t6] = [t * t, t * t * t * t * t * t];
        return [
            radians(longitude) * Math.cos(t) / (half3 * (a1 + 3 * a2 * t2 + t6 * (7 * a3 + 9 * a4 * t2))),
            -t * (a1 + a2 * t2 + t6 * (a3 + a4 * t2)),
        ];
    },
});
