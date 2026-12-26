// The regular expressions of REGEXTEST, REGEXEXTRACT and REGEXREPLACE (C#'s RegularExpression.cs; ADR-0842). Excel
// reads PCRE2's. Neither platform's own engine does, and the two differ, so both engines carry this one: PCRE2's
// syntax read into a small program, run by backtracking in PCRE2's order, with a limit on its steps. What is
// not read here, and a character PCRE2 takes one way or another by options Excel does not publish, is refused.
import { isAsciiDigit, isAsciiLetter, isAsciiLetterOrDigit } from '../dotnet';
import { elementAt, unreachable } from '../must';

/** Thrown where a pattern, or a text it meets, has no one answer; the function that reads the pattern refuses. */
export class RegularExpressionRefused extends Error {}

function refuse(): never {
    throw new RegularExpressionRefused('Internal: a regular expression is refused.');
}

type ClassName = 'digit' | 'word' | 'space' | 'alpha' | 'alnum' | 'upper' | 'lower' | 'punct' | 'xdigit';

/** One character's place: ranges of UTF-16 units and named classes, all negated or none. */
interface CharacterSet {
    readonly ranges: readonly (readonly [number, number])[];
    readonly classes: readonly { readonly name: ClassName; readonly negated: boolean }[];
    readonly negated: boolean;
    readonly ignoreCase: boolean;
}

type Assertion = 'start' | 'lineStart' | 'end' | 'lineEnd' | 'textEnd' | 'wordEdge' | 'notWordEdge';

type Node =
    | { readonly kind: 'set'; readonly set: CharacterSet }
    | { readonly kind: 'any'; readonly newLines: boolean }
    | { readonly kind: 'assert'; readonly assertion: Assertion }
    | { readonly kind: 'sequence'; readonly parts: readonly Node[] }
    | { readonly kind: 'choice'; readonly options: readonly Node[] }
    | { readonly kind: 'capture'; readonly group: number; readonly inner: Node }
    | { readonly kind: 'repeat'; readonly inner: Node; readonly least: number; readonly most: number; readonly lazy: boolean }
    | { readonly kind: 'atomic'; readonly inner: Node }
    | { readonly kind: 'look'; readonly inner: Node; readonly behind: boolean; readonly negated: boolean }
    | { readonly kind: 'again'; readonly group: number; readonly ignoreCase: boolean };

type Instruction =
    | { readonly op: 'set'; readonly set: CharacterSet }
    | { readonly op: 'any'; readonly newLines: boolean }
    | { readonly op: 'assert'; readonly assertion: Assertion }
    | { op: 'split'; first: number; second: number }
    | { op: 'jump'; to: number }
    | { readonly op: 'save'; readonly slot: number }
    | { op: 'moved'; readonly slot: number; stuck: number }
    | { readonly op: 'atomic'; readonly program: Program }
    | { readonly op: 'look'; readonly program: Program; readonly negated: boolean; readonly behind: readonly [number, number] | undefined }
    | { readonly op: 'again'; readonly group: number; readonly ignoreCase: boolean };

type Program = readonly Instruction[];

const mostInstructions = 5000;
const mostSteps = 1_000_000;
const mostDepth = 60;
const mostRepeats = 65_535;
const mostBehind = 255;

const [newLine, carriageReturn] = [0x0A, 0x0D];

function isSurrogate(c: number): boolean {
    return c >= 0xD800 && c <= 0xDFFF;
}

/** The characters outside ASCII that every folding leaves alone: Japanese and Chinese writing and its punctuation, Hangul, full-width signs and digits, half-width kana. */
const uncased: readonly (readonly [number, number])[] = [[0x2010, 0x203E], [0x3000, 0x9FFF], [0xAC00, 0xD7A3], [0xFF01, 0xFF20], [0xFF61, 0xFF9F]];

/** Whether no case folding changes the character: ASCII's folding is known, so of the others only those listed. */
export function isUncased(c: number): boolean {
    return c < 0x80 ? !isAsciiLetter(c) : uncased.some(([from, to]) => c >= from && c <= to);
}

/** Whether a case-blind comparison of the text has one answer: ASCII, and characters without case. */
export function foldsKnown(text: string): boolean {
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) >= 0x80 && !isUncased(text.charCodeAt(i))) return false;
    return true;
}

/** The first of the ten digits of each writing that has its own, below U+10000. */
const digitZeros: readonly number[] = [
    0x660, 0x6F0, 0x7C0, 0x966, 0x9E6, 0xA66, 0xAE6, 0xB66, 0xBE6, 0xC66, 0xCE6, 0xD66, 0xDE6, 0xE50, 0xED0, 0xF20, 0x1040, 0x1090,
    0x17E0, 0x1810, 0x1946, 0x19D0, 0x1A80, 0x1A90, 0x1B50, 0x1BB0, 0x1C40, 0x1C50, 0xA620, 0xA8D0, 0xA900, 0xA9D0, 0xA9F0, 0xAA50,
    0xABF0, 0xFF10,
];

const spacesBeyondAscii: readonly (readonly [number, number])[] = [
    [0x85, 0x85], [0xA0, 0xA0], [0x1680, 0x1680], [0x180E, 0x180E], [0x2000, 0x200A], [0x2028, 0x2029], [0x202F, 0x202F], [0x205F, 0x205F], [0x3000, 0x3000],
];

/** Punctuation and spaces beyond ASCII, no part of a word in any reading. */
const neverWord: readonly (readonly [number, number])[] = [[0x2010, 0x2027], [0x3000, 0x3003], [0x3008, 0x3011], [0x3014, 0x301B], [0xFF01, 0xFF0F]];

function within(ranges: readonly (readonly [number, number])[], c: number): boolean {
    return ranges.some(([from, to]) => c >= from && c <= to);
}

/** Whether a class holds the character; `undefined` where PCRE2 answers by an option Excel does not publish, whether its classes are ASCII's or Unicode's. */
function classHolds(name: ClassName, c: number, ignoreCase: boolean): boolean | undefined {
    if (c >= 0x80) {
        if (isSurrogate(c)) return undefined;
        if (name === 'digit') return digitZeros.some(zero => c >= zero && c < zero + 10) ? undefined : false;
        if (name === 'space') return within(spacesBeyondAscii, c) ? undefined : false;
        if (name === 'word') return within(neverWord, c) ? false : undefined;
        return undefined;
    }
    switch (name) {
        case 'digit': return isAsciiDigit(c);
        case 'word': return isAsciiLetterOrDigit(c) || c === 0x5F;
        case 'space': return c === 0x20 || (c >= 0x09 && c <= 0x0D);
        case 'alpha': return isAsciiLetter(c);
        case 'alnum': return isAsciiLetterOrDigit(c);
        case 'upper': return ignoreCase ? isAsciiLetter(c) : c >= 0x41 && c <= 0x5A;
        case 'lower': return ignoreCase ? isAsciiLetter(c) : c >= 0x61 && c <= 0x7A;
        case 'punct': return c > 0x20 && c < 0x7F && !isAsciiLetterOrDigit(c);
        case 'xdigit': return isAsciiDigit(c) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);
        default: return unreachable(name);
    }
}

function holds(set: CharacterSet, c: number): boolean {
    let found = within(set.ranges, c);
    if (!found && set.ignoreCase) {
        if (isAsciiLetter(c)) found = within(set.ranges, c ^ 0x20);
        else if (c >= 0x80 && !isUncased(c)) refuse();
    }
    let unknown = isSurrogate(c) && set.negated;
    for (const { name, negated } of set.classes) {
        const held = classHolds(name, c, set.ignoreCase);
        if (held === undefined) unknown = true;
        else if (held !== negated) found = true;
    }
    if (unknown && (!found || isSurrogate(c))) refuse();
    return found !== set.negated;
}

/** A pattern read. */
export class RegularExpression {
    readonly #program: Program;
    readonly #slots: number;

    /** How many capturing groups it has. */
    readonly groups: number;

    /** The names of its groups, with their numbers. */
    readonly names: ReadonlyMap<string, number>;

    /** Reads a pattern; one that is no pattern, or that is not read here, throws {@link RegularExpressionRefused}. */
    constructor(pattern: string, ignoreCase: boolean) {
        const reader = new PatternReader(pattern, ignoreCase);
        const node = reader.read();
        this.groups = reader.groups;
        this.names = reader.names;
        const compiler = new Compiler(2 * (this.groups + 1));
        this.#program = compiler.compile(node);
        this.#slots = compiler.slots;
    }

    /** The matches of a text from its start, one after another: where each stands, its groups with it, -1 for one that took no part. Stops after `most`. A match of nothing is the last given, as what follows one is not agreed. */
    matches(text: string, most: number): readonly (readonly number[])[] {
        const run = new Run(text);
        const found: number[][] = [];
        let from = 0;
        for (let at = 0; at <= text.length && found.length < most; at++) {
            if (at < from) continue;
            const slots = Array.from({ length: this.#slots }, () => -1);
            const end = run.run(this.#program, at, slots, undefined);
            if (end < 0) continue;
            found.push([at, end, ...slots.slice(2, 2 * (this.groups + 1))]);
            if (end === at) break;
            from = end;
        }
        return found;
    }
}

class Run {
    readonly #text: string;
    #steps = 0;

    constructor(text: string) {
        this.#text = text;
    }

    /** Runs a program at `at`; where it ends, or -1. `slots` holds the groups found, as it was before when nothing is. With `mustEnd` only an end there counts. */
    run(program: Program, at: number, slots: number[], mustEnd: number | undefined): number {
        const text = this.#text;
        // What to go back to, in pairs: a place in the program and in the text, or a slot (below 0) and what it held.
        const back: number[] = [];
        let [pc, position] = [0, at];
        const store = (slot: number, value: number): void => {
            back.push(-slot - 1, elementAt(slots, slot));
            slots[slot] = value;
        };
        for (;;) {
            if (++this.#steps > mostSteps) refuse();
            let on = true;
            if (pc === program.length) {
                if (mustEnd === undefined || position === mustEnd) return position;
                on = false;
            } else {
                const step = elementAt(program, pc++);
                switch (step.op) {
                    case 'set':
                        on = position < text.length && holds(step.set, text.charCodeAt(position));
                        position++;
                        break;
                    case 'any':
                        on = position < text.length && this.#isAny(text.charCodeAt(position), step.newLines);
                        position++;
                        break;
                    case 'assert':
                        on = this.#asserts(step.assertion, position);
                        break;
                    case 'split':
                        back.push(step.second, position);
                        pc = step.first;
                        break;
                    case 'jump':
                        pc = step.to;
                        break;
                    case 'save':
                        store(step.slot, position);
                        break;
                    case 'moved':
                        if (elementAt(slots, step.slot) === position) pc = step.stuck;
                        break;
                    case 'atomic':
                    case 'look': {
                        const inner = [...slots];
                        const end = step.op === 'look' && step.behind !== undefined
                            ? this.#behind(step.program, position, inner, step.behind)
                            : this.run(step.program, position, inner, undefined);
                        on = end >= 0 !== (step.op === 'look' && step.negated);
                        if (!on || end < 0) break;
                        for (const [slot, value] of inner.entries()) if (value !== slots[slot]) store(slot, value);
                        if (step.op === 'atomic') position = end;
                        break;
                    }
                    case 'again': {
                        const [from, to] = [elementAt(slots, 2 * step.group), elementAt(slots, 2 * step.group + 1)];
                        on = from >= 0 && to >= 0 && this.#same(from, position, to - from, step.ignoreCase);
                        position += to - from;
                        break;
                    }
                    default: unreachable(step);
                }
            }
            while (!on) {
                const value = back.pop();
                const place = back.pop();
                if (value === undefined || place === undefined) return -1;
                if (place < 0) slots[-place - 1] = value;
                else {
                    [pc, position] = [place, value];
                    on = true;
                }
            }
        }
    }

    #behind(program: Program, position: number, slots: number[], [least, most]: readonly [number, number]): number {
        for (let length = least; length <= most && length <= position; length++) {
            if (this.run(program, position - length, slots, position) >= 0) return position;
        }
        return -1;
    }

    #isAny(c: number, newLines: boolean): boolean {
        if (isSurrogate(c)) refuse();
        if (newLines) return true;
        if (c === carriageReturn || c === 0x85 || c === 0x2028 || c === 0x2029) refuse();
        return c !== newLine;
    }

    #asserts(assertion: Assertion, at: number): boolean {
        const text = this.#text;
        switch (assertion) {
            case 'start': return at === 0;
            case 'lineStart':
                if (at > 0 && text.charCodeAt(at - 1) === carriageReturn) refuse();
                return at === 0 || (text.charCodeAt(at - 1) === newLine && at < text.length);
            case 'textEnd': return at === text.length;
            case 'end':
            case 'lineEnd':
                if (at === text.length) return true;
                if (text.charCodeAt(at) === carriageReturn && (assertion === 'lineEnd' || at >= text.length - 2)) refuse();
                return text.charCodeAt(at) === newLine && (assertion === 'lineEnd' || at === text.length - 1);
            case 'wordEdge':
            case 'notWordEdge': {
                const edge = this.#isWord(at - 1) !== this.#isWord(at);
                return edge === (assertion === 'wordEdge');
            }
            default: return unreachable(assertion);
        }
    }

    #isWord(at: number): boolean {
        if (at < 0 || at >= this.#text.length) return false;
        return classHolds('word', this.#text.charCodeAt(at), false) ?? refuse();
    }

    #same(from: number, at: number, length: number, ignoreCase: boolean): boolean {
        if (at + length > this.#text.length) return false;
        for (let i = 0; i < length; i++) {
            const [a, b] = [this.#text.charCodeAt(from + i), this.#text.charCodeAt(at + i)];
            if (!holds({ ranges: [[a, a]], classes: [], negated: false, ignoreCase }, b)) return false;
        }
        return true;
    }
}

/** The least and the most characters a node takes; the most infinite where nothing bounds it. */
function lengths(node: Node): readonly [number, number] {
    switch (node.kind) {
        case 'set':
        case 'any': return [1, 1];
        case 'assert':
        case 'look': return [0, 0];
        case 'sequence': return node.parts.map(lengths).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
        case 'choice': return node.options.map(lengths).reduce(([a, b], [c, d]) => [Math.min(a, c), Math.max(b, d)]);
        case 'capture':
        case 'atomic': return lengths(node.inner);
        case 'repeat': {
            const [least, most] = lengths(node.inner);
            return [least * node.least, most === 0 ? 0 : most * node.most];
        }
        case 'again': return [0, Infinity];
        default: return unreachable(node);
    }
}

function captures(node: Node): boolean {
    switch (node.kind) {
        case 'capture': return true;
        case 'sequence': return node.parts.some(captures);
        case 'choice': return node.options.some(captures);
        case 'atomic':
        case 'look':
        case 'repeat': return captures(node.inner);
        case 'set':
        case 'any':
        case 'assert':
        case 'again': return false;
        default: return unreachable(node);
    }
}

class Compiler {
    #out: Instruction[] = [];
    #size = 0;

    /** How many slots a run needs: two for each group, and one for each loop that could stand still. */
    slots: number;

    constructor(slots: number) {
        this.slots = slots;
    }

    compile(node: Node): Program {
        const outer = this.#out;
        const program: Instruction[] = [];
        this.#out = program;
        this.#write(node);
        this.#out = outer;
        return program;
    }

    #add<T extends Instruction>(instruction: T): T {
        this.#out.push(instruction);
        return instruction;
    }

    #split(lazy: boolean): (on: number, past: number) => void {
        const split = this.#add({ op: 'split', first: 0, second: 0 });
        return (on, past) => { [split.first, split.second] = lazy ? [past, on] : [on, past]; };
    }

    #write(node: Node): void {
        if (++this.#size > mostInstructions) refuse();
        switch (node.kind) {
            case 'set': this.#add({ op: 'set', set: node.set }); break;
            case 'any': this.#add({ op: 'any', newLines: node.newLines }); break;
            case 'assert': this.#add({ op: 'assert', assertion: node.assertion }); break;
            case 'again': this.#add({ op: 'again', group: node.group, ignoreCase: node.ignoreCase }); break;
            case 'sequence': for (const part of node.parts) this.#write(part); break;
            case 'capture':
                this.#add({ op: 'save', slot: 2 * node.group });
                this.#write(node.inner);
                this.#add({ op: 'save', slot: 2 * node.group + 1 });
                break;
            case 'choice': {
                const jumps: { to: number }[] = [];
                for (const [i, option] of node.options.entries()) {
                    if (i === node.options.length - 1) {
                        this.#write(option);
                        break;
                    }
                    const set = this.#split(false);
                    const on = this.#out.length;
                    this.#write(option);
                    jumps.push(this.#add({ op: 'jump', to: 0 }));
                    set(on, this.#out.length);
                }
                for (const jump of jumps) jump.to = this.#out.length;
                break;
            }
            case 'repeat': this.#repeat(node.inner, node.least, node.most, node.lazy); break;
            case 'atomic': this.#add({ op: 'atomic', program: this.compile(node.inner) }); break;
            case 'look': {
                const taken = lengths(node.inner);
                if (node.behind && (taken[1] > mostBehind || (taken[0] !== taken[1] && captures(node.inner)))) refuse();
                this.#add({ op: 'look', program: this.compile(node.inner), negated: node.negated, behind: node.behind ? taken : undefined });
                break;
            }
            default: unreachable(node);
        }
    }

    #repeat(inner: Node, least: number, most: number, lazy: boolean): void {
        if (most === Infinity) {
            // As PCRE2 lays it out: the last of the least is itself the loop, which ends once it takes nothing.
            for (let i = 1; i < least; i++) this.#write(inner);
            const enter = least === 0 ? this.#split(lazy) : undefined;
            const start = this.#out.length;
            const slot = this.slots++;
            const still = lengths(inner)[0] === 0;
            if (still) this.#add({ op: 'save', slot });
            this.#write(inner);
            const moved = still ? this.#add({ op: 'moved', slot, stuck: 0 }) : undefined;
            const again = this.#split(lazy);
            const past = this.#out.length;
            again(start, past);
            enter?.(start, past);
            if (moved !== undefined) moved.stuck = past;
            return;
        }
        for (let i = 0; i < least; i++) this.#write(inner);
        const sets: ((on: number, past: number) => void)[] = [];
        const starts: number[] = [];
        for (let i = least; i < most; i++) {
            sets.push(this.#split(lazy));
            starts.push(this.#out.length);
            this.#write(inner);
        }
        for (const [i, set] of sets.entries()) set(elementAt(starts, i), this.#out.length);
    }
}

/** The options a part of a pattern is read under: `i`, `m` and `s`. */
interface Options {
    readonly ignoreCase: boolean;
    readonly lines: boolean;
    readonly newLines: boolean;
}

const posix: ReadonlyMap<string, ClassName> = new Map([
    ['alpha', 'alpha'], ['digit', 'digit'], ['alnum', 'alnum'], ['upper', 'upper'], ['lower', 'lower'], ['space', 'space'], ['punct', 'punct'], ['xdigit', 'xdigit'], ['word', 'word'],
]);

const controls: ReadonlyMap<string, number> = new Map([['t', 0x09], ['n', newLine], ['r', carriageReturn], ['f', 0x0C], ['e', 0x1B], ['a', 0x07]]);

const shorthands: ReadonlyMap<string, ClassName> = new Map([['d', 'digit'], ['w', 'word'], ['s', 'space']]);

const assertions: ReadonlyMap<string, Assertion> = new Map([['b', 'wordEdge'], ['B', 'notWordEdge'], ['A', 'start'], ['Z', 'end'], ['z', 'textEnd']]);

class PatternReader {
    readonly #pattern: string;
    #at = 0;
    #depth = 0;
    #options: Options;
    readonly #closed = new Set<number>();
    readonly names = new Map<string, number>();
    groups = 0;

    constructor(pattern: string, ignoreCase: boolean) {
        this.#pattern = pattern;
        this.#options = { ignoreCase, lines: false, newLines: false };
    }

    read(): Node {
        const node = this.#choice();
        if (this.#at < this.#pattern.length) refuse();
        return node;
    }

    #takes(text: string): boolean {
        if (!this.#pattern.startsWith(text, this.#at)) return false;
        this.#at += text.length;
        return true;
    }

    #next(): string {
        if (this.#at >= this.#pattern.length) refuse();
        return this.#pattern.charAt(this.#at++);
    }

    #until(end: string): string {
        const to = this.#pattern.indexOf(end, this.#at);
        if (to < 0) refuse();
        const text = this.#pattern.slice(this.#at, to);
        this.#at = to + end.length;
        return text;
    }

    #choice(): Node {
        if (++this.#depth > mostDepth) refuse();
        const options = [this.#sequence()];
        while (this.#takes('|')) options.push(this.#sequence());
        this.#depth--;
        return options.length === 1 ? elementAt(options, 0) : { kind: 'choice', options };
    }

    #sequence(): Node {
        const parts: Node[] = [];
        while (this.#at < this.#pattern.length && !'|)'.includes(this.#pattern.charAt(this.#at))) {
            const atom = this.#atom();
            if (atom !== undefined) parts.push(this.#repeated(atom));
            else if (this.#bounds() !== undefined) refuse(); // nothing to repeat after an option
        }
        return { kind: 'sequence', parts };
    }

    #repeated(inner: Node): Node {
        const bounds = this.#bounds();
        if (bounds === undefined) return inner;
        // PCRE2 takes a repeated assertion in its own way.
        if (inner.kind === 'assert' || inner.kind === 'look') refuse();
        const [least, most] = bounds;
        const lazy = this.#takes('?');
        const node: Node = { kind: 'repeat', inner, least, most, lazy };
        const whole: Node = !lazy && this.#takes('+') ? { kind: 'atomic', inner: node } : node;
        if (this.#bounds() !== undefined) refuse();
        return whole;
    }

    #bounds(): readonly [number, number] | undefined {
        if (this.#takes('*')) return [0, Infinity];
        if (this.#takes('+')) return [1, Infinity];
        if (this.#takes('?')) return [0, 1];
        const next = this.#pattern.charAt(this.#at + 1);
        // A brace that begins no count is itself; one that only looks like a count is read as one by some versions.
        if (this.#pattern.charAt(this.#at) !== '{' || next === '' || !'0123456789, '.includes(next)) return undefined;
        this.#at++;
        const parts = this.#until('}').split(',');
        const counts = parts.map((part, i) => part === '' && i === 1 ? Infinity : /^[0-9]{1,5}$/.test(part) ? Number(part) : refuse());
        const least = elementAt(counts, 0);
        const most = parts.length === 1 ? least : elementAt(counts, 1);
        if (parts.length > 2 || least > mostRepeats || (most !== Infinity && most > mostRepeats) || most < least) refuse();
        return [least, most];
    }

    #atom(): Node | undefined {
        const c = this.#next();
        const { lines, newLines } = this.#options;
        switch (c) {
            case '(': return this.#group();
            case '[': return this.#set();
            case '.': return { kind: 'any', newLines };
            case '^': return { kind: 'assert', assertion: lines ? 'lineStart' : 'start' };
            case '$': return { kind: 'assert', assertion: lines ? 'lineEnd' : 'end' };
            case '*':
            case '+':
            case '?': return refuse();
            case '\\': return this.#escape();
            default: return this.#literal(c.charCodeAt(0));
        }
    }

    #literal(c: number): Node {
        const { ignoreCase } = this.#options;
        if (ignoreCase && c >= 0x80 && !isSurrogate(c) && !isUncased(c)) refuse();
        const node: Node = { kind: 'set', set: { ranges: [[c, c]], classes: [], negated: false, ignoreCase: ignoreCase && !isSurrogate(c) } };
        if (!isSurrogate(c)) return node;
        // The two halves of one character stand or repeat together.
        const low = this.#next().charCodeAt(0);
        if (c >= 0xDC00 || low < 0xDC00 || low > 0xDFFF) refuse();
        return { kind: 'sequence', parts: [node, { kind: 'set', set: { ranges: [[low, low]], classes: [], negated: false, ignoreCase: false } }] };
    }

    #escape(): Node {
        const c = this.#next();
        const shorthand = shorthands.get(c.toLowerCase());
        const { ignoreCase } = this.#options;
        if (shorthand !== undefined) return { kind: 'set', set: { ranges: [], classes: [{ name: shorthand, negated: c !== c.toLowerCase() }], negated: false, ignoreCase } };
        const assertion = assertions.get(c);
        if (assertion !== undefined) return { kind: 'assert', assertion };
        if (c >= '1' && c <= '9') {
            if (isAsciiDigit(this.#pattern.charCodeAt(this.#at))) refuse();
            return this.#again(Number(c));
        }
        if (c === 'k') {
            const close = new Map([['<', '>'], ['{', '}'], ["'", "'"]]).get(this.#next());
            const group = this.names.get(this.#until(close ?? refuse()));
            return this.#again(group ?? refuse());
        }
        return this.#literal(this.#escaped(c));
    }

    /** A reference to a group: one still open, or not yet met, is refused. */
    #again(group: number): Node {
        if (!this.#closed.has(group)) refuse();
        return { kind: 'again', group, ignoreCase: this.#options.ignoreCase };
    }

    /** The character an escape stands for; a letter or a digit that names something else is refused. */
    #escaped(c: string): number {
        const control = controls.get(c);
        if (control !== undefined) return control;
        if (c === 'x') {
            const digits = this.#takes('{') ? this.#until('}') : this.#next() + this.#next();
            if (!/^[0-9A-Fa-f]{1,4}$/.test(digits)) refuse();
            const code = Number.parseInt(digits, 16);
            return isSurrogate(code) ? refuse() : code;
        }
        const code = c.charCodeAt(0);
        return isAsciiLetterOrDigit(code) || code >= 0x80 ? refuse() : code;
    }

    #group(): Node | undefined {
        const outer = this.#options;
        // `(*` begins an option or a verb of PCRE2, none of which is read.
        if (this.#takes('*')) refuse();
        if (!this.#takes('?')) return this.#capture(outer);
        if (this.#takes(':')) return this.#inner(outer);
        if (this.#takes('>')) return { kind: 'atomic', inner: this.#inner(outer) };
        if (this.#takes('=')) return { kind: 'look', inner: this.#inner(outer), behind: false, negated: false };
        if (this.#takes('!')) return { kind: 'look', inner: this.#inner(outer), behind: false, negated: true };
        if (this.#takes('<=')) return { kind: 'look', inner: this.#inner(outer), behind: true, negated: false };
        if (this.#takes('<!')) return { kind: 'look', inner: this.#inner(outer), behind: true, negated: true };
        const close = this.#takes('<') || this.#takes('P<') ? '>' : this.#takes("'") ? "'" : undefined;
        if (close !== undefined) {
            const name = this.#until(close);
            if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(name) || this.names.has(name)) refuse();
            this.names.set(name, this.groups + 1);
            return this.#capture(outer);
        }
        // Options: for what follows in this group, or for a group of their own.
        let [options, value]: [Options, boolean] = [outer, true];
        for (;;) {
            const c = this.#next();
            if (c === '-' && value) value = false;
            else if (c === 'i') options = { ...options, ignoreCase: value };
            else if (c === 'm') options = { ...options, lines: value };
            else if (c === 's') options = { ...options, newLines: value };
            else if (c === ')' || c === ':') {
                this.#options = options;
                return c === ')' ? undefined : this.#inner(outer);
            } else refuse();
        }
    }

    #capture(outer: Options): Node {
        const group = ++this.groups;
        const inner = this.#inner(outer);
        this.#closed.add(group);
        return { kind: 'capture', group, inner };
    }

    #inner(outer: Options): Node {
        const inner = this.#choice();
        if (!this.#takes(')')) refuse();
        this.#options = outer;
        return inner;
    }

    #set(): Node {
        const { ignoreCase } = this.#options;
        const negated = this.#takes('^');
        const ranges: (readonly [number, number])[] = [];
        const classes: { name: ClassName; negated: boolean }[] = [];
        for (let first = true; first || !this.#takes(']'); first = false) {
            const from = this.#member(classes);
            if (this.#pattern.charAt(this.#at) !== '-' || this.#pattern.charAt(this.#at + 1) === ']') {
                if (from !== undefined) ranges.push([from, from]);
                continue;
            }
            this.#at++;
            const to = this.#member(classes);
            if (from === undefined || to === undefined || to < from || (from < 0xD800 && to > 0xDFFF)) refuse();
            ranges.push([from, to]);
        }
        if (ignoreCase && ranges.some(([from, to]) => to >= 0x80 && !uncased.some(([a, b]) => from >= a && to <= b))) refuse();
        return { kind: 'set', set: { ranges, classes, negated, ignoreCase } };
    }

    /** One member of a set: its character, or a class put into `classes`. */
    #member(classes: { name: ClassName; negated: boolean }[]): number | undefined {
        const c = this.#next();
        if (c === '[' && ':.='.includes(this.#pattern.charAt(this.#at)) && this.#at < this.#pattern.length) {
            if (!this.#takes(':')) refuse();
            const negated = this.#takes('^');
            classes.push({ name: posix.get(this.#until(':]')) ?? refuse(), negated });
            return undefined;
        }
        if (c !== '\\') return isSurrogate(c.charCodeAt(0)) ? refuse() : c.charCodeAt(0);
        const escaped = this.#next();
        const shorthand = shorthands.get(escaped.toLowerCase());
        if (shorthand === undefined) return escaped === 'b' ? 0x08 : this.#escaped(escaped);
        classes.push({ name: shorthand, negated: escaped !== escaped.toLowerCase() });
        return undefined;
    }
}
