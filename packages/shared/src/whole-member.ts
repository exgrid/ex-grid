// A member of a Temporal value, read without trusting that it is what the value's tag says.

/** The member `name`, where it is a whole number; `undefined` where it is missing or is not one. */
export function wholeMember(value: object, name: string): number | undefined {
    const read: unknown = Reflect.get(value, name);
    return typeof read === 'number' && Number.isSafeInteger(read) ? read : undefined;
}
