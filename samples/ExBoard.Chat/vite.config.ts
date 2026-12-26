// The chat builds the family from source, as the React DemoHost does, and serves its server half beside the page:
// POST /api/chat runs server/chat.ts in this Node process, where the credentials are, so they never reach the page.
import type { IncomingMessage } from 'node:http';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// EXBOARD_CHAT_REPLAY=1 (npm run replay) plays the recorded calls instead of asking a model.
const replay = process.env['EXBOARD_CHAT_REPLAY'] === '1';

async function bodyOf(request: IncomingMessage): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
}

const chatApi: Plugin = {
    name: 'exboard-chat-api',
    configureServer(server) {
        server.middlewares.use('/api/chat', (request, response, next) => {
            if (request.method !== 'POST') {
                next();
                return;
            }
            void (async () => {
                try {
                    // Loaded through Vite, so the family resolves to its sources as the page's does.
                    const { chat } = await server.ssrLoadModule('/server/chat.ts') as typeof import('./server/chat');
                    const answered = await chat(JSON.parse(await bodyOf(request)), replay);
                    response.setHeader('content-type', 'application/json');
                    response.end(JSON.stringify(answered));
                } catch (error) {
                    // The page shows what failed, a missing credential included; nothing is made up in its place.
                    server.config.logger.error(String(error));
                    response.statusCode = 500;
                    response.setHeader('content-type', 'application/json');
                    response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
                }
            })();
        });
    },
};

const packages = ['core', 'react', 'chart', 'chart-react', 'data', 'pivot-engine', 'pivot-chart', 'pivot', 'pivot-react', 'sheet-engine', 'sheet', 'sheet-react', 'board', 'board-react'];

export default defineConfig({
    plugins: [chatApi],
    define: { __EXBOARD_CHAT_REPLAY__: JSON.stringify(replay) },
    resolve: {
        alias: Object.fromEntries(packages.map(name => [`@ex-grid/${name}`, at(`../../packages/${name}/src/index.ts`)])),
        // The family's sources sit outside this folder; one React for both, or its hooks see two.
        dedupe: ['react', 'react-dom'],
    },
    oxc: { jsx: { runtime: 'automatic' } },
    server: { port: 5320, fs: { allow: [at('../..')] } },
});
