// Which control takes the keyboard inside content a Consumer mounted (ADR-0037, ADR-0876): its first text field, its text selected,
// or else its first control; in a Row Panel, the first the Tab key would come to, or the panel itself.

// What takes the keyboard for an element a Consumer names: the element itself when it is a control; else its first enabled text field, one with a caret, not read-only and
// not a design system's combobox; else its first enabled control, a read-only input such as that combobox among
// them, and no other input that is not a text field, nor an element taken out of the tab order.
const ownControl = 'input, textarea, select, button, a[href], [tabindex]';
const textFields = 'input:not([disabled]):not([readonly]):not([role="combobox"]):is(:not([type]), [type="text"], [type="search"], '
    + '[type="url"], [type="tel"], [type="password"]), textarea:not([disabled]):not([readonly]):not([role="combobox"])';
const otherControls = 'input[readonly]:not([disabled]):not([type="hidden"]), button:not([disabled]), select:not([disabled]), a[href], '
    + '[tabindex]:not([tabindex="-1"])';

/** The element inside `control` that takes the keyboard for it, by the rule above: a text field found inside it
 * has its text selected. One that holds none is refused, naming `asker`. */
export function keyboardTargetIn(control: HTMLElement, asker: string): { readonly target: HTMLElement; readonly field: HTMLInputElement | HTMLTextAreaElement | undefined } {
    if (control.matches(ownControl)) return { target: control, field: undefined };
    const field = control.querySelector<HTMLInputElement | HTMLTextAreaElement>(textFields);
    if (field !== null) return { target: field, field };
    const target = control.querySelector<HTMLElement>(otherControls);
    if (target === null) throw new RangeError(`${asker} is handed an element that takes no keyboard and holds no enabled control that does.`);
    return { target, field: undefined };
}

// What Tab may stop at in a Row Panel's contents, whose `tabIndex` then says whether it does (ADR-0876).
const tabStops = 'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]';

/** The keyboard to a Row Panel: its first control, or the panel itself where it has none (ADR-0876 section 6). */
export function enterPanel(slot: HTMLElement): void {
    const control = [...slot.querySelectorAll<HTMLElement>(tabStops)].find(each => each.tabIndex >= 0);
    (control ?? slot).focus();
}
