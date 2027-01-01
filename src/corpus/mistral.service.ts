import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config.js';

const API = 'https://api.mistral.ai/v1';
const MAX_BACKOFF_MS = 60_000;

export interface RequestOptions {
  signal?: AbortSignal;
  /** Above 1, requests also wait for their turn under the rate limit. */
  attempts?: number;
}

/** When the next request to an endpoint may start, shared by all its callers. */
interface Pace {
  intervalMs: number;
  next: number;
}

@Injectable()
export class MistralService {
  private readonly paces = new Map<string, Pace>();

  constructor(private readonly config: ConfigService<Env, true>) {}

  get embeddingModel() {
    return this.config.get('EMBEDDING_MODEL', { infer: true });
  }

  get keywordsModel() {
    return this.config.get('KEYWORDS_MODEL', { infer: true });
  }

  /** Unit-length vectors, so the cosine distance stored in passages_vec is meaningful. */
  async embed(
    texts: string[],
    options: RequestOptions = {},
  ): Promise<{ vectors: Float32Array[]; tokens: number }> {
    const res = await this.post<{
      data: { index: number; embedding: number[] }[];
      usage: { prompt_tokens: number };
    }>('/embeddings', { model: this.embeddingModel, input: texts }, options);
    return {
      vectors: res.data.sort((a, b) => a.index - b.index).map((d) => normalize(d.embedding)),
      tokens: res.usage.prompt_tokens,
    };
  }

  /** Throws a SyntaxError when the model replies with malformed or truncated JSON. */
  async chatJson(system: string, user: string, maxTokens: number, options: RequestOptions = {}) {
    const res = await this.post<{ choices: { message: { content: string } }[] }>(
      '/chat/completions',
      {
        model: this.keywordsModel,
        temperature: 0,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      },
      options,
    );
    return JSON.parse(res.choices[0].message.content) as unknown;
  }

  private async post<T>(path: string, body: unknown, options: RequestOptions): Promise<T> {
    const { signal, attempts = 1 } = options;
    const key = this.config.get('MISTRAL_API_KEY', { infer: true });
    if (!key) throw new Error('MISTRAL_API_KEY is not set');
    const pace = this.pace(path);
    for (let i = 1; ; i++) {
      if (attempts > 1) await waitTurn(pace, signal);
      const res = await fetch(`${API}${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
      followLimit(pace, res.headers);
      if (res.ok) return (await res.json()) as T;
      if (i >= attempts || (res.status !== 429 && res.status < 500)) {
        throw new Error(`Mistral ${path}: ${res.status} ${await res.text()}`);
      }
      await res.body?.cancel();
      const retryAfterMs = Number(res.headers.get('retry-after')) * 1000;
      const delay = retryAfterMs || Math.min(5000 * 2 ** (i - 1), MAX_BACKOFF_MS);
      pace.next = Math.max(pace.next, Date.now() + delay);
    }
  }

  private pace(path: string): Pace {
    let pace = this.paces.get(path);
    if (!pace) this.paces.set(path, (pace = { intervalMs: 0, next: 0 }));
    return pace;
  }
}

async function waitTurn(pace: Pace, signal?: AbortSignal) {
  for (let wait = pace.next - Date.now(); wait > 0; wait = pace.next - Date.now()) {
    await sleep(wait, undefined, { signal });
  }
  pace.next = Date.now() + pace.intervalMs;
}

/** Spaces requests by the per-minute limit of the account, which Mistral sends with its replies. */
function followLimit(pace: Pace, headers: Headers) {
  const perMinute = Number(headers.get('x-ratelimit-limit-req-minute'));
  if (!(perMinute > 0)) return;
  const intervalMs = 60_000 / perMinute;
  if (intervalMs === pace.intervalMs) return;
  pace.intervalMs = intervalMs;
  pace.next = Math.max(pace.next, Date.now() + intervalMs);
}

function normalize(v: ArrayLike<number>): Float32Array {
  const out = Float32Array.from(v);
  const n = Math.hypot(...out);
  return n ? out.map((x) => x / n) : out;
}
