// The typed arrays a file is read through, one function for each kind of array. A read in the loop over a file's
// bytes goes through one of these rather than through `elementAt`: a JavaScript engine compiles a function once for
// every caller, so one handed strings, numbers and lists alike is compiled for all of them and costs several times
// what the read does (measured 2026-12-26). A place outside the array throws, as `elementAt`'s does.

function outside(index: number, length: number): never {
    throw new RangeError(`Internal: ${index} lies outside an array of ${length}.`);
}

export function byteAt(bytes: Uint8Array, index: number): number {
    const value = bytes[index];
    return value === undefined ? outside(index, bytes.length) : value;
}

export function int32At(values: Int32Array, index: number): number {
    const value = values[index];
    return value === undefined ? outside(index, values.length) : value;
}

export function uint32At(values: Uint32Array, index: number): number {
    const value = values[index];
    return value === undefined ? outside(index, values.length) : value;
}

export function uint16At(values: Uint16Array, index: number): number {
    const value = values[index];
    return value === undefined ? outside(index, values.length) : value;
}

export function doubleAt(values: Float64Array, index: number): number {
    const value = values[index];
    return value === undefined ? outside(index, values.length) : value;
}
