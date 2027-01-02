import fs from 'node:fs';

/**
 * What the processes of `page`'s browser are doing, a line for each thread worth reading: the main thread of every process, and
 * any other that is not asleep or has used the CPU within `over` ms. For a page that has stopped answering, asked of the browser
 * and of the system alone, never of the page. It tells the ways a page stands still apart: its renderer's main thread at work
 * (`R`, a hundred ticks or so a second) is in the browser's own code where no script can be ended, and one asleep (`S`, in
 * `futex` or `poll`) waits for another thread or process, which the rest of the lines may name. Linux alone has /proc; anywhere
 * else the answer says so, and a process that ends meanwhile is left out.
 */
export async function browserProcesses(page, { over = 1_000 } = {}) {
    if (process.platform !== 'linux') {
        return [`the browser's processes are read from /proc, which ${process.platform} does not have`];
    }
    const session = await page.context().browser().newBrowserCDPSession();
    try {
        const [{ processInfo }, { targetInfos }] = [await session.send('SystemInfo.getProcessInfo'), await session.send('Target.getTargets')];
        // Edge says which process draws a page, Chrome does not (158 of both): there the renderers are told apart by what they do.
        const pages = new Map();
        for (const { url, pid } of targetInfos.filter((target) => target.type === 'page' && target.pid !== undefined)) {
            pages.set(pid, [...pages.get(pid) ?? [], url]);
        }
        const before = new Map(processInfo.map(({ id }) => [id, threadsOf(id)]));
        await new Promise((resolve) => { setTimeout(resolve, over); });
        return processInfo.flatMap(({ id, type }) => {
            const threads = threadsOf(id);
            const used = (thread) => thread.ticks - (before.get(id).find(({ tid }) => tid === thread.tid)?.ticks ?? 0);
            return threads.filter((thread) => thread.tid === id || thread.state !== 'S' || used(thread) > 0).map((thread) =>
                `${type} ${id}${pages.has(id) ? ` (${pages.get(id).join(', ')})` : ''}: ${thread.tid === id ? 'main thread' : thread.name} `
                + `${thread.state}, ${used(thread)} ticks in ${over} ms${thread.waits === '' ? '' : `, in ${thread.waits}`}`);
        });
    } finally {
        await session.detach();
    }
}

/** Every thread of the process `id` as /proc has it now: its name, its state's letter, the CPU it has used in clock ticks, and
 * the kernel's function it sleeps in. Empty for a process that has ended. */
function threadsOf(id) {
    try {
        return fs.readdirSync(`/proc/${id}/task`).flatMap((tid) => {
            try {
                const stat = fs.readFileSync(`/proc/${id}/task/${tid}/stat`, 'utf8');
                // The name stands in brackets and may hold any character, a bracket too; the numbers follow the last one.
                const [state, ...numbers] = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
                const wchan = fs.readFileSync(`/proc/${id}/task/${tid}/wchan`, 'utf8');
                return [{
                    tid: Number(tid),
                    name: stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')')),
                    state,
                    ticks: Number(numbers[10]) + Number(numbers[11]),
                    waits: wchan === '0' ? '' : wchan,
                }];
            } catch (error) {
                if (error.code === 'ENOENT' || error.code === 'ESRCH') return [];
                throw error;
            }
        });
    } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
    }
}
