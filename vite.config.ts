import type { Alias, Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const rootDir = dirname(fileURLToPath(import.meta.url));
const aliases: Alias[] = [
	{
		// GSAP ships Draggable with uppercase filename; this alias prevents
		// Linux build failures when source imports lowercase path.
		find: /^gsap\/draggable$/,
		replacement: 'gsap/Draggable',
	},
	{
		find: '#components',
		replacement: resolve(rootDir, 'src/components'),
	},
	{
		find: '#constants',
		replacement: resolve(rootDir, 'src/constants'),
	},
	{
		find: '#hooks',
		replacement: resolve(rootDir, 'src/hooks'),
	},
	{
		find: '#store',
		replacement: resolve(rootDir, 'src/store'),
	},
	{
		find: '#hoc',
		replacement: resolve(rootDir, 'src/hoc'),
	},
	{
		find: '#lib',
		replacement: resolve(rootDir, 'src/lib'),
	},
	{
		find: '#windows',
		replacement: resolve(rootDir, 'src/windows'),
	},
	{
		find: '#types',
		replacement: resolve(rootDir, 'src/types'),
	},
	{
		find: '#veronica',
		replacement: resolve(rootDir, 'src/veronica'),
	},
];

/**
 * Vite plugin that proxies /api/nvidia requests to the NVIDIA NIM API.
 * Mirrors the Vercel serverless function (api/nvidia.ts) for local dev,
 * avoiding CORS issues by making the request server-side.
 */
function nvidiaProxyPlugin(): Plugin {
	return {
		name: 'nvidia-proxy',
		configureServer(server) {
			server.middlewares.use('/api/nvidia', async (req, res) => {
				if (req.method !== 'POST') {
					res.statusCode = 405;
					res.end(JSON.stringify({ error: 'Method not allowed' }));
					return;
				}

				let body = '';
				for await (const chunk of req) {
					body += chunk;
				}

				let parsed: Record<string, unknown>;
				try {
					parsed = JSON.parse(body);
				} catch {
					res.statusCode = 400;
					res.end(JSON.stringify({ error: 'Invalid JSON' }));
					return;
				}

				const { apiKey, model, messages, max_tokens, temperature } = parsed as {
					apiKey?: string;
					model?: string;
					messages?: Array<{ role: string; content: string }>;
					max_tokens?: number;
					temperature?: number;
				};

				if (!apiKey || !messages) {
					res.statusCode = 400;
					res.end(JSON.stringify({ error: 'Missing apiKey or messages' }));
					return;
				}

				try {
					const nvidiaRes = await fetch(
						'https://integrate.api.nvidia.com/v1/chat/completions',
						{
							method: 'POST',
							headers: {
								Authorization: `Bearer ${apiKey}`,
								'Content-Type': 'application/json',
							},
							body: JSON.stringify({
								model: model ?? 'google/gemma-3n-e4b-it',
								messages,
								max_tokens: max_tokens ?? 512,
								temperature: temperature ?? 0.7,
							}),
						},
					);

					const data = await nvidiaRes.json();
					res.statusCode = nvidiaRes.status;
					res.setHeader('Content-Type', 'application/json');
					res.end(JSON.stringify(data));
				} catch (error) {
					res.statusCode = 500;
					res.setHeader('Content-Type', 'application/json');
					res.end(
						JSON.stringify({ error: 'Proxy error', details: String(error) }),
					);
				}
			});
		},
	};
}

// https://vite.dev/config/
export default defineConfig({
	plugins: [react(), tailwindcss(), nvidiaProxyPlugin()],
	resolve: {
		alias: aliases,
	},
});
