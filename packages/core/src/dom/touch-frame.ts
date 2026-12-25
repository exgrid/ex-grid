// The parts of a frame the grid stands for a finger: the editing dialog and the bar of a Fill (ADR-0700 sections 9, 11 and 12).

/** A box of such a frame. */
export function frameBox(doc: Document, className: string): HTMLElement {
    const box = doc.createElement('div');
    box.className = className;
    return box;
}

/** A button of such a frame, named by its id, which `press` answers. */
export function frameButton(doc: Document, id: string, words: string, press: () => void): HTMLButtonElement {
    const button = doc.createElement('button');
    button.className = `ex-edit-dialog-button ex-${id}`;
    button.type = 'button';
    button.textContent = words;
    pressedOnLift(button, press);
    return button;
}

// The button is pressed by a finger lifted on it, and otherwise by its click.
// Chrome sends no click for a tap that follows a drag's lift by less than about 100 ms, and a handle's drag is what
// comes just before Apply or Done. The lift's compatibility mousedown and click, which would land on whatever stands
// there once the press has changed the frame (the stage's next buttons, or a cell under a bar gone), are stopped at its
// touchend; a click that still comes finds its frame changed and does nothing (principle 6).
function pressedOnLift(button: HTMLButtonElement, press: () => void): void {
    let touchedOn: number | undefined;
    let pressedByLift = false;
    button.addEventListener('pointerdown', event => {
        touchedOn = event.pointerType === 'touch' ? event.pointerId : undefined;
        pressedByLift = false;
    });
    button.addEventListener('pointerup', event => {
        const pressed = event.pointerType === 'touch' && event.pointerId === touchedOn && event.target === button;
        touchedOn = undefined;
        if (!pressed) return;
        pressedByLift = true;
        press();
    });
    button.addEventListener('pointercancel', () => { touchedOn = undefined; });
    button.addEventListener('touchend', event => {
        if (pressedByLift && event.cancelable) event.preventDefault();
        pressedByLift = false;
    });
    button.addEventListener('click', press);
}
