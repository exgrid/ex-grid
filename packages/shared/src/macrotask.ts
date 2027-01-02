/** Answers in a task of its own, which gives a browser a turn of its event loop to paint in. */
export function macrotask(): Promise<void> {
    return new Promise(resolve => {
        setTimeout(resolve, 0);
    });
}
