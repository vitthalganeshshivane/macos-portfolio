import type { AIProvider, AIRequest, AIResponse } from '../../types';

const NVIDIA_NIM_API_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULT_MODEL = 'google/gemma-3n-e4b-it';
const REQUEST_TIMEOUT_MS = 30_000;

const PROXY_URL =
	(import.meta.env.VITE_NVIDIA_NIM_PROXY_URL as string | undefined) ?? '/api/nvidia';

interface NvidiaNimConfig {
	apiKey: string;
	model?: string;
	models?: string[];
	baseUrl?: string;
}

/**
 * NVIDIA NIM AI provider.
 * Uses NVIDIA-hosted inference endpoints.
 * OpenAI-compatible API structure.
 */
export class NvidiaNimProvider implements AIProvider {
	readonly name = 'NVIDIA NIM';
	readonly id = 'nvidia-nim';

	private apiKey: string;
	private model: string;
	private models: string[];
	private baseUrl: string;

	constructor(config: NvidiaNimConfig) {
		this.apiKey = config.apiKey;
		this.model = config.model ?? DEFAULT_MODEL;
		this.models = (config.models ?? []).filter(
			(model): model is string => model.trim() !== '',
		);
		// Only prepend the default model if no explicit models were provided
		if (this.models.length === 0) {
			this.models.push(this.model);
		}
		this.baseUrl = config.baseUrl ?? PROXY_URL;
	}

	async complete(request: AIRequest): Promise<AIResponse> {
		const messages = [
			{ role: 'system', content: request.systemPrompt },
			...request.history,
			{ role: 'user', content: request.userMessage },
		];

		let lastError: Error | null = null;

		for (const model of this.models) {
			const controller = new AbortController();
			const timeoutId = setTimeout(() => {
				controller.abort();
			}, REQUEST_TIMEOUT_MS);

			try {
				const isProxy =
					this.baseUrl.startsWith('/api') || this.baseUrl.includes('/api/nvidia');

				const fetchOptions: RequestInit = {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
					},
					body: JSON.stringify(
						isProxy
							? {
									apiKey: this.apiKey,
									model,
									messages,
									max_tokens: 512,
									temperature: 0.7,
								}
							: {
									model,
									messages,
									max_tokens: 512,
									temperature: 0.7,
								},
					),
					signal: controller.signal,
				};

				if (!isProxy) {
					fetchOptions.headers = {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${this.apiKey}`,
					};
				}

				const response = await fetch(this.baseUrl, fetchOptions);

				if (!response.ok) {
					const errorText = await response.text().catch(() => 'Unknown error');
					throw new Error(
						`NVIDIA NIM API error (${String(response.status)}) for model '${model}': ${errorText}`,
					);
				}

				const data = (await response.json()) as {
					choices: { message: { content: string } }[];
					usage?: { prompt_tokens: number; completion_tokens: number };
				};

				const text = data.choices[0]?.message?.content ?? '';
				if (!text.trim()) {
					throw new Error(`NVIDIA NIM returned an empty response for model '${model}'.`);
				}

				const usage = data.usage
					? {
							prompt: data.usage.prompt_tokens,
							completion: data.usage.completion_tokens,
						}
					: undefined;

				return { text, usage };
		} catch (error) {
				lastError = error instanceof Error ? error : new Error(String(error));
				// If this is a network-level failure (CORS, DNS, offline), retrying
				// other models won't help — break early.
				if (
					lastError.name === 'TypeError' &&
					lastError.message.includes('Failed to fetch')
				) {
					break;
				}
			} finally {
				clearTimeout(timeoutId);
			}
		}

		throw lastError ?? new Error('No NVIDIA NIM models available.');
	}
}
