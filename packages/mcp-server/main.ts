import { createPipServer } from './server';

const env = process.env;
const server = createPipServer({
	root: env.PIP_ROOT ?? env.POWERYOU_ROOT ?? '/vault/pip', token: env.MCP_TOKEN ?? '',
	writable: env.MCP_WRITE === 'true', ollama: env.OLLAMA_URL, model: env.OLLAMA_MODEL,
});
server.listen(3000, env.MCP_BIND ?? '127.0.0.1');
process.once('SIGTERM', () => server.close());
